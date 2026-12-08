/**
 * tests/test_phase4b15_round_a.js
 * 4B-1.5 A 回合自動化測試 62～65：
 * - 62：A-1 回師卡死回歸（AUDIT_STUCK_1、首邊回師、議和回師、遷都改道、無路拒令、非受阻禁突圍）
 * - 63：A-1 連續受阻輾轉歸國、按鈕永不鎖死、受阻手動突圍與舊存檔讀檔自動修復
 * - 64：A-2 在外軍隊中文資訊、真剩餘月數（與實步進一致＋24月以上上限）與地圖小標籤零真相外洩
 * - 65：A-2 攻城已圍月數、純己方白話戰況（改敵真相不變）與攻城折損過半停下奏報（同城僅一次）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function boot(seed) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T);
    return { world: world, pid: pid, state: state, B: B, T: T, W: W };
  }

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    Game.Storage.setDriver({
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? true : false; },
      remove: function (k) { delete store[k]; }
    });
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function cloneDisconnectedWorld(world, isolatedNodeId) {
    var w2 = Game.Serialize.deepClone(world);
    w2.map.edges = w2.map.edges.filter(function (e) {
      return e.from !== isolatedNodeId && e.to !== isolatedNodeId;
    });
    return w2;
  }

  function runTest62RecallStuckRegression() {
    var ctx = boot('AUDIT_STUCK_1');
    var cap = Game.War._util.capitalOf(ctx.state, ctx.pid);
    var m0 = ctx.state.court.countries[ctx.pid].ministers[0];

    // 1. 規格重現：AUDIT_STUCK_1、2000 人停在敵城 N009、status=returning、route=[]
    var st1 = Game.Serialize.deepClone(ctx.state);
    st1.court.countries[ctx.pid].ministers[0].commandingArmyId = 'A_STUCK_1';
    st1.war.armies.push({
      id: 'A_STUCK_1', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 2000, initialTroops: 2000, morale: 70, supplyMonths: ctx.W.ARMY_INIT_SUPPLY_MONTHS,
      status: 'returning', nodeId: 'N009', edgePos: null, route: [],
      destinationNodeId: cap, originNodeId: cap, departAbsMonth: st1.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 10
    });
    var k;
    for (k = 0; k < 6; k += 1) {
      st1 = Game.Turn.stepOneMonth(ctx.world, st1, ctx.pid, ctx.B, ctx.T, { suppressRandomEvents: true }).nextState;
    }
    var returnedOk = !st1.war.armies.some(function (a) { return a.id === 'A_STUCK_1'; }) &&
      st1.court.countries[ctx.pid].ministers[0].commandingArmyId === null;

    // 2. 剛離國都在首邊上（nodeId === cap, edgePos !== null）按 RECALL_ARMY 應立即歸建不卡死
    var st2 = Game.Serialize.deepClone(ctx.state);
    st2.court.countries[ctx.pid].ministers[0].commandingArmyId = 'A_EDGE_CAP';
    st2.war.armies.push({
      id: 'A_EDGE_CAP', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 1200, initialTroops: 1200, morale: 70, supplyMonths: 2.5,
      status: 'marching', nodeId: cap,
      edgePos: { edgeId: 'E_TMP', fromNodeId: cap, toNodeId: 'N009', terrain: '河川', progress: 0.4, base: 2.05 },
      route: ['N009'], destinationNodeId: 'N009', originNodeId: cap, departAbsMonth: st2.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 8
    });
    // 正常行軍中不可使用 FORCE_RETURN_ARMY
    var noCheatMarch = !Game.War._armies.evalMilitary(ctx.world, st2, ctx.pid, { type: 'FORCE_RETURN_ARMY', armyId: 'A_EDGE_CAP' }, ctx.B, ctx.T, ctx.W).ok;
    var recCap = Game.War._armies.evalMilitary(ctx.world, st2, ctx.pid, { type: 'RECALL_ARMY', armyId: 'A_EDGE_CAP' }, ctx.B, ctx.T, ctx.W);
    if (recCap.ok) { recCap.apply(); }
    var capImmediateOk = recCap.ok && !st2.war.armies.some(function (a) { return a.id === 'A_EDGE_CAP'; }) &&
      st2.court.countries[ctx.pid].ministers[0].commandingArmyId === null;

    // 3. 無路可回時 RECALL_ARMY 必回 ok: false 並附白話原因（絕不寫空路線回 ok: true）
    var wIso = cloneDisconnectedWorld(ctx.world, 'N009');
    var st3 = Game.Serialize.deepClone(ctx.state);
    st3.war.armies.push({
      id: 'A_NO_ROAD', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 1500, initialTroops: 1500, morale: 70, supplyMonths: 2.5,
      status: 'sieging', nodeId: 'N009', edgePos: null, route: [],
      destinationNodeId: 'N009', originNodeId: cap, departAbsMonth: st3.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 8
    });
    var recFail = Game.War._armies.evalMilitary(wIso, st3, ctx.pid, { type: 'RECALL_ARMY', armyId: 'A_NO_ROAD' }, ctx.B, ctx.T, ctx.W);
    var rejectNoRouteOk = !recFail.ok && recFail.code === 'NO_RETURN_ROUTE' && recFail.message.indexOf('路線') !== -1 &&
      st3.war.armies[0].status === 'sieging';
    var noCheatSiege = !Game.War._armies.evalMilitary(wIso, st3, ctx.pid, { type: 'FORCE_RETURN_ARMY', armyId: 'A_NO_ROAD' }, ctx.B, ctx.T, ctx.W).ok;

    // 4. 議和強制回師（原本在敵境道路上有 edgePos）會清 edgePos 並順利歸建
    var st4 = Game.Serialize.deepClone(ctx.state);
    var foe = st4.nodeOwners['N009'];
    var gMap = Game.War._routes.getGraph(ctx.world, ctx.B);
    var farNb = (gMap.adj['N009'] || []).filter(function (x) { return x.to !== cap; })[0];
    st4.war.armies.push({
      id: 'A_PEACE', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 1400, initialTroops: 1400, morale: 70, supplyMonths: 2.5,
      status: 'marching', nodeId: 'N009',
      edgePos: farNb ? { edgeId: farNb.edge.id, fromNodeId: 'N009', toNodeId: farNb.to, terrain: farNb.edge.terrain, progress: 0.3, base: farNb.base } : null,
      route: farNb ? [farNb.to] : [], destinationNodeId: farNb ? farNb.to : 'N009', originNodeId: cap,
      departAbsMonth: st4.absMonth, monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 8
    });
    Game.War._armyRecall.setArmyReturning(ctx.world, st4, st4.war.armies[0], st4.month, ctx.B, ctx.T, ctx.W);
    var peaceCleanOk = st4.war.armies[0].edgePos === null && st4.war.armies[0].destinationNodeId === cap &&
      st4.war.armies[0].route.length > 0 && foe !== ctx.pid;

    return {
      pass: Boolean(returnedOk && noCheatMarch && capImmediateOk && rejectNoRouteOk && noCheatSiege && peaceCleanOk),
      detail: 'stuck=' + returnedOk + ' cap=' + capImmediateOk + ' noRoute=' + rejectNoRouteOk + ' peace=' + peaceCleanOk
    };
  }

  function runTest63FallbackButtonsAndSaveRepair() {
    var ctx = boot('AUDIT_STUCK_1');
    var cap = Game.War._util.capitalOf(ctx.state, ctx.pid);
    var m0 = ctx.state.court.countries[ctx.pid].ministers[0];
    var wIso = cloneDisconnectedWorld(ctx.world, 'N009');

    // 1. 真正孤立無路：連續受阻 RETURN_BLOCKED_FALLBACK_MONTHS 月後自動輾轉歸國
    var st = Game.Serialize.deepClone(ctx.state);
    st.countries[ctx.pid].troops = Math.max(st.countries[ctx.pid].troops, 5000);
    var initCountryTroops = st.countries[ctx.pid].troops;
    st.court.countries[ctx.pid].ministers[0].commandingArmyId = 'A_ISO_1';
    st.war.armies.push({
      id: 'A_ISO_1', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 2000, initialTroops: 2000, morale: 70, supplyMonths: 2.5,
      status: 'returning', nodeId: 'N009', edgePos: null, route: [],
      destinationNodeId: cap, originNodeId: cap, departAbsMonth: st.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 10
    });
    var opsBlocked = Game.War._view.buildStateOpsView(wIso, st, ctx.pid, ctx.B, ctx.T, ctx.W);
    var aViewBlocked = opsBlocked.armies[0];
    var blockedBtnOk = aViewBlocked && aViewBlocked.statusLabel === '歸途受阻' &&
      aViewBlocked.canReroute && aViewBlocked.canForceReturn;
    var truthBefore = st.truthEvents.length;
    var homeBefore = Game.War._util.homeTroops(st, ctx.pid);
    var m;
    for (m = 0; m < ctx.W.RETURN_BLOCKED_FALLBACK_MONTHS; m += 1) {
      st = Game.Turn.stepOneMonth(wIso, st, ctx.pid, ctx.B, ctx.T, { suppressRandomEvents: true }).nextState;
    }
    var homeAfter = Game.War._util.homeTroops(st, ctx.pid);
    var fallbackDone = !st.war.armies.some(function (a) { return a.id === 'A_ISO_1'; }) &&
      st.court.countries[ctx.pid].ministers[0].commandingArmyId === null &&
      homeAfter > homeBefore &&
      st.countries[ctx.pid].troops < initCountryTroops &&
      st.truthEvents.length === truthBefore;
    var hasFallbackNotice = (st.memorials.recentNotices || []).some(function (n) {
      return n.kind === 'ARMY_FALLBACK_RETURN' && n.detail.indexOf('守軍') !== -1;
    });

    // 2. 歸途受阻時手動 FORCE_RETURN_ARMY 可用；正常回師時不可用
    var stMan = Game.Serialize.deepClone(ctx.state);
    stMan.war.armies.push({
      id: 'A_MAN_1', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 1000, initialTroops: 1000, morale: 70, supplyMonths: 2.5,
      status: 'returning', nodeId: 'N009', edgePos: null, route: [],
      destinationNodeId: cap, originNodeId: cap, departAbsMonth: stMan.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 1, fieldShareGain: 10
    });
    var manualForceOk = Game.War._armies.evalMilitary(wIso, stMan, ctx.pid, { type: 'FORCE_RETURN_ARMY', armyId: 'A_MAN_1' }, ctx.B, ctx.T, ctx.W).ok;
    var nonBlockedReject = !Game.War._armies.evalMilitary(ctx.world, stMan, ctx.pid, { type: 'FORCE_RETURN_ARMY', armyId: 'A_MAN_1' }, ctx.B, ctx.T, ctx.W).ok;

    // 3. 舊存檔含卡死軍隊（缺 initialTroops、returning、route=[] 停 N009）：讀檔自動修復並可正常歸建
    var saveRepairOk = withMemDriver(function (store) {
      Game.Session.generateWorld('AUDIT_STUCK_1');
      var p = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(p);
      var env = JSON.parse(store[Game.Storage.DEFAULT_SAVE_KEY]);
      var ds = env.payload.dynamicState;
      var capId = Game.War._util.capitalOf(ds, p);
      var gen = ds.court.countries[p].ministers[0];
      gen.commandingArmyId = 'A_OLD_STUCK';
      ds.war.armies.push({
        id: 'A_OLD_STUCK', ownerCountryId: p, generalMinisterId: gen.id, generalName: gen.name,
        troops: 2000, morale: 70, supplyMonths: 2.5,
        status: 'returning', nodeId: 'N009', edgePos: null, route: [],
        destinationNodeId: capId, originNodeId: capId, departAbsMonth: ds.absMonth,
        monthsOutOfSupply: 0, fieldShareGain: 10
      });
      Game.Storage.saveState(env.payload);
      var loaded = Game.Session.loadExistingSave();
      if (!loaded.ok) { return false; }
      var opsAfterLoad = Game.Session.getStateOpsView();
      var repaired = opsAfterLoad && opsAfterLoad.armies && opsAfterLoad.armies[0];
      if (!repaired || repaired.remainingMonths <= 0 || repaired.initialTroops !== 2000 || !repaired.canReroute) { return false; }
      var step;
      for (step = 0; step < 6; step += 1) { Game.Session.advanceOneMonth(); }
      var after6 = Game.Session.getStateOpsView();
      return Boolean(after6 && after6.armies.every(function (x) { return x.id !== 'A_OLD_STUCK'; }));
    });

    return {
      pass: Boolean(blockedBtnOk && fallbackDone && hasFallbackNotice && manualForceOk && nonBlockedReject && saveRepairOk),
      detail: 'fallback=' + fallbackDone + ' notice=' + hasFallbackNotice + ' manual=' + manualForceOk + '/' + nonBlockedReject + ' saveRepair=' + saveRepairOk
    };
  }

  function runTest64FieldArmyInfoAndMapBadge() {
    var ctx = boot('AUDIT_STUCK_1');
    var cap = Game.War._util.capitalOf(ctx.state, ctx.pid);
    var m0 = ctx.state.court.countries[ctx.pid].ministers[0];

    // 找一條 1 跳但基礎月數 > 1（N009 -> N001 為河川 baseMonths=2.05）的軍隊，驗證真月數 !== route.length
    var st = Game.Serialize.deepClone(ctx.state);
    st.month = 5; // 雨季（5 月）：RAINY_MARCH_MULT = 1.25，實際月數會大於 route.length(1)
    st.war.armies.push({
      id: 'A_INFO_1', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 1600, initialTroops: 2000, morale: 70, supplyMonths: 0.5,
      status: 'returning', nodeId: 'N009', edgePos: null, route: [cap],
      destinationNodeId: cap, originNodeId: cap, departAbsMonth: st.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 10
    });
    var ops = Game.War._view.buildStateOpsView(ctx.world, st, ctx.pid, ctx.B, ctx.T, ctx.W);
    var dash = Game.War._view.buildDashboardView(ctx.world, st, ctx.pid, ctx.W, Game.Court.DEFAULT_CONST);
    var av = ops.armies[0];
    var dashArmy = dash.ongoingCommands.filter(function (c) { return c.kind === '軍隊'; })[0];

    // 用實際步進逐月跑，驗證估算真剩餘月數 === 實際抵達月數
    var simSt = Game.Serialize.deepClone(st);
    var actualMonths = 0;
    while (actualMonths < 12 && simSt.war.armies.some(function (a) { return a.id === 'A_INFO_1'; })) {
      simSt = Game.Turn.stepOneMonth(ctx.world, simSt, ctx.pid, ctx.B, ctx.T, { suppressRandomEvents: true }).nextState;
      actualMonths += 1;
    }
    var monthsExact = av.remainingMonths === actualMonths && av.remainingMonths > 1 && dashArmy.remainingMonths === av.remainingMonths;
    var chineseOk = av.statusLabel === '回師中' && dashArmy.label.indexOf('returning') === -1 &&
      dashArmy.label.indexOf('回師中') !== -1 && av.initialTroops === 2000 && av.ledgerTroops === 1600 &&
      av.supplyText.indexOf('糧草吃緊') !== -1 && Boolean(av.destinationName);

    // 驗證 24 月以上上限文案
    var longRoute = [];
    var idx;
    for (idx = 0; idx < 30; idx += 1) { longRoute.push(idx % 2 === 0 ? cap : 'N009'); }
    var capEst = Game.War._armyRecall.estimateArmyRemainingMonths(ctx.world, st, { nodeId: 'N009', edgePos: null, route: longRoute }, ctx.B, ctx.T, ctx.W);
    var capTextOk = capEst.capped === true && capEst.text === '24月以上';

    // 驗證地圖己方軍隊小標籤（正常行軍＋歸途受阻）與零真相鍵
    var pMap = Game.Court._mapView.buildPerceivedMapView(ctx.world, st, ctx.pid);
    var svg1 = Game.UI.MapSvgLayers.buildArmiesMarkup(pMap.knownArmies);
    var svg2 = Game.UI.MapSvgLayers.buildArmiesMarkup(pMap.knownArmies);
    var noTruthLeak = !Game.Balance._public.scanObjectForTruthLeaks(pMap, []) &&
      !Game.Turn._validate.scanCourtKeys(pMap, ctx.W.WAR_TRUTH_ONLY_KEYS);
    var badgeOk = pMap.knownArmies.length === 1 && pMap.knownArmies[0].mapBadgeText.indexOf('1,600') !== -1 &&
      pMap.knownArmies[0].mapBadgeText.indexOf('餘' + av.remainingMonths + '月') !== -1 &&
      svg1 === svg2 && svg1.indexOf('1,600') !== -1;

    var wIso = cloneDisconnectedWorld(ctx.world, 'N009');
    st.war.armies[0].route = [];
    var pMapBlk = Game.Court._mapView.buildPerceivedMapView(wIso, st, ctx.pid);
    var blockedBadgeOk = pMapBlk.knownArmies[0] && pMapBlk.knownArmies[0].mapBadgeText.indexOf('歸途受阻') !== -1;

    return {
      pass: Boolean(monthsExact && chineseOk && capTextOk && noTruthLeak && badgeOk && blockedBadgeOk),
      detail: 'rem=' + av.remainingMonths + '/act=' + actualMonths + ' cap=' + capEst.text + ' badge=' + pMap.knownArmies[0].mapBadgeText
    };
  }

  function runTest65SiegeStatusAndHalfLossStop() {
    var ctx = boot('AUDIT_STUCK_1');
    var cap = Game.War._util.capitalOf(ctx.state, ctx.pid);
    var m0 = ctx.state.court.countries[ctx.pid].ministers[0];
    var foe = ctx.state.nodeOwners['N009'];

    var st = Game.Serialize.deepClone(ctx.state);
    var dipCtx = {
      world: ctx.world, state: st, playerCountryId: ctx.pid,
      settledYear: st.year, settledMonth: st.month, settledAbsMonth: st.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(ctx.world, ctx.pid, ctx.B),
      seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(ctx.world.meta.actualSeed),
      B: ctx.B, T: ctx.T, events: []
    };
    Game.Diplomacy.createWarRecord(dipCtx, ctx.pid, foe, '測試攻城', false, ctx.W);
    st.countries[ctx.pid].troops = Math.max(st.countries[ctx.pid].troops, 5000);
    st.war.armies.push({
      id: 'A_SIEGE_1', ownerCountryId: ctx.pid, generalMinisterId: m0.id, generalName: m0.name,
      troops: 1050, initialTroops: 2000, morale: 70, supplyMonths: 2.5,
      status: 'sieging', nodeId: 'N009', edgePos: null, route: [],
      destinationNodeId: 'N009', originNodeId: cap, departAbsMonth: st.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, siegeHalfLossAlertedNode: null, fieldShareGain: 10
    });
    st.war.sieges['N009'] = { nodeId: 'N009', attackerCountryId: ctx.pid, startAbsMonth: st.absMonth - 2, progress: 40 };

    // 1. 驗證攻城白話戰況只讀己方資訊：竄改敵國真實兵力與敵將能力，輸出完全相同
    var v1 = Game.War._armyRecall.describeArmyView(ctx.world, st, st.war.armies[0], ctx.pid, ctx.B, ctx.T, ctx.W);
    var stMut = Game.Serialize.deepClone(st);
    stMut.countries[foe].troops = 99999;
    stMut.war.nodeDefenses['N009'] = ctx.W.NODE_DEFENSE_MAX;
    if (stMut.court.countries[foe]) {
      stMut.court.countries[foe].ministers.forEach(function (em) { em.ability = 99; });
    }
    var v2 = Game.War._armyRecall.describeArmyView(ctx.world, stMut, stMut.war.armies[0], ctx.pid, ctx.B, ctx.T, ctx.W);
    var siegeInfoOk = v1.siegeMonths === 2 && v1.siegeStatusText === v2.siegeStatusText &&
      v1.siegeStatusText.indexOf('已圍 2 月') !== -1;

    // 2. 推 1 月使攻城兵力跌破出發 2000 的一半（<=1000），驗證快轉停下＋白話軍報，且次月不重複觸發
    st.countries[foe].troops = 8000; // 確保本城不會當月被攻克
    var r1 = Game.Turn.stepOneMonth(ctx.world, st, ctx.pid, ctx.B, ctx.T, { isFastForward: true, consecutiveMonths: 1 });
    var stopCode = ctx.T.STOP_REASON_CODES.PLAYER_SIEGE_HEAVY_LOSS;
    var stoppedFirst = r1.ok && r1.stopReasons.some(function (sr) { return sr.code === stopCode; });
    var hasNotice = (r1.nextState.memorials.recentNotices || []).some(function (n) { return n.kind === 'SIEGE_HEAVY_LOSS'; });
    var hl = Game.Exp4ap._events.collectPlayerHighlightsView(ctx.world, r1.nextState, ctx.pid, Game.Exp4ap.DEFAULT_CONST);
    var hlAll = (hl.top3 || []).concat(hl.collapsed || []);
    var inHighlights = hlAll.some(function (it) { return it.badge === '軍報' && it.actionTab === 'military'; });

    var r2 = Game.Turn.stepOneMonth(ctx.world, r1.nextState, ctx.pid, ctx.B, ctx.T, { isFastForward: true, consecutiveMonths: 1 });
    var noRepeatStop = r2.ok && !r2.stopReasons.some(function (sr) { return sr.code === stopCode; });

    return {
      pass: Boolean(siegeInfoOk && stoppedFirst && hasNotice && inHighlights && noRepeatStop),
      detail: 'info=' + siegeInfoOk + ' stop=' + stoppedFirst + ' notice=' + hasNotice + ' hl=' + inHighlights + ' noDup=' + noRepeatStop
    };
  }

  globalScope.GameTestPhase4b15RoundA = {
    runTest62RecallStuckRegression: runTest62RecallStuckRegression,
    runTest63FallbackButtonsAndSaveRepair: runTest63FallbackButtonsAndSaveRepair,
    runTest64FieldArmyInfoAndMapBadge: runTest64FieldArmyInfoAndMapBadge,
    runTest65SiegeStatusAndHalfLossStop: runTest65SiegeStatusAndHalfLossStop
  };
})(window);
