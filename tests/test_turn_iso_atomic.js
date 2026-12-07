/**
 * tests/test_turn_iso_atomic.js
 * 第二階段自動化測試 14、15：
 * - 測試 14：真相隔離（玩家認知與 Session 輸出零真相欄位、無未抵達事件、防污染）
 * - 測試 15：回合原子性（驗證失敗、例外與寫檔失敗時記憶體與存檔均不變）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest14TruthIsolation() {
    var B = Game.Balance.DEFAULT_CONST;
    var Cal = Game.Turn._calendar;
    var seed = 'PHASE2_ISOLATION_SEED';
    var refWorld = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var secretTokens = [];
    Object.keys(refWorld.truth.countries).forEach(function (cid) {
      (refWorld.truth.countries[cid].secretTokens || []).forEach(function (tok) {
        secretTokens.push(tok);
      });
    });

    return globalScope.GameTestTurnPhase2.withMemDriver(function () {
      Game.Session.generateWorld(seed);
      var cid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(cid);

      var i;
      var lastStepRes = null;
      for (i = 0; i < 8; i += 1) {
        lastStepRes = Game.Session.advanceOneMonth();
      }
      var ffRes = Game.Session.fastForward();
      var turnState = Game.Session.getTurnState();
      var intel = Game.Session.getPlayerIntel();
      var reasons = Game.Session.getLastStopReasons();

      var hasTruthMethod = Object.keys(Game.Session).some(function (k) {
        return /truth/i.test(k);
      });
      var bundle = {
        turnState: turnState,
        intel: intel,
        reasons: reasons,
        lastStepRes: lastStepRes,
        ffRes: ffRes
      };
      var leaked = Game.Balance._public.scanObjectForTruthLeaks(bundle, secretTokens);

      var settledAbs = turnState.lastSettled ? turnState.lastSettled.absMonth : -1;
      var hasFutureIntel = intel.some(function (it) {
        return Cal.toAbsMonth(it.arrivedAt.year, it.arrivedAt.month, B) > settledAbs;
      });

      var origYear = turnState.year;
      turnState.year = 9999;
      if (intel.length > 0) {
        intel[0].summary = 'MUTATED_INTEL';
      }
      var freshState = Game.Session.getTurnState();
      var freshIntel = Game.Session.getPlayerIntel();
      var unpolluted = freshState.year === origYear &&
        (freshIntel.length === 0 || freshIntel[0].summary !== 'MUTATED_INTEL');

      return {
        pass: !hasTruthMethod && !leaked && !hasFutureIntel && unpolluted,
        hasTruthMethod: hasTruthMethod,
        leaked: leaked,
        hasFutureIntel: hasFutureIntel,
        unpolluted: unpolluted,
        intelCount: intel.length
      };
    });
  }

  function runTest15Atomicity() {
    return globalScope.GameTestTurnPhase2.withMemDriver(function (store, driver) {
      Game.Session.generateWorld('PHASE2_ATOMIC_SEED');
      var cid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(cid);
      Game.Session.advanceOneMonth();

      var rawKey = Game.Storage.DEFAULT_SAVE_KEY;
      var beforeRaw = store[rawKey];
      var beforeStateStr = Game.Serialize.canonicalStringify(Game.Session.getTurnState());

      var cases = [
        { name: '注入NaN', hook: function (st) { st.countries[cid].foodStock = NaN; } },
        { name: '注入負存糧', hook: function (st) { st.countries[cid].foodStock = -5; } },
        { name: '注入人口歸零', hook: function (st) { st.countries[cid].population = 0; } },
        { name: '注入缺欄位事件', hook: function (st) { st.truthEvents.push({ id: 'BROKEN', type: 'FLOOD' }); } },
        { name: '結算中途拋出例外', hook: function () { throw new Error('模擬結算中斷例外'); } }
      ];

      var results = [];
      var allOk = true;
      var i;
      for (i = 0; i < cases.length; i += 1) {
        Game.Session._setAtomicFaultHook(cases[i].hook);
        var res = Game.Session.advanceOneMonth();
        Game.Session._setAtomicFaultHook(null);
        var afterRaw = store[rawKey];
        var afterStateStr = Game.Serialize.canonicalStringify(Game.Session.getTurnState());
        var ok = !res.ok && afterRaw === beforeRaw && afterStateStr === beforeStateStr;
        if (!ok) {
          allOk = false;
        }
        results.push({ name: cases[i].name, ok: ok });
      }

      var origSave = driver.save;
      driver.save = function () { throw new Error('模擬儲存空間已滿'); };
      var writeFailRes = Game.Session.advanceOneMonth();
      driver.save = origSave;
      var afterWriteRaw = store[rawKey];
      var afterWriteState = Game.Serialize.canonicalStringify(Game.Session.getTurnState());
      var writeRollbackOk = !writeFailRes.ok && afterWriteRaw === beforeRaw && afterWriteState === beforeStateStr;
      if (!writeRollbackOk) {
        allOk = false;
      }
      results.push({ name: '寫檔拋錯回滾', ok: writeRollbackOk });

      return {
        pass: allOk,
        cases: results
      };
    });
  }

  globalScope.GameTestTurnIsoAtomic = {
    runTest14TruthIsolation: runTest14TruthIsolation,
    runTest15Atomicity: runTest15Atomicity
  };
})(window);
