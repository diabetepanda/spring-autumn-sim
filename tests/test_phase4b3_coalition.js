/**
 * tests/test_phase4b3_coalition.js
 * 4B-3 合縱外交自動化測試 76～79（D-062～D-064）：
 * - 測試 76（H-1）：玩家發起合縱（1～3 國、各取所下／指定分城）、加盟率受關係／仇隙／實力／性格影響、預覽不讀真相
 * - 測試 77（H-2）：盟軍於限期內實質出兵往目標推進、地圖以盟國顏色顯示盟軍與目標（零 S7 鍵）、聯軍進度正確記載
 * - 測試 78（H-3）：背約與嫌隙（拖延出兵、私下議和、違反／履約分城約定，受性格影響並扣信惡化關係）
 * - 測試 79（H-4/H-5＋舊檔）：AI 合縱頻率上限、合縱耳目傳聞不讀真相（篡改真相與密謀輸出不變）、舊存檔載入相容
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function boot(seed) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CC = Game.Coalition.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T);
    return { world: world, pid: pid, state: state, B: B, T: T, W: W, CC: CC };
  }

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    Game.Storage.setDriver({
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    });
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function hasAnyTruthLeak(obj) {
    var CT = Game.Court.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    return Boolean(
      Game.Balance._public.scanObjectForTruthLeaks(obj, []) ||
      Game.Turn._validate.scanCourtKeys(obj, CT.COURT_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, W.WAR_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, EC.MEMORIAL_TRUTH_ONLY_KEYS)
    );
  }

  function makeDipCtx(world, state, pid, B, T) {
    return {
      world: world, state: state, playerCountryId: pid,
      settledYear: state.year, settledMonth: state.month, settledAbsMonth: state.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(world, pid, B),
      seqRef: { value: state.nextEventSeq },
      rootRng: Game.RNG.createRng(world.meta.actualSeed),
      B: B, T: T, events: []
    };
  }

  function runTest76PlayerCoalitionPreview() {
    var ctx = boot('COAL_TEST_76');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var target = ids[1];
    var inv1 = ids[2];
    var inv2 = ids[3];
    var st = Game.Serialize.deepClone(ctx.state);
    st.war.truces = [];

    // 1. 邀 0 國或 4 國必拒絕；邀 1～3 國可行
    var bad0 = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_COALITION', targetCountryId: target, inviteeIds: [] }, ctx.B, ctx.T, ctx.W);
    var bad4 = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_COALITION', targetCountryId: target, inviteeIds: ids.slice(2, 6) }, ctx.B, ctx.T, ctx.W);
    var boundsOk = !bad0.ok && !bad4.ok;

    // 2. 純感知預覽篡改真相欄位（effective / personality / troops / inFamine）輸出逐字完全相同且零真相鍵
    var est1 = Game.Coalition._view.estimateCoalitionInvitePerceived(ctx.world, st, pid, inv1, target, true);
    var stMut = Game.Serialize.deepClone(st);
    stMut.alliances.forEach(function (a) { a.effective = !a.effective; });
    stMut.countries[inv1].troops = 99999;
    stMut.countries[inv1].inFamine = true;
    stMut.countries[inv1].credit = 5;
    stMut.court.countries[inv1].ruler.personality = '剛愎自用';
    var est2 = Game.Coalition._view.estimateCoalitionInvitePerceived(ctx.world, stMut, pid, inv1, target, true);
    var previewIsoOk = Game.Serialize.canonicalStringify(est1) === Game.Serialize.canonicalStringify(est2) && !hasAnyTruthLeak(est1);

    // 3. 真值接受率確實受關係、仇隙、分城誘因影響
    var stProb = Game.Serialize.deepClone(st);
    stProb.alliances = [];
    stProb.dynamicRelations = {};
    var pBase = Game.Coalition._engine.computeTrueCoalitionAcceptProb(ctx.world, stProb, pid, inv1, target, false, ctx.W);
    stProb.alliances.push({ id: 'AL_C76', countryA: pid, countryB: inv1, effective: true, active: true, startAbsMonth: 1, expireAbsMonth: 60 });
    stProb.dynamicRelations[inv1] = {};
    stProb.dynamicRelations[inv1][target] = { hostile: true };
    var pBoost = Game.Coalition._engine.computeTrueCoalitionAcceptProb(ctx.world, stProb, pid, inv1, target, true, ctx.W);
    var probFactorsOk = pBoost > pBase;

    // 4. 實際發起合縱（指定分城）並成立聯軍
    stProb.countries[pid].credit = 95;
    stProb.countries[inv1].inFamine = false;
    stProb.countries[inv2].inFamine = false;
    stProb.alliances.push({ id: 'AL_C76B', countryA: pid, countryB: inv2, effective: true, active: true, startAbsMonth: 1, expireAbsMonth: 60 });
    stProb.dynamicRelations[inv2] = {};
    stProb.dynamicRelations[inv2][target] = { hostile: true };
    var tgtNodes = Game.War._util.ownedNodes(stProb, target);
    var asg = {};
    if (tgtNodes[0]) { asg[tgtNodes[0]] = inv1; }
    var ev = Game.Diplomacy.evalDiplomacy(ctx.world, stProb, pid, {
      type: 'PROPOSE_COALITION', targetCountryId: target, inviteeIds: [inv1, inv2],
      partitionMode: 'ASSIGNED', assignedNodes: asg
    }, ctx.B, ctx.T, ctx.W);
    var dCtx = makeDipCtx(ctx.world, stProb, pid, ctx.B, ctx.T);
    if (ev.ok) { ev.apply(dCtx); }
    var formedOk = ev.ok && stProb.war.coalitions.length >= 1 &&
      stProb.war.coalitions[0].partitionMode === 'ASSIGNED' &&
      Boolean(Game.War._util.activeWar(stProb, pid, target));

    return {
      pass: Boolean(boundsOk && previewIsoOk && probFactorsOk && formedOk),
      detail: 'bounds=' + boundsOk + ' iso=' + previewIsoOk + ' prob=' + probFactorsOk + ' formed=' + formedOk
    };
  }

  function runTest77CoalitionDispatchMap() {
    var ctx = boot('COAL_TEST_77');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var target = ids[1];
    var ally = ids[2];
    var st = Game.Serialize.deepClone(ctx.state);
    st.war.truces = [];
    st.countries[ally].troops = Math.max(st.countries[ally].troops, 5000);
    st.countries[ally].foodStock = Math.max(st.countries[ally].foodStock, 60000);
    st.countries[ally].inFamine = false;
    st.court.countries[ally].ruler.personality = '仁厚守禮';

    var dCtx = makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
    Game.Coalition._engine.createCoalitionRecord(dCtx, pid, target, [ally], 'KEEP_CAPTURED', {}, false, ctx.W);

    // 推進至多 COALITION_DISPATCH_DEADLINE_MONTHS (4) 個月，盟軍必須真的派出軍隊朝目標城前進
    var dispatchedInDeadline = false;
    var mapOk = false;
    var svgOk = false;
    var progressOk = false;
    var m;
    for (m = 0; m < ctx.CC.COALITION_DISPATCH_DEADLINE_MONTHS; m += 1) {
      var step = Game.Turn.stepOneMonth(ctx.world, st, pid, ctx.B, ctx.T, {
        travelCache: dCtx.travelCache
      });
      if (!step.ok) { break; }
      st = step.nextState;
      var allyArmy = st.war.armies.filter(function (a) {
        return a.ownerCountryId === ally && (a.status === 'marching' || a.status === 'sieging');
      })[0];
      var coal = st.war.coalitions[0];
      var allyMem = coal && coal.members.filter(function (x) { return x.countryId === ally; })[0];
      if (allyArmy && allyMem && allyMem.dispatched) {
        dispatchedInDeadline = true;
        var pMap = Game.Court._mapView.buildPerceivedMapView(ctx.world, st, pid);
        var caList = pMap.coalitionArmies || [];
        mapOk = caList.some(function (ca) { return ca.ownerId === ally && Boolean(ca.color) && Boolean(ca.targetNodeName); }) &&
          !hasAnyTruthLeak(caList);
        var svg = Game.UI.MapSvgLayers.buildArmiesMarkup([], [], caList);
        svgOk = svg.indexOf('data-coalition-ally="1"') !== -1 && svg.indexOf(caList[0].color) !== -1;
        var cView = Game.Coalition._view.buildCoalitionView(ctx.world, st, pid);
        var cv0 = cView && cView.activeCoalitions && cView.activeCoalitions[0];
        progressOk = Boolean(cv0 && cv0.members.some(function (x) { return x.countryId === ally && x.dispatched; })) &&
          !hasAnyTruthLeak(cView);
        break;
      }
    }

    return {
      pass: Boolean(dispatchedInDeadline && mapOk && svgOk && progressOk),
      detail: 'dispatched=' + dispatchedInDeadline + ' map=' + mapOk + ' svg=' + svgOk + ' progress=' + progressOk
    };
  }

  function runTest78CoalitionBetrayal() {
    var ctx = boot('COAL_TEST_78');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var target = ids[1];
    var ally = ids[2];
    var st = Game.Serialize.deepClone(ctx.state);
    st.war.truces = [];
    var tgtNodes = Game.War._util.ownedNodes(st, target);
    var asgNode = tgtNodes.filter(function (nid) { return st.nodeTypes[nid] !== '都'; })[0] || tgtNodes[0];

    // 1. 違反分城約定 vs 履約移交（以多次不同月號種子驗證高背約性格會觸發違約且扣信惡化關係）
    var sawBreak = false;
    var sawHonor = false;
    var attempt;
    for (attempt = 0; attempt < 25 && (!sawBreak || !sawHonor); attempt += 1) {
      var stP = Game.Serialize.deepClone(st);
      stP.absMonth = 10 + attempt;
      stP.court.countries[ally].ruler.personality = '陰鷙善斷';
      var pCtx = makeDipCtx(ctx.world, stP, pid, ctx.B, ctx.T);
      pCtx.settledAbsMonth = stP.absMonth;
      var asgMap = {};
      asgMap[asgNode] = pid;
      Game.Coalition._engine.createCoalitionRecord(pCtx, pid, target, [ally], 'ASSIGNED', asgMap, false, ctx.W);
      var creditBefore = stP.countries[ally].credit;
      Game.War._conquest.captureNode(pCtx, asgNode, ally, ctx.W, { preGarrison: 500 });
      var coal = stP.war.coalitions[0];
      var allyMem = coal.members.filter(function (x) { return x.countryId === ally; })[0];
      if (allyMem && allyMem.betrayedPartition && stP.nodeOwners[asgNode] === ally && stP.countries[ally].credit < creditBefore) {
        sawBreak = true;
      } else if (stP.nodeOwners[asgNode] === pid) {
        sawHonor = true;
      }
    }

    // 2. 私下議和（滿 6 月、糧荒＋低兵＋陰鷙性格，多輪嘗試必觸發退出合縱、簽停戰、扣信並生隙）
    var sawSepPeace = false;
    for (attempt = 0; attempt < 25 && !sawSepPeace; attempt += 1) {
      var stS = Game.Serialize.deepClone(st);
      stS.absMonth = 20 + attempt;
      stS.countries[ally].inFamine = true;
      stS.countries[ally].troops = 800;
      stS.court.countries[ally].ruler.personality = '陰鷙善斷';
      var sCtx = makeDipCtx(ctx.world, stS, pid, ctx.B, ctx.T);
      sCtx.settledAbsMonth = stS.absMonth;
      var coalS = Game.Coalition._engine.createCoalitionRecord(sCtx, pid, target, [ally], 'KEEP_CAPTURED', {}, false, ctx.W);
      coalS.startAbsMonth = stS.absMonth - 8;
      var cBefore = stS.countries[ally].credit;
      Game.Coalition._engine.stepCoalitionsMonth(sCtx, ctx.W);
      var aMem = coalS.members.filter(function (x) { return x.countryId === ally; })[0];
      if (aMem && aMem.betrayed && aMem.betrayReason === 'SEPARATE_PEACE' &&
          stS.countries[ally].credit < cBefore &&
          Boolean(Game.War._util.activeTruce(stS, ally, target))) {
        sawSepPeace = true;
      }
    }

    // 3. 拖延出兵（逾限未發或擲骰觸發）
    var stD = Game.Serialize.deepClone(st);
    stD.countries[ally].troops = 100; // 兵力不足逾限無法出兵 -> 觸發拖延紀錄與扣信
    var dCtx = makeDipCtx(ctx.world, stD, pid, ctx.B, ctx.T);
    var coalD = Game.Coalition._engine.createCoalitionRecord(dCtx, pid, target, [ally], 'KEEP_CAPTURED', {}, false, ctx.W);
    coalD.members.forEach(function (x) { x.deadlineAbsMonth = stD.absMonth; });
    var dCreditBefore = stD.countries[ally].credit;
    Game.Coalition._engine.stepCoalitionsMonth(dCtx, ctx.W);
    var delayOk = coalD.members.some(function (x) { return x.countryId === ally && x.delayed; }) &&
      stD.countries[ally].credit < dCreditBefore;

    return {
      pass: Boolean(sawBreak && sawHonor && sawSepPeace && delayOk),
      detail: 'break=' + sawBreak + ' honor=' + sawHonor + ' sepPeace=' + sawSepPeace + ' delay=' + delayOk
    };
  }

  function runTest79AiCoalitionCapsRumors() {
    var ctx = boot('COAL_TEST_79');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var st = Game.Serialize.deepClone(ctx.state);

    // 1. 讓玩家過度強大（佔 ≥ 8 城、佔比 ≥ 8%、兵力極高），推進數年驗證 AI 會發起合縱伐玩家且受頻率／次數上限控管
    var allNodes = Object.keys(st.nodeOwners).sort();
    var given = 0;
    var i;
    for (i = 0; i < allNodes.length && given < 8; i += 1) {
      var nid = allNodes[i];
      if (st.nodeOwners[nid] !== pid && st.nodeTypes[nid] !== '都') {
        st.nodeOwners[nid] = pid;
        given += 1;
      }
    }
    st.countries[pid].troops = 25000;
    st.war.truces = [];
    st.alliances = [];
    var antiPlayerPlotsOrFormed = 0;
    var capRespected = true;
    var m;
    var curAbs = 18;
    for (m = 0; m < 120; m += 1) {
      var stepCtx = makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
      stepCtx.settledAbsMonth = curAbs + m;
      stepCtx.settledYear = 2 + Math.floor(m / 12);
      stepCtx.settledMonth = (m % 12) + 1;
      Game.Coalition._engine.stepCoalitionsMonth(stepCtx, ctx.W);
      if (st.war.coalitionPlots.some(function (p) { return p.targetCountryId === pid; }) ||
          st.war.coalitions.some(function (c) { return c.targetCountryId === pid; })) {
        antiPlayerPlotsOrFormed += 1;
      }
      var actCnt = st.war.coalitions.filter(function (c) { return c.active; }).length + st.war.coalitionPlots.length;
      if (actCnt > ctx.CC.COALITION_MAX_ACTIVE_GLOBAL) { capRespected = false; }
      if ((st.war.coalitionMeta.antiPlayerCount || 0) > ctx.CC.COALITION_ANTI_PLAYER_MAX_PER_GAME) { capRespected = false; }
      if (st.war.coalitionMeta.aiFormedHistory.length > ctx.CC.COALITION_AI_MAX_PER_DECADE) { capRespected = false; }
    }
    var aiCoalitionCapOk = antiPlayerPlotsOrFormed > 0 && capRespected;

    // 2. 合縱耳目傳聞不讀真相：篡改 coalitionPlots、troops、personality、expansionist、effective，輸出必須逐字完全相同且零真相鍵
    var stR1 = Game.Serialize.deepClone(ctx.state);
    stR1.perception.perceivedNodeOwners = Game.Serialize.deepClone(stR1.nodeOwners);
    var pNodes = Object.keys(stR1.nodeOwners).sort();
    var addedP = 0;
    for (i = 0; i < pNodes.length && addedP < 5; i += 1) {
      if (stR1.nodeOwners[pNodes[i]] !== pid && stR1.nodeTypes[pNodes[i]] !== '都') {
        stR1.nodeOwners[pNodes[i]] = pid;
        stR1.perception.perceivedNodeOwners[pNodes[i]] = pid;
        addedP += 1;
      }
    }
    // 找一個會產出傳聞的月號
    var foundRumor = null;
    var rumorMonth = 10;
    for (m = 10; m < 60 && !foundRumor; m += 1) {
      stR1.absMonth = m;
      foundRumor = Game.Coalition._view.generatePerceivedCoalitionRumor(ctx.world, stR1, pid);
      if (foundRumor) { rumorMonth = m; }
    }
    stR1.absMonth = rumorMonth;
    var stR2 = Game.Serialize.deepClone(stR1);
    stR2.war.coalitionPlots = [{ id: 'FAKE_PLOT', targetCountryId: pid, memberIds: [ids[1], ids[2]], launchAbsMonth: rumorMonth + 2 }];
    ids.forEach(function (cid) {
      if (stR2.countries[cid]) { stR2.countries[cid].troops = 77777; stR2.countries[cid].inFamine = true; }
      if (stR2.court.countries[cid]) { stR2.court.countries[cid].ruler.personality = '雄猜好戰'; }
    });
    stR2.alliances.forEach(function (a) { a.effective = false; });
    var r1 = Game.Coalition._view.generatePerceivedCoalitionRumor(ctx.world, stR1, pid);
    var r2 = Game.Coalition._view.generatePerceivedCoalitionRumor(ctx.world, stR2, pid);
    var rumorIsoOk = Boolean(r1 && r2 && Game.Serialize.canonicalStringify(r1) === Game.Serialize.canonicalStringify(r2) &&
      r1.summary.indexOf('使者') !== -1 && !hasAnyTruthLeak(r1));

    // 3. 舊存檔缺合縱欄位讀檔相容並推進 12 月
    var legacyOk = withMemDriver(function (store) {
      Game.Session.generateWorld('COAL_LEGACY_79');
      var p = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(p);
      var env = JSON.parse(store[Game.Storage.DEFAULT_SAVE_KEY]);
      var ds = env.payload.dynamicState;
      delete ds.war.coalitions;
      delete ds.war.coalitionPlots;
      delete ds.war.coalitionMeta;
      delete ds.perception.coalitionRumors;
      Game.Storage.saveState(env.payload);
      if (!Game.Session.loadExistingSave().ok) { return false; }
      var k;
      for (k = 0; k < 12; k += 1) { if (!Game.Session.advanceOneMonth().ok) { return false; } }
      var cv = Game.Session.getCoalitionView();
      return Boolean(cv && Array.isArray(cv.activeCoalitions) && Array.isArray(cv.rumors));
    });

    return {
      pass: Boolean(aiCoalitionCapOk && rumorIsoOk && legacyOk),
      detail: 'aiCap=' + aiCoalitionCapOk + ' rumorIso=' + rumorIsoOk + ' legacy=' + legacyOk
    };
  }

  globalScope.GameTestPhase4b3Coalition = {
    runTest76PlayerCoalitionPreview: runTest76PlayerCoalitionPreview,
    runTest77CoalitionDispatchMap: runTest77CoalitionDispatchMap,
    runTest78CoalitionBetrayal: runTest78CoalitionBetrayal,
    runTest79AiCoalitionCapsRumors: runTest79AiCoalitionCapsRumors
  };
})(window);
