/**
 * tests/test_phase4b15_round_b.js
 * 4B-1.5 B 回合自動化測試 66～69：
 * - 66：D-052 B-3 國情總覽掛回、感知值標 *、近月折線趨勢與零真相外洩
 * - 67：D-053 B-4 異動警告與朝堂標籤一致（≤2 人）、公開白話長短處與真相隔離
 * - 68：D-054 B-5(a) 約盟共伐按鈕、純感知成功機會預覽（改 effective／隱藏真相不變）、冷卻與認知邊同步
 * - 69：D-055 B-5(b) 敵軍來犯斥候急報（延遲、模糊、純感知地圖繪製、零 truthEvents、舊存檔相容）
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

  function makeMiniDomNode(tag) {
    return {
      tagName: String(tag || 'DIV').toUpperCase(),
      className: '',
      textContent: '',
      innerHTML: '',
      style: {},
      children: [],
      appendChild: function (c) { this.children.push(c); return c; },
      setAttribute: function () {},
      addEventListener: function () {}
    };
  }

  function collectText(node) {
    if (!node) { return ''; }
    var parts = [node.textContent || '', node.innerHTML || ''];
    (node.children || []).forEach(function (c) { parts.push(collectText(c)); });
    return parts.join(' ');
  }

  function runTest66DashboardMount() {
    return withMemDriver(function () {
      Game.Session.generateWorld('ROUND_B_DASH_66');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      var i;
      for (i = 0; i < 3; i += 1) { Game.Session.advanceOneMonth(); }
      var dash = Game.Session.getDashboardView();
      var dataOk = Boolean(dash && dash.prestigeGrade && typeof dash.arrivedSignCount === 'number' &&
        dash.orderReport && dash.moraleReport && Array.isArray(dash.history) && dash.history.length >= 3);
      var zeroLeak = !hasAnyTruthLeak(dash);

      var renderedText = '';
      var origDoc = globalScope.document;
      var hadDoc = typeof origDoc !== 'undefined';
      if (!hadDoc) {
        globalScope.document = { createElement: makeMiniDomNode };
      }
      try {
        var host = globalScope.document.createElement('div');
        Game.UI.CityPanel.renderDashboardPanel(host, dash);
        renderedText = collectText(host);
      } finally {
        if (!hadDoc) { delete globalScope.document; }
      }
      var markStarOk = renderedText.indexOf(String(dash.orderReport.reportedValue) + '*') !== -1 &&
        renderedText.indexOf(String(dash.moraleReport.reportedValue) + '*') !== -1 &&
        renderedText.indexOf('奏報') !== -1 &&
        renderedText.indexOf('外交威望') !== -1 &&
        renderedText.indexOf('<polyline') !== -1 &&
        (renderedText.indexOf('↑') !== -1 || renderedText.indexOf('↓') !== -1 || renderedText.indexOf('持平') !== -1);

      return {
        pass: Boolean(dataOk && zeroLeak && markStarOk),
        detail: 'data=' + dataOk + ' zeroLeak=' + zeroLeak + ' starAndSpark=' + markStarOk
      };
    });
  }

  function runTest67GeneralSuspicion() {
    var ctx = boot('ROUND_B_GEN_67');
    var st = Game.Serialize.deepClone(ctx.state);
    var cc = st.court.countries[ctx.pid];
    var actives = cc.ministers.filter(function (m) { return m.status === 'active'; });
    if (actives.length < 4) { return { pass: false, detail: '在職大臣不足 4 人' }; }

    // 構造中後期情境：所有大臣皆有 1 項輕微徵兆（arrivedSignCount > 0），僅前 3 人達高分（其中最多只標 2 人）
    st.court.signs = [];
    var i;
    for (i = 0; i < actives.length; i += 1) {
      st.court.signs.push({
        signId: 'SG_MILD_' + i, code: 'S_TROOPS', countryId: ctx.pid,
        ministerId: actives[i].id, ministerName: actives[i].name,
        year: st.year, month: st.month, arriveYear: st.year, arriveMonth: st.month,
        arriveAbsMonth: st.absMonth, source: '朝堂風聞', summary: actives[i].name + '麾下兵馬漸增'
      });
    }
    var highSpecs = [
      { idx: 0, codes: ['S_RITUAL', 'S_PRIVATE'] },
      { idx: 1, codes: ['S_RITUAL', 'S_ENVOY'] },
      { idx: 2, codes: ['S_PRIVATE', 'S_ABSENT'] }
    ];
    highSpecs.forEach(function (hs) {
      var mm = actives[hs.idx];
      hs.codes.forEach(function (code, ci) {
        st.court.signs.push({
          signId: 'SG_HI_' + hs.idx + '_' + ci, code: code, countryId: ctx.pid,
          ministerId: mm.id, ministerName: mm.name,
          year: st.year, month: st.month, arriveYear: st.year, arriveMonth: st.month,
          arriveAbsMonth: st.absMonth, source: '密報', summary: mm.name + '異動'
        });
      });
    });

    var courtCards = Game.Exp4ap._cards.buildCourtCardsView(ctx.world, st, ctx.pid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST);
    var allCards = (courtCards.top6 || []).concat(courtCards.others || []);
    var courtFlagIds = allCards.filter(function (c) { return c.hasSuspicionTag; }).map(function (c) { return c.id; }).sort();
    var sharedFlagMap = Game.Exp4ap._cards.computeSuspicionFlagMap(ctx.world, st, ctx.pid);
    var sharedFlagIds = Object.keys(sharedFlagMap).sort();

    var niKeys = Object.keys((st.perception && st.perception.nodeIntel) || {}).sort();
    var targetId = niKeys.filter(function (nid) { return st.nodeOwners[nid] !== ctx.pid; })[0];
    if (!targetId) { return { pass: false, detail: '找不到情報目標城' }; }

    var rec1 = Game.Exp4app._assault.recommendGenerals(ctx.world, st, ctx.pid, { targetNodeId: targetId, dispatchCount: 1500 });
    var parityOk = courtFlagIds.length === 2 &&
      courtFlagIds.join(',') === sharedFlagIds.join(',') &&
      rec1.every(function (g) {
        var inCourt = Boolean(sharedFlagMap[g.ministerId]);
        var hasWarn = g.warnings.some(function (w) { return w.indexOf('異動') !== -1; });
        return g.hasSuspicionWarning === inCourt && hasWarn === inCourt;
      });

    var reasonsOk = rec1.length > 0 && rec1.every(function (g) {
      return Array.isArray(g.pros) && g.pros.length >= 1 && Array.isArray(g.cons) && g.cons.length >= 1 && Boolean(g.reasonSummary);
    });

    // 篡改所有隱藏真相欄位，輸出須逐字完全相同
    var stMut = Game.Serialize.deepClone(st);
    stMut.court.countries[ctx.pid].ministers.forEach(function (m) {
      m.ability = m.ability > 50 ? 12 : 97;
      m.loyalty = 3;
      m.integrity = 4;
      m.ambition = 99;
      m.rebelPressure = 95;
    });
    var rec2 = Game.Exp4app._assault.recommendGenerals(ctx.world, stMut, ctx.pid, { targetNodeId: targetId, dispatchCount: 1500 });
    var isoOk = Game.Serialize.canonicalStringify(rec1) === Game.Serialize.canonicalStringify(rec2) && !hasAnyTruthLeak(rec1);

    return {
      pass: Boolean(parityOk && reasonsOk && isoOk),
      detail: 'courtFlags=' + courtFlagIds.length + ' parity=' + parityOk + ' reasons=' + reasonsOk + ' iso=' + isoOk
    };
  }

  function runTest68CallAllyPreviewAndExecution() {
    var ctx = boot('ROUND_B_ALLY_68');
    var allMaj = Object.keys(ctx.world.truth.countries).sort().filter(function (x) { return x !== ctx.pid; });
    var allyId = allMaj[0];
    var enemyId = allMaj[1];
    if (!allyId || !enemyId) { return { pass: false, detail: '主要國不足' }; }

    var st = Game.Serialize.deepClone(ctx.state);
    st.alliances = st.alliances.filter(function (a) {
      return !((a.countryA === ctx.pid && a.countryB === allyId) || (a.countryA === allyId && a.countryB === ctx.pid));
    });
    st.alliances.push({
      id: 'AL_TEST_68', countryA: ctx.pid, countryB: allyId, effective: true,
      startAbsMonth: st.absMonth, expireYear: st.year + 3, expireMonth: st.month,
      expireAbsMonth: st.absMonth + 36, active: true
    });
    var dipCtx = {
      world: ctx.world, state: st, playerCountryId: ctx.pid,
      settledYear: st.year, settledMonth: st.month, settledAbsMonth: st.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(ctx.world, ctx.pid, ctx.B),
      seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(ctx.world.meta.actualSeed),
      B: ctx.B, T: ctx.T, events: []
    };
    Game.Diplomacy.createWarRecord(dipCtx, ctx.pid, enemyId, '測試開戰', false, ctx.W);
    st.war.truces = [];

    var cards1 = Game.Exp4app._dipCards.buildDiplomacyCardsView(ctx.world, st, ctx.pid, ctx.B, ctx.T, ctx.W, Game.Exp4app.DEFAULT_CONST);
    var allCards1 = cards1.primary.concat(cards1.collapsed);
    var allyCard1 = allCards1.filter(function (c) { return c.countryId === allyId; })[0];
    var opt1 = allyCard1 && allyCard1.callAllyOptions && allyCard1.callAllyOptions.filter(function (o) { return o.enemyCountryId === enemyId; })[0];

    // 篡改盟約真假 effective 與盟友隱藏真相，預覽必須逐字完全相同且零真相鍵
    var stMut = Game.Serialize.deepClone(st);
    stMut.alliances.forEach(function (a) { if (a.id === 'AL_TEST_68') { a.effective = false; } });
    stMut.countries[allyId].troops = 99999;
    stMut.countries[allyId].credit = 5;
    stMut.countries[allyId].inFamine = true;
    if (stMut.war.personalities) { stMut.war.personalities[allyId] = '剛愎自用'; }

    var cards2 = Game.Exp4app._dipCards.buildDiplomacyCardsView(ctx.world, stMut, ctx.pid, ctx.B, ctx.T, ctx.W, Game.Exp4app.DEFAULT_CONST);
    var allyCard2 = cards2.primary.concat(cards2.collapsed).filter(function (c) { return c.countryId === allyId; })[0];
    var opt2 = allyCard2 && allyCard2.callAllyOptions && allyCard2.callAllyOptions.filter(function (o) { return o.enemyCountryId === enemyId; })[0];

    var previewIsoOk = Boolean(opt1 && opt2 && opt1.preview.ok &&
      opt1.preview.callAllyEstimate && opt1.preview.callAllyEstimate.chanceLabel &&
      Game.Serialize.canonicalStringify(opt1) === Game.Serialize.canonicalStringify(opt2) &&
      !hasAnyTruthLeak(opt1) &&
      JSON.stringify(opt1).indexOf('honorProb') === -1);

    // 透過 Session 執行 CALL_ALLY，驗證走既有邏輯、同步認知邊、同月再點進冷卻
    var execOk = withMemDriver(function (store) {
      Game.Session.generateWorld('ROUND_B_ALLY_68');
      var p = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(p);
      var env = JSON.parse(store[Game.Storage.DEFAULT_SAVE_KEY]);
      var ds = env.payload.dynamicState;
      ds.alliances = st.alliances;
      ds.war.wars = st.war.wars;
      ds.war.truces = [];
      Game.Storage.saveState(env.payload);
      if (!Game.Session.loadExistingSave().ok) { return false; }

      var cmd = { type: 'CALL_ALLY', targetCountryId: allyId, enemyCountryId: enemyId };
      var r1 = Game.Session.executeStateCommand(cmd);
      if (!r1.ok) { return false; }
      var r2 = Game.Session.executeStateCommand(cmd);
      var blockedSecond = !r2.ok && (r2.code === 'CALL_ALLY_COOLDOWN' || r2.code === 'ALREADY_IN_WAR');
      var cardsAfter = Game.Session.getDiplomacyCardsView();
      var zeroLeakAfter = !hasAnyTruthLeak(cardsAfter);
      return Boolean(blockedSecond && zeroLeakAfter);
    });

    return {
      pass: Boolean(previewIsoOk && execOk),
      detail: 'previewIso=' + previewIsoOk + ' execAndCooldown=' + execOk
    };
  }

  function runTest69ScoutWarningPerceptionAndMap() {
    var ctx = boot('AUDIT_STUCK_1');
    var cap = Game.War._util.capitalOf(ctx.state, ctx.pid);
    var g = Game.War._routes.getGraph(ctx.world, ctx.B);
    // 找距我城 2 跳的起始節點（1 跳中繼 -> 目標我城），驗證延遲 1 月抵達
    var hop1 = (g.adj[cap] || []).filter(function (x) { return ctx.state.nodeOwners[x.to] !== ctx.pid; })[0];
    if (!hop1) { return { pass: false, detail: '找不到鄰接敵城' }; }
    var hop2 = (g.adj[hop1.to] || []).filter(function (x) {
      return x.to !== cap && ctx.state.nodeOwners[x.to] !== ctx.pid;
    })[0];
    if (!hop2) { return { pass: false, detail: '找不到 2 跳節點' }; }

    var foe = ctx.state.nodeOwners[hop1.to];
    if (Game.War._util.isMinor(ctx.world, foe)) {
      foe = Object.keys(ctx.world.truth.countries).sort().filter(function (c) { return c !== ctx.pid; })[0];
    }

    var st = Game.Serialize.deepClone(ctx.state);
    var dipCtx = {
      world: ctx.world, state: st, playerCountryId: ctx.pid,
      settledYear: st.year, settledMonth: st.month, settledAbsMonth: st.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(ctx.world, ctx.pid, ctx.B),
      seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(ctx.world.meta.actualSeed),
      B: ctx.B, T: ctx.T, events: []
    };
    Game.Diplomacy.createWarRecord(dipCtx, foe, ctx.pid, '測試敵軍來犯', false, ctx.W);
    st.countries[foe].troops = Math.max(st.countries[foe].troops, 5000);
    st.war.armies.push({
      id: 'A_FOE_SCOUT_1', ownerCountryId: foe, generalMinisterId: 'M_FOE', generalName: '敵將',
      troops: 2347, initialTroops: 2347, morale: 70, supplyMonths: 2.5,
      status: 'marching', nodeId: hop2.to,
      edgePos: { edgeId: hop2.edge.id, fromNodeId: hop2.to, toNodeId: hop1.to, terrain: hop2.edge.terrain, progress: 0.05, base: 4.0 },
      route: [hop1.to, cap], destinationNodeId: cap, originNodeId: hop2.to, departAbsMonth: st.absMonth,
      monthsOutOfSupply: 0, returnBlockedMonths: 0, fieldShareGain: 10
    });

    // 1. 回報前：無急報、地圖不畫
    var mapBefore = Game.Court._mapView.buildPerceivedMapView(ctx.world, st, ctx.pid);
    var beforeEmptyOk = (st.perception.enemyScoutReports || []).length === 0 && (mapBefore.scoutedEnemyArmies || []).length === 0;

    // 2. 推第 1 月：2 跳處偵測到但延遲 1 月，應留在 pendingScoutReports，perception 尚未出現
    var truthBefore1 = st.truthEvents.length;
    var step1 = Game.Turn.stepOneMonth(ctx.world, st, ctx.pid, ctx.B, ctx.T, { suppressRandomEvents: true });
    var delayOk = step1.ok && step1.nextState.truthEvents.length === truthBefore1 &&
      step1.nextState.war.pendingScoutReports.length >= 1 &&
      step1.nextState.perception.enemyScoutReports.length === 0;

    // 3. 推第 2 月：急報抵達 perception.enemyScoutReports，不增加 truthEvents
    var truthBefore2 = step1.nextState.truthEvents.length;
    var step2 = Game.Turn.stepOneMonth(ctx.world, step1.nextState, ctx.pid, ctx.B, ctx.T, { suppressRandomEvents: true });
    var st2 = step2.nextState;
    var reps = st2.perception.enemyScoutReports || [];
    var rep = reps[0];
    var arrivedOk = step2.ok && st2.truthEvents.length === truthBefore2 && reps.length >= 1 &&
      rep.estHeadcount % 500 === 0 && rep.estHeadcount !== 2347 &&
      rep.summary.indexOf('斥候急報') !== -1 && rep.summary.indexOf('月內抵達') !== -1 &&
      !hasAnyTruthLeak(reps);

    // 4. 驗證本月要事匯入＋標題 ≤ 24 字
    var hl = Game.Exp4ap._events.collectPlayerHighlightsView(ctx.world, st2, ctx.pid, Game.Exp4ap.DEFAULT_CONST);
    var hlAll = (hl.top3 || []).concat(hl.collapsed || []);
    var hlItem = hlAll.filter(function (x) { return x.badge === '斥候'; })[0];
    var hlOk = Boolean(hlItem && hlItem.headline.length <= 24 && hlItem.actionTab === 'military');

    // 5. 驗證地圖純感知繪製：篡改真實軍隊兵數與位置，但維持 perception.enemyScoutReports 不變，地圖與 SVG 須逐字一致
    var pMap1 = Game.Court._mapView.buildPerceivedMapView(ctx.world, st2, ctx.pid);
    var svg1 = Game.UI.MapSvgLayers.buildArmiesMarkup([], pMap1.scoutedEnemyArmies);
    var stTamper = Game.Serialize.deepClone(st2);
    stTamper.war.armies.forEach(function (a) { a.troops = 99999; a.nodeId = cap; });
    var pMap2 = Game.Court._mapView.buildPerceivedMapView(ctx.world, stTamper, ctx.pid);
    var svg2 = Game.UI.MapSvgLayers.buildArmiesMarkup([], pMap2.scoutedEnemyArmies);
    var mapIsoOk = pMap1.scoutedEnemyArmies.length >= 1 &&
      Game.Serialize.canonicalStringify(pMap1.scoutedEnemyArmies) === Game.Serialize.canonicalStringify(pMap2.scoutedEnemyArmies) &&
      svg1 === svg2 && svg1.indexOf('data-scout-warning="1"') !== -1 &&
      !hasAnyTruthLeak(pMap1.scoutedEnemyArmies);

    // 6. 首次急報抵達時觸發快轉停下一次（同軍隊不重複停）
    var stStop = Game.Serialize.deepClone(st);
    stStop.war.armies[0].nodeId = hop1.to;
    stStop.war.armies[0].edgePos = { edgeId: hop1.edge.id, fromNodeId: hop1.to, toNodeId: cap, terrain: hop1.edge.terrain, progress: 0.05, base: 5.0 };
    stStop.war.armies[0].route = [cap];
    var s1 = Game.Turn.stepOneMonth(ctx.world, stStop, ctx.pid, ctx.B, ctx.T, { isFastForward: true, consecutiveMonths: 1 });
    var stopCode = ctx.T.STOP_REASON_CODES.SCOUT_INCOMING_WARNING;
    var firstStopOk = s1.ok && s1.stopReasons.some(function (sr) { return sr.code === stopCode; });
    var s2 = Game.Turn.stepOneMonth(ctx.world, s1.nextState, ctx.pid, ctx.B, ctx.T, { isFastForward: true, consecutiveMonths: 1 });
    var noRepeatStopOk = s2.ok && !s2.stopReasons.some(function (sr) { return sr.code === stopCode; });

    // 7. 舊存檔缺 enemyScoutReports / pendingScoutReports 讀檔自動補齊
    var stLegacy = Game.Serialize.deepClone(st);
    delete stLegacy.perception.enemyScoutReports;
    delete stLegacy.war.pendingScoutReports;
    delete stLegacy.war.scoutAlertedArmyIds;
    Game.Exp4ap._session.ensure4apState(ctx.world, stLegacy, ctx.pid);
    var legacyOk = Array.isArray(stLegacy.perception.enemyScoutReports) && Array.isArray(stLegacy.war.pendingScoutReports);

    return {
      pass: Boolean(beforeEmptyOk && delayOk && arrivedOk && hlOk && mapIsoOk && firstStopOk && noRepeatStopOk && legacyOk),
      detail: 'before=' + beforeEmptyOk + ' delay=' + delayOk + ' arrived=' + arrivedOk +
        ' hl=' + hlOk + ' mapIso=' + mapIsoOk + ' stop=' + firstStopOk + '/' + noRepeatStopOk + ' legacy=' + legacyOk
    };
  }

  globalScope.GameTestPhase4b15RoundB = {
    runTest66DashboardMount: runTest66DashboardMount,
    runTest67GeneralSuspicion: runTest67GeneralSuspicion,
    runTest68CallAllyPreviewAndExecution: runTest68CallAllyPreviewAndExecution,
    runTest69ScoutWarningPerceptionAndMap: runTest69ScoutWarningPerceptionAndMap
  };
})(window);
