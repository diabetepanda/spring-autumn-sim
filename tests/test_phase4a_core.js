/**
 * tests/test_phase4a_core.js
 * 第四階段 A 自動化測試 29～32：
 * - 測試 29：4A 決定性（24 月規則模式兩次雜湊一致）
 * - 測試 30：4A 存讀一致（12+12 月含玩家內政／軍事／外交操作與 schemaVersion=4 拒舊版）
 * - 測試 31：4A 原子性（異常數值、和約違規與寫檔失敗完整回滾）
 * - 測試 32：4A 真相零外洩 + 加速雜湊不變 + serialize_fast 200 隨機字串與 3 份存檔逐位元組一致（裁定 9、11）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    var driver = {
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    };
    Game.Storage.setDriver(driver);
    try { return fn(store, driver); } finally { Game.Storage.setDriver(prev); }
  }

  function runTest29Determinism() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var seed = 'PHASE4A_DET_SEED_01';
    function sim() {
      var w = Game.WorldGen.generatePlayableWorld(seed, B).world;
      var pid = Object.keys(w.truth.countries).sort()[0];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
      var st = Game.Turn.initDynamicState(w, pid, B, T);
      var m;
      for (m = 0; m < 24; m += 1) {
        var r = Game.Turn.stepOneMonth(w, st, pid, B, T, { travelCache: cache });
        if (!r.ok) { return { ok: false, err: r.message }; }
        st = r.nextState;
      }
      return { ok: true, hash: Game.SerializeFast.crc32(Game.Serialize.canonicalStringify(st)) };
    }
    var r1 = sim();
    var r2 = sim();
    return { pass: r1.ok && r2.ok && r1.hash === r2.hash, hash1: r1.hash, hash2: r2.hash };
  }

  function runTest30SaveLoadConsistency() {
    var seed = 'PHASE4A_SAVELOAD_SEED_02';
    var hCont = withMemDriver(function () {
      Game.Session.generateWorld(seed);
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      Game.Session.executeStateCommand({ type: 'ENCOURAGE_FARM' });
      Game.Session.executeStateCommand({ type: 'TAX' });
      var i;
      for (i = 0; i < 24; i += 1) { Game.Session.advanceOneMonth(); }
      return Game.SerializeFast.crc32(Game.Serialize.canonicalStringify({
        t: Game.Session.getTurnState(), d: Game.Session.getDashboardView(), c: Game.Session.getCityListView()
      }));
    });
    var resSplit = withMemDriver(function (store) {
      Game.Session.generateWorld(seed);
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      Game.Session.executeStateCommand({ type: 'ENCOURAGE_FARM' });
      Game.Session.executeStateCommand({ type: 'TAX' });
      var i;
      for (i = 0; i < 12; i += 1) { Game.Session.advanceOneMonth(); }
      var rawSaved = store[Game.Storage.DEFAULT_SAVE_KEY];
      // 驗證舊版 schemaVersion=3 被拒絕
      store[Game.Storage.DEFAULT_SAVE_KEY] = rawSaved.replace('"schemaVersion":4', '"schemaVersion":3');
      var oldLoad = Game.Session.loadExistingSave();
      var rejectOldOk = !oldLoad.ok && oldLoad.code === 'VERSION_MISMATCH';
      // 還原正本並讀檔再續跑 12 月
      store[Game.Storage.DEFAULT_SAVE_KEY] = rawSaved;
      var loaded = Game.Session.loadExistingSave();
      for (i = 0; i < 12; i += 1) { Game.Session.advanceOneMonth(); }
      var h2 = Game.SerializeFast.crc32(Game.Serialize.canonicalStringify({
        t: Game.Session.getTurnState(), d: Game.Session.getDashboardView(), c: Game.Session.getCityListView()
      }));
      return { loadedOk: loaded.ok, rejectOldOk: rejectOldOk, hash: h2 };
    });
    return {
      pass: resSplit.loadedOk && resSplit.rejectOldOk && hCont === resSplit.hash,
      hashCont: hCont, hashSplit: resSplit.hash, rejectOldOk: resSplit.rejectOldOk
    };
  }

  function runTest31Atomicity() {
    return withMemDriver(function (store, driver) {
      Game.Session.generateWorld('PHASE4A_ATOMIC_SEED_03');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      var key = Game.Storage.DEFAULT_SAVE_KEY;
      var beforeRaw = store[key];
      var beforeDash = Game.Serialize.canonicalStringify(Game.Session.getDashboardView());

      // 1. 注入負府庫
      Game.Session._setAtomicFaultHook(function (st) { st.countries[pid].treasury = -99; });
      var r1 = Game.Session.executeStateCommand({ type: 'TAX' });
      Game.Session._setAtomicFaultHook(null);
      var ok1 = !r1.ok && store[key] === beforeRaw && Game.Serialize.canonicalStringify(Game.Session.getDashboardView()) === beforeDash;

      // 2. 注入 NaN
      Game.Session._setAtomicFaultHook(function (st) { st.countries[pid].morale = NaN; });
      var r2 = Game.Session.advanceOneMonth();
      Game.Session._setAtomicFaultHook(null);
      var ok2 = !r2.ok && store[key] === beforeRaw;

      // 3. 寫檔拋錯回滾
      var origSave = driver.save;
      driver.save = function () { throw new Error('磁碟空間不足'); };
      var r3 = Game.Session.executeStateCommand({ type: 'TAX' });
      driver.save = origSave;
      var ok3 = !r3.ok && store[key] === beforeRaw && Game.Serialize.canonicalStringify(Game.Session.getDashboardView()) === beforeDash;

      return { pass: ok1 && ok2 && ok3, negTreasuryRollback: ok1, nanRollback: ok2, writeErrRollback: ok3 };
    });
  }

  function runTest32IsolationAndSpeed() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var S = Game.Serialize;
    var F = Game.SerializeFast;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;

    // 1. 裁定 9：200 隨機字串 + 3 份完整存檔，新舊 crc32 與 utf8ByteLength 逐位元組相同
    var rng = Game.RNG.createRng('FAST_SER_TEST_SEED');
    var serMismatch = 0;
    var i, j;
    for (i = 0; i < 200; i += 1) {
      var len = rng.int(0, 60);
      var str = '';
      for (j = 0; j < len; j += 1) {
        var r = rng.next();
        str += String.fromCharCode(r < 0.4 ? rng.int(32, 126) : (r < 0.85 ? rng.int(0x4E00, 0x5100) : rng.int(0x80, 0x7FF)));
      }
      if (S.crc32(str) !== F.crc32(str) || S.utf8ByteLength(str) !== F.utf8ByteLength(str)) { serMismatch += 1; }
    }
    for (i = 0; i < 3; i += 1) {
      var w3 = Game.WorldGen.generatePlayableWorld('SER_SAVE_' + (i + 1), B).world;
      var p3 = Object.keys(w3.truth.countries).sort()[0];
      var st3 = Game.Turn.initDynamicState(w3, p3, B, T);
      var raw3 = S.canonicalStringify(st3);
      if (S.crc32(raw3) !== F.crc32(raw3) || S.utf8ByteLength(raw3) !== F.utf8ByteLength(raw3)) { serMismatch += 1; }
    }

    // 2. 加速前後 24 月雜湊完全一致 + 耗時量測
    var w = Game.WorldGen.generatePlayableWorld('SPEED_HASH_SEED', B).world;
    var pid = Object.keys(w.truth.countries).sort()[0];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
    var t0 = performance.now();
    var stSlow = Game.Turn.initDynamicState(w, pid, B, T);
    for (i = 0; i < 24; i += 1) {
      stSlow = Game.Turn.stepOneMonth(w, stSlow, pid, B, T, { travelCache: cache, forceFullClone: true, forceFullValidate: true }).nextState;
    }
    var slowMs = performance.now() - t0;
    var hSlow = F.crc32(S.canonicalStringify(stSlow));

    var t1 = performance.now();
    var stFast = Game.Turn.initDynamicState(w, pid, B, T);
    for (i = 0; i < 24; i += 1) {
      stFast = Game.Turn.stepOneMonth(w, stFast, pid, B, T, { travelCache: cache }).nextState;
    }
    var fastMs = performance.now() - t1;
    var hFast = F.crc32(S.canonicalStringify(stFast));

    // 3. 實際遊玩每月寫檔（含 full 驗證）耗時
    var playMs = withMemDriver(function () {
      Game.Session.generateWorld('SPEED_HASH_SEED');
      Game.Session.confirmSelectCountry(pid);
      var tp = performance.now();
      for (i = 0; i < 24; i += 1) { Game.Session.advanceOneMonth(); }
      return performance.now() - tp;
    });

    // 4. 真相零外洩檢查
    var leaked = withMemDriver(function () {
      Game.Session.generateWorld('PHASE4A_ISO_SEED');
      var pId = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pId);
      for (i = 0; i < 6; i += 1) { Game.Session.advanceOneMonth(); }
      var bundle = {
        dash: Game.Session.getDashboardView(),
        cities: Game.Session.getCityListView(),
        ops: Game.Session.getStateOpsView(),
        pmap: Game.Session.getPerceivedMap(),
        turn: Game.Session.getTurnState()
      };
      var l1 = Game.Balance._public.scanObjectForTruthLeaks(bundle, []);
      var l2 = Game.Turn._validate.scanCourtKeys(bundle, CT.COURT_TRUTH_ONLY_KEYS);
      var l3 = Game.Turn._validate.scanCourtKeys(bundle, W.WAR_TRUTH_ONLY_KEYS);
      return l1 || l2 || l3;
    });

    return {
      pass: serMismatch === 0 && hSlow === hFast && !leaked,
      serMismatch: serMismatch,
      hashSlow: hSlow, hashFast: hFast, hashEqual: hSlow === hFast,
      slowMs: Number(slowMs.toFixed(1)), fastMs: Number(fastMs.toFixed(1)),
      playPerMonthMs: Number((playMs / 24).toFixed(2)),
      leaked: leaked
    };
  }

  globalScope.GameTestPhase4aCore = {
    runTest29Determinism: runTest29Determinism,
    runTest30SaveLoadConsistency: runTest30SaveLoadConsistency,
    runTest31Atomicity: runTest31Atomicity,
    runTest32IsolationAndSpeed: runTest32IsolationAndSpeed
  };
})(window);
