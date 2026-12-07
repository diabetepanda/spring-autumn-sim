/**
 * tests/test_turn_phase2.js
 * 第二階段自動化測試 11~13：
 * - 測試 11：24 個月推進決定性（同種子、同操作＋交錯執行）
 * - 測試 12：存讀一致（12 月存檔讀回再推 12 月 === 一路推 24 月）
 * - 測試 13：情報延遲（構造遠方與本國事件驗證延遲抵達、asOf、他國快照與本國盟約期限）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function withMemDriver(fn) {
    var origDriver = Game.Storage.getDriver();
    var store = {};
    var driver = {
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    };
    Game.Storage.setDriver(driver);
    try {
      return fn(store, driver);
    } finally {
      Game.Session._setAtomicFaultHook(null);
      Game.Storage.setDriver(origDriver);
    }
  }

  function runFixed24Steps(seed) {
    return withMemDriver(function () {
      var gen = Game.Session.generateWorld(seed);
      if (!gen.ok) {
        return { ok: false, error: gen.error };
      }
      var cid = Game.Session.getPublicCountryList()[0].id;
      var sel = Game.Session.confirmSelectCountry(cid);
      if (!sel.ok) {
        return { ok: false, error: sel.message };
      }
      var i;
      for (i = 0; i < 24; i += 1) {
        var r = Game.Session.advanceOneMonth();
        if (!r.ok) {
          if (r.code === 'PLAYER_FALLEN') { break; }
          return { ok: false, error: r.message };
        }
      }
      var saved = Game.Storage.loadState();
      return {
        ok: true,
        payloadHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(saved.data)),
        intelHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Session.getPlayerIntel())),
        turnHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Session.getTurnState()))
      };
    });
  }

  function runTest11Determinism24() {
    var rA1 = runFixed24Steps('PHASE2_DET_SEED_A');
    var rB1 = runFixed24Steps('PHASE2_DET_SEED_B');
    var rA2 = runFixed24Steps('PHASE2_DET_SEED_A');
    var rB2 = runFixed24Steps('PHASE2_DET_SEED_B');

    var pass = rA1.ok && rA2.ok && rB1.ok && rB2.ok &&
      rA1.payloadHash === rA2.payloadHash &&
      rA1.intelHash === rA2.intelHash &&
      rA1.turnHash === rA2.turnHash &&
      rB1.payloadHash === rB2.payloadHash &&
      rA1.payloadHash !== rB1.payloadHash;

    return {
      pass: pass,
      hashA1: rA1.payloadHash || 'ERR',
      hashA2: rA2.payloadHash || 'ERR',
      hashB1: rB1.payloadHash || 'ERR'
    };
  }

  function runTest12SaveLoadConsistency() {
    var seed = 'PHASE2_SAVELOAD_SEED';

    var straight = withMemDriver(function () {
      Game.Session.generateWorld(seed);
      var cid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(cid);
      var i;
      for (i = 0; i < 24; i += 1) {
        var res = Game.Session.advanceOneMonth();
        if (!res.ok) {
          return { ok: false, error: res.message };
        }
      }
      var saved = Game.Storage.loadState();
      return {
        ok: true,
        payloadHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(saved.data)),
        intelHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Session.getPlayerIntel()))
      };
    });

    var split = withMemDriver(function (store) {
      Game.Session.generateWorld(seed);
      var cid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(cid);
      var i;
      for (i = 0; i < 12; i += 1) {
        var r1 = Game.Session.advanceOneMonth();
        if (!r1.ok) {
          return { ok: false, error: r1.message };
        }
      }
      var rawKey = Game.Storage.DEFAULT_SAVE_KEY;
      var savedRaw = store[rawKey];

      Game.Session.generateWorld('OTHER_TEMP_SEED');
      store[rawKey] = savedRaw;
      var loaded = Game.Session.loadExistingSave();
      if (!loaded.ok) {
        return { ok: false, error: loaded.message };
      }

      for (i = 0; i < 12; i += 1) {
        var r2 = Game.Session.advanceOneMonth();
        if (!r2.ok) {
          return { ok: false, error: r2.message };
        }
      }
      var saved2 = Game.Storage.loadState();
      return {
        ok: true,
        payloadHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(saved2.data)),
        intelHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Session.getPlayerIntel()))
      };
    });

    var pass = straight.ok && split.ok &&
      straight.payloadHash === split.payloadHash &&
      straight.intelHash === split.intelHash;

    return {
      pass: pass,
      straightHash: straight.payloadHash || 'ERR',
      splitHash: split.payloadHash || 'ERR'
    };
  }

  function runTest13IntelDelay() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var Cal = Game.Turn._calendar;
    var world = Game.WorldGen.generatePlayableWorld('PHASE2_DELAY_SEED', B).world;
    var majorIds = Object.keys(world.truth.countries).sort();
    var playerId = majorIds[0];
    var travelCache = Cal.buildPlayerTravelCache(world, playerId, B);

    var remoteId = null;
    var expectedDelay = 0;
    var i;
    for (i = 1; i < majorIds.length; i += 1) {
      var candId = majorIds[i];
      var d = Cal.computeIntelDelayMonths(playerId, candId, null, null, travelCache, T);
      if (d >= 2) {
        remoteId = candId;
        expectedDelay = d;
        break;
      }
    }

    var state = Game.Turn.initDynamicState(world, playerId, B, T);
    var ownAlliances = state.alliances.filter(function (a) {
      return a.countryA === playerId || a.countryB === playerId;
    });
    var foreignAlliances = state.alliances.filter(function (a) {
      return a.countryA !== playerId && a.countryB !== playerId;
    });
    var playerKnownAlliances = state.perception.countrySnapshots[playerId].knownAlliances;
    var ownAllianceKnownOk = playerKnownAlliances.length === ownAlliances.length &&
      playerKnownAlliances.every(function (ka) {
        return typeof ka.expireYear === 'number' && typeof ka.expireMonth === 'number';
      });
    var foreignAllianceHiddenOk = foreignAlliances.every(function (fa) {
      return playerKnownAlliances.every(function (ka) { return ka.allianceId !== fa.id; });
    });

    var occurYear = state.year;
    var occurMonth = state.month;
    var step0 = Game.Turn.stepOneMonth(world, state, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      injectEvents: [
        { type: T.EVENT_TYPES.PLAGUE, countryId: playerId, severity: 1, cause: ['測試本國零延遲'] },
        { type: T.EVENT_TYPES.DROUGHT, countryId: remoteId, severity: 2, cause: ['測試遠方情報延遲'], foodStatusHint: 'TIGHT' }
      ]
    });
    state = step0.nextState;

    var ownArrivedImmediately = state.perception.intel.some(function (it) {
      return it.countryId === playerId && it.eventType === T.EVENT_TYPES.PLAGUE &&
        it.asOf.year === occurYear && it.asOf.month === occurMonth &&
        it.source === T.INTEL_SOURCES.DISPATCH;
    });
    var hiddenBeforeArrival = !state.perception.intel.some(function (it) { return it.countryId === remoteId; });
    var remoteSnapBefore = state.perception.countrySnapshots[remoteId].foodStatusCode === 'UNKNOWN';

    var stepIdx;
    for (stepIdx = 1; stepIdx < expectedDelay; stepIdx += 1) {
      state = Game.Turn.stepOneMonth(world, state, playerId, B, T, {
        travelCache: travelCache,
        suppressRandomEvents: true,
        suppressFamineCheck: true
      }).nextState;
      if (state.perception.intel.some(function (it) { return it.countryId === remoteId; })) {
        hiddenBeforeArrival = false;
      }
      if (state.perception.countrySnapshots[remoteId].foodStatusCode !== 'UNKNOWN') {
        remoteSnapBefore = false;
      }
    }

    state = Game.Turn.stepOneMonth(world, state, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true
    }).nextState;
    var arrivedEntry = state.perception.intel.filter(function (it) {
      return it.countryId === remoteId && it.eventType === T.EVENT_TYPES.DROUGHT;
    })[0];
    var arrivedOnTime = Boolean(
      arrivedEntry &&
      arrivedEntry.asOf.year === occurYear &&
      arrivedEntry.asOf.month === occurMonth &&
      arrivedEntry.source === T.INTEL_SOURCES.DISPATCH
    );
    var remoteSnapUpdated = state.perception.countrySnapshots[remoteId].foodStatusCode === 'TIGHT' &&
      state.perception.countrySnapshots[remoteId].asOf.year === occurYear &&
      state.perception.countrySnapshots[remoteId].asOf.month === occurMonth;

    return {
      pass: Boolean(remoteId) && expectedDelay >= 2 &&
        ownAllianceKnownOk && foreignAllianceHiddenOk &&
        ownArrivedImmediately && hiddenBeforeArrival && remoteSnapBefore &&
        arrivedOnTime && remoteSnapUpdated,
      remoteId: remoteId,
      expectedDelay: expectedDelay,
      ownArrivedImmediately: ownArrivedImmediately,
      hiddenBeforeArrival: hiddenBeforeArrival,
      arrivedOnTime: arrivedOnTime,
      remoteSnapUpdated: remoteSnapUpdated
    };
  }

  globalScope.GameTestTurnPhase2 = {
    withMemDriver: withMemDriver,
    runTest11Determinism24: runTest11Determinism24,
    runTest12SaveLoadConsistency: runTest12SaveLoadConsistency,
    runTest13IntelDelay: runTest13IntelDelay
  };
})(window);
