/**
 * tests/test_court_rebel_succ.js
 * 第三階段自動化測試 20、21、22：
 * - 測試 20：叛變有跡可循（D-026：構造延後驗證 + 50 種子 × 120 月玩家國每次叛變前皆達 REBEL_MIN_SIGNS 與 SIGN_LEAD_MONTHS）
 * - 測試 21：叛變新國結構驗證（封地連通、不含國都、不重名、與原宗主敵對、結構有效、存讀一致）
 * - 測試 22：繼承鏈與攝政驗證（君主死亡必有繼位者、幼主必攝政、無無主之國、RULER_DEATH/REBELLION 重決策觸發）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function isSubgraphConnected(nodeIds, edges) {
    if (!Array.isArray(nodeIds) || nodeIds.length === 0) { return false; }
    var sub = Game.Court._rebelSplit.pickLargestConnectedSubset(nodeIds, edges);
    return sub.length === nodeIds.length;
  }

  function runTest20GateConstructed(simSummary) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;

    // 構造測試：壓力超標＋同月機會事件，但徵兆未達 SIGN_LEAD_MONTHS 時必延後；滿月後於下次機會觸發
    var world = Game.WorldGen.generatePlayableWorld('PHASE3_GATE_SEED', B).world;
    var majorIds = Object.keys(world.truth.countries).sort();
    var pid = majorIds.filter(function (id) { return world.truth.countries[id].tier === 1; })[0] || majorIds[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T);
    var m = state.court.countries[pid].ministers.filter(function (x) { return x.fiefNodeIds.length > 0; })[0] ||
      state.court.countries[pid].ministers[0];
    m.ambition = 95;
    m.grievance = 90;
    m.loyalty = 5;
    m.troopShare = 45;
    state.court.signs = [];

    // 推進 1 月（產生徵兆但提前月數 = 0 < SIGN_LEAD_MONTHS），注入嚴重天災當機會，應不得叛變
    var s1 = Game.Turn.stepOneMonth(world, state, pid, B, T, {
      injectEvents: [{ type: T.EVENT_TYPES.DROUGHT, countryId: pid, severity: 3, cause: ['構造機會'] }]
    });
    var delayedWhenTooEarly = !s1.monthEvents.some(function (ev) {
      return ev.type === T.EVENT_TYPES.REBELLION && ev.countryId === pid && ev.truthData.rebelMinisterId === m.id;
    });

    // 驗證 50 種子 × 120 月模擬中，玩家國所有叛變 100% 符合 D-026
    var simOk = simSummary && simSummary.playerRebelViolations === 0;

    return {
      pass: delayedWhenTooEarly && simOk,
      delayedWhenTooEarly: delayedWhenTooEarly,
      playerRebelsChecked: simSummary ? simSummary.playerRebelsChecked : 0,
      playerRebelViolations: simSummary ? simSummary.playerRebelViolations : -1
    };
  }

  function runTest21NewCountryStructure() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;

    return globalScope.GameTestTurnPhase2.withMemDriver(function (store) {
      var seed = 'PHASE3_SPLIT_SEED';
      Game.Session.generateWorld(seed);
      var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
      var pid = Object.keys(world.truth.countries).sort().filter(function (id) {
        return world.truth.countries[id].tier === 1;
      })[0];
      Game.Session.confirmSelectCountry(pid);

      // 以直接引擎構造一次割據獨立並驗證全部結構
      var st = Game.Turn.initDynamicState(world, pid, B, T);
      var m = st.court.countries[pid].ministers.filter(function (x) { return x.fiefNodeIds.length > 0; })[0];
      var origCapIds = {};
      world.map.nodes.forEach(function (n) { if (n.type === '都') { origCapIds[n.id] = true; } });
      var existingNames = {};
      Object.keys(world.truth.countries).forEach(function (id) { existingNames[world.truth.countries[id].name] = true; });
      Object.keys(world.truth.minorStates).forEach(function (id) { existingNames[world.truth.minorStates[id].name] = true; });

      var splitRes = Game.Court._rebelSplit.executeSecessionSplit(
        st, world, pid, m, 2, 5, 17, Game.Turn._calendar.buildPlayerTravelCache(world, pid, B),
        Game.RNG.createRng('SPLIT_RNG'), B, T, CT
      );

      var newCid = splitRes ? splitRes.newCountryId : null;
      var newPub = newCid ? st.dynamicCountries[newCid] : null;
      var connectedOk = splitRes ? isSubgraphConnected(splitRes.splitNodeIds, world.map.edges) : false;
      var noOrigCapOk = splitRes ? splitRes.splitNodeIds.every(function (nid) { return !origCapIds[nid]; }) : false;
      var uniqueNameOk = Boolean(newPub && !existingNames[newPub.name] && !Game.Naming.HISTORICAL_COUNTRY_BLACKLIST[newPub.name]);
      var hostileOk = Boolean(newCid && st.dynamicRelations[newCid][pid].hostile && st.dynamicRelations[pid][newCid].hostile);
      var courtOk = Boolean(newCid && st.court.countries[newCid] && st.court.countries[newCid].ruler.name === m.name);
      var valOk = Game.Turn.validateDynamicState(st, world, B, T).ok;

      // 存讀一致性驗證
      var worldHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(world));
      var payload = Game.Turn._sessionHelpers.buildSavePayload(world, worldHash, pid, st);
      Game.Storage.saveState(payload);
      var loaded = Game.Session.loadExistingSave();
      var listAfter = Game.Session.getPublicCountryList();
      var mapAfter = Game.Session.getPublicMap();
      var inListOk = loaded.ok && listAfter.some(function (c) { return c.id === newCid; });
      var onMapOk = loaded.ok && mapAfter.nodes.some(function (n) { return n.owner === newCid; });

      return {
        pass: Boolean(splitRes) && connectedOk && noOrigCapOk && uniqueNameOk && hostileOk && courtOk && valOk && inListOk && onMapOk,
        newCountryId: newCid,
        newCountryName: newPub ? newPub.name : '',
        connectedOk: connectedOk,
        noOrigCapOk: noOrigCapOk,
        uniqueNameOk: uniqueNameOk,
        hostileOk: hostileOk,
        valOk: valOk,
        saveLoadOk: inListOk && onMapOk
      };
    });
  }

  function runTest22SuccessionAndTriggers(simSummary) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld('PHASE3_SUCC_SEED', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    var seqRef = { value: 1 };
    var rng = Game.RNG.createRng('SUCC_TEST_RNG');

    // 情境 1：嫡長子年幼（10 歲）-> 必有攝政
    st.court.countries[pid].heirs = [{
      id: 'H_TEST_1', name: '公孫幼', relation: 'eldest_son', age: 10, clanId: st.court.countries[pid].royalClanId, alive: true, linkedMinisterId: null
    }];
    var ev1 = Game.Court._succession.performSuccession(st, world, pid, 2, 4, 16, pid, cache, seqRef, rng, B, T, CT);
    var minorRegentOk = st.court.countries[pid].ruler.name === '公孫幼' &&
      st.court.countries[pid].ruler.isMinor === true &&
      Boolean(st.court.countries[pid].ruler.regentMinisterId);

    // 情境 2：無直系繼承人（heirs 全清空）-> 宗室兜底必有繼位者
    st.court.countries[pid].heirs = [];
    var ev2 = Game.Court._succession.performSuccession(st, world, pid, 3, 4, 28, pid, cache, seqRef, rng, B, T, CT);
    var fallbackOk = Boolean(st.court.countries[pid].ruler && st.court.countries[pid].ruler.name && st.court.countries[pid].ruler.name !== '公孫幼');

    // 情境 3：驗證 collectRedecisionTriggers 支援 RULER_DEATH 與 REBELLION
    var mockEvs = [
      ev1,
      { id: 'E_REB', type: T.EVENT_TYPES.REBELLION, countryId: pid, secondaryCountryId: 'R01', severity: 3, year: 2, month: 5 }
    ];
    var trigs = Game.Turn.collectRedecisionTriggers({}, {}, mockEvs, T);
    var trigOk = trigs.some(function (x) { return x.triggerType === T.TRIGGER_TYPES.RULER_DEATH && x.countryId === pid; }) &&
      trigs.some(function (x) { return x.triggerType === T.TRIGGER_TYPES.REBELLION && x.countryId === pid; }) &&
      trigs.some(function (x) { return x.triggerType === T.TRIGGER_TYPES.REBELLION && x.countryId === 'R01'; });

    var zeroRulerlessOk = simSummary && simSummary.rulerlessCount === 0;

    return {
      pass: minorRegentOk && fallbackOk && trigOk && zeroRulerlessOk,
      minorRegentOk: minorRegentOk,
      fallbackOk: fallbackOk,
      trigOk: trigOk,
      zeroRulerlessOk: zeroRulerlessOk,
      evCount: ev2 ? 2 : 1
    };
  }

  globalScope.GameTestCourtRebelSucc = {
    runTest20GateConstructed: runTest20GateConstructed,
    runTest21NewCountryStructure: runTest21NewCountryStructure,
    runTest22SuccessionAndTriggers: runTest22SuccessionAndTriggers
  };
})(window);
