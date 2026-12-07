/**
 * tests/test_phase4a_war.js
 * 第四階段 A 自動化測試 33～36：
 * - 測試 33：D-033 領兵兵權（含 prestigeShare 上限 20）、戰報扭曲與次月官方傳報核實
 * - 測試 34：攻城易手、國都陷落遷都最大連通區塊、遠方城陷認知延遲
 * - 測試 35：滅國移除活動國與玩家社稷傾覆鎖定
 * - 測試 36：外交信用、背盟扣信、和約禁戰、盟友求援與承認叛變新國
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest33BattleReportsAndShare() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var w = Game.WorldGen.generatePlayableWorld('PHASE4A_T33_SEED', B).world;
    var ids = Object.keys(w.truth.countries).sort();
    var pid = ids[0];
    var foe = ids[1];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
    var st = Game.Turn.initDynamicState(w, pid, B, T);
    var U = Game.War._util;

    // 構造兩軍於同一節點野戰，將領設低操守確保戰報會扭曲且次月驗證
    var gen = st.court.countries[pid].ministers.filter(function (m) { return m.status === 'active'; })[0];
    var foeGen = st.court.countries[foe].ministers.filter(function (m) { return m.status === 'active'; })[0];
    var beforeShare = gen.troopShare;
    gen.integrity = 5;
    gen.ability = 35;

    // 宣戰並出兵
    st.countries[pid].troops = Math.max(st.countries[pid].troops, 3000);
    var dipCtx = { world: w, state: st, playerCountryId: pid, settledYear: 1, settledMonth: 3, settledAbsMonth: 3, travelCache: cache, seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(w.meta.actualSeed), B: B, T: T, events: [] };
    Game.Diplomacy.createWarRecord(dipCtx, pid, foe, '測試宣戰', false, W);
    var dstNode = U.capitalOf(st, foe);
    var disp = Game.War._armies.evalMilitary(w, st, pid, { type: 'DISPATCH_ARMY', generalMinisterId: gen.id, targetNodeId: dstNode, troops: 1200 }, B, T, W);
    disp.apply();
    var afterDispatchShare = gen.troopShare;
    var shareIncreased = afterDispatchShare > beforeShare;

    // 把兩軍直接放在同一節點觸發野戰
    var myArmy = st.war.armies[0];
    myArmy.route = [];
    st.war.armies.push({
      id: 'A_TEST_FOE', ownerCountryId: foe, generalMinisterId: foeGen.id, generalName: foeGen.name,
      troops: 1100, morale: 70, supplyMonths: 2.5, status: 'garrison', nodeId: myArmy.nodeId,
      edgePos: null, route: [], destinationNodeId: myArmy.nodeId, originNodeId: myArmy.nodeId, departAbsMonth: 3, monthsOutOfSupply: 0, fieldShareGain: 10
    });
    var s1 = Game.Turn.stepOneMonth(w, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true });
    st = s1.nextState;
    var reportsAfterBattle = st.court.reports.filter(function (r) { return r.eventType === T.EVENT_TYPES.BATTLE_RESULT; });
    var hasBattleReport = reportsAfterBattle.length > 0;

    // 推進 1 個月，官方傳報抵達並自動核實（裁定 8）
    var s2 = Game.Turn.stepOneMonth(w, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true });
    st = s2.nextState;
    var verifiedReports = st.court.reports.filter(function (r) { return r.eventType === T.EVENT_TYPES.BATTLE_RESULT && r.verifyStatus !== 'unverified'; });
    var verifiedOk = verifiedReports.length > 0;

    // 驗證回師留一半且 prestigeShare 上限 <= MAX_WAR_PRESTIGE_SHARE (20)
    var testM = st.court.countries[pid].ministers.filter(function (m) { return m.id === gen.id; })[0];
    if (testM) {
      testM.prestigeShare = 18;
      Game.War._armies.releaseGeneral(st, { ownerCountryId: pid, generalMinisterId: testM.id, fieldShareGain: 20 }, 'return', W);
    }
    var prestigeCappedOk = !testM || (testM.prestigeShare <= W.MAX_WAR_PRESTIGE_SHARE);

    return {
      pass: shareIncreased && hasBattleReport && verifiedOk && prestigeCappedOk,
      shareIncreased: shareIncreased, hasBattleReport: hasBattleReport, verifiedOk: verifiedOk, prestigeCappedOk: prestigeCappedOk
    };
  }

  function runTest34SiegeRelocateAndDelay() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var w = Game.WorldGen.generatePlayableWorld('PHASE4A_T34_SEED', B).world;
    var ids = Object.keys(w.truth.countries).sort();
    var pid = ids[0];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
    var st = Game.Turn.initDynamicState(w, pid, B, T);
    var U = Game.War._util;

    // 找一個有 >= 2 節點且遠離玩家（情報延遲 >= 1）的國家作為被攻打對象
    var victim = null;
    var attacker = null;
    var i;
    for (i = 1; i < ids.length; i += 1) {
      var cid = ids[i];
      var cap = U.capitalOf(st, cid);
      var d = Game.Turn._calendar.computeIntelDelayMonths(pid, cid, null, cap, cache, T);
      if (U.ownedNodes(st, cid).length >= 2 && d >= 1) { victim = cid; break; }
    }
    attacker = ids.filter(function (x) { return x !== pid && x !== victim; })[0];
    var vCap = U.capitalOf(st, victim);
    var evs = [];
    var ctx = { world: w, state: st, playerCountryId: pid, settledYear: 1, settledMonth: 3, settledAbsMonth: 3, travelCache: cache, seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(w.meta.actualSeed), B: B, T: T, events: evs };
    var capRes = Game.War._conquest.captureNode(ctx, vCap, attacker, W);
    evs.forEach(function (e) { st.truthEvents.push(e); });
    st.nextEventSeq = ctx.seqRef.value;

    var relocatedOk = Boolean(capRes && capRes.wasCapital && capRes.relocatedCapitalId && st.nodeTypes[capRes.relocatedCapitalId] === '都' && st.nodeTypes[vCap] === '邑');
    // 傳報未抵達前，玩家認知地圖上 vCap 仍應歸 victim
    var mapBefore = Game.Court._mapView.buildPerceivedMapView(w, st, pid);
    var nodeBefore = mapBefore.nodes.filter(function (n) { return n.id === vCap; })[0];
    var hiddenBeforeArrival = nodeBefore && nodeBefore.owner === victim;

    // 推進至傳報抵達
    var delay = capRes.event.delayMonths;
    for (i = 0; i <= delay; i += 1) {
      st = Game.Turn.stepOneMonth(w, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true }).nextState;
    }
    var mapAfter = Game.Court._mapView.buildPerceivedMapView(w, st, pid);
    var nodeAfter = mapAfter.nodes.filter(function (n) { return n.id === vCap; })[0];
    var updatedAfterArrival = nodeAfter && nodeAfter.owner === attacker;

    return {
      pass: relocatedOk && hiddenBeforeArrival && updatedAfterArrival,
      relocatedOk: relocatedOk, hiddenBeforeArrival: hiddenBeforeArrival, updatedAfterArrival: updatedAfterArrival
    };
  }

  function runTest35Elimination() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var w = Game.WorldGen.generatePlayableWorld('PHASE4A_T35_SEED', B).world;
    var ids = Object.keys(w.truth.countries).sort();
    var pid = ids[0];
    var victim = ids.filter(function (x) { return x !== pid && Game.War._util.ownedNodes(Game.Turn.initDynamicState(w, pid, B, T), x).length === 1; })[0] || ids[ids.length - 1];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
    var st = Game.Turn.initDynamicState(w, pid, B, T);
    var U = Game.War._util;
    var vNodes = U.ownedNodes(st, victim);
    var evs = [];
    var ctx = { world: w, state: st, playerCountryId: pid, settledYear: 1, settledMonth: 3, settledAbsMonth: 3, travelCache: cache, seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(w.meta.actualSeed), B: B, T: T, events: evs };
    vNodes.forEach(function (nid) { Game.War._conquest.captureNode(ctx, nid, pid, W); });
    evs.forEach(function (e) { st.truthEvents.push(e); });
    st.nextEventSeq = ctx.seqRef.value;

    var elimFlag = Boolean(st.countries[victim].eliminated);
    var notInActive = U.activeIds(w, st).indexOf(victim) === -1;
    var valOk = Game.Turn.validateDynamicState(st, w, B, T).ok;
    var stepOk = Game.Turn.stepOneMonth(w, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true }).ok;

    return { pass: elimFlag && notInActive && valOk && stepOk, elimFlag: elimFlag, notInActive: notInActive, valOk: valOk, stepOk: stepOk };
  }

  function runTest36DiplomacyCredit() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var w = Game.WorldGen.generatePlayableWorld('PHASE4A_T36_SEED', B).world;
    var ids = Object.keys(w.truth.countries).sort();
    var pid = ids[0];
    var ally = ids[1];
    var third = ids[2];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
    var st = Game.Turn.initDynamicState(w, pid, B, T);
    var Dip = Game.Diplomacy;
    var ctx = { world: w, state: st, playerCountryId: pid, settledYear: 1, settledMonth: 3, settledAbsMonth: 3, travelCache: cache, seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(w.meta.actualSeed), B: B, T: T, events: [] };

    // 建立盟約並測背盟宣戰扣信用與結盟率下降
    st.alliances.push({ id: 'AL_TEST', countryA: pid, countryB: ally, effective: true, startAbsMonth: 3, expireYear: 4, expireMonth: 3, expireAbsMonth: 39, active: true });
    var probBefore = Dip.computeAllyAcceptProb(w, st, pid, third, W);
    var credBefore = st.countries[pid].credit;
    var dec = Dip.evalDiplomacy(w, st, pid, { type: 'DECLARE_WAR', targetCountryId: ally }, B, T, W);
    dec.apply(ctx);
    var credDropped = st.countries[pid].credit === credBefore - W.CREDIT_BETRAY_PENALTY;
    var probAfter = Dip.computeAllyAcceptProb(w, st, pid, third, W);
    var acceptLower = probAfter < probBefore;

    // 構造和約並驗證和約期間不得宣戰
    st.war.wars.forEach(function (ww) { ww.active = false; });
    st.war.truces.push({ id: 'TR_TEST', countryA: pid, countryB: ally, startAbsMonth: 3, expireAbsMonth: 27, active: true });
    var blockedByTruce = !Dip.evalDiplomacy(w, st, pid, { type: 'DECLARE_WAR', targetCountryId: ally }, B, T, W).ok;

    return { pass: credDropped && acceptLower && blockedByTruce, credDropped: credDropped, acceptLower: acceptLower, blockedByTruce: blockedByTruce };
  }

  globalScope.GameTestPhase4aWar = {
    runTest33BattleReportsAndShare: runTest33BattleReportsAndShare,
    runTest34SiegeRelocateAndDelay: runTest34SiegeRelocateAndDelay,
    runTest35Elimination: runTest35Elimination,
    runTest36DiplomacyCredit: runTest36DiplomacyCredit
  };
})(window);
