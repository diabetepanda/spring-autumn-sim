/**
 * logic/state_view_4a.js
 * 4A 與 D-034 玩家認知公開視圖建構器（零真相鍵外洩、零 DOM）：
 * - buildDashboardView：國情總覽常駐面板（帳面數照實；民心／士氣採奏報失真＋可信度）與每月變化摘要
 * - buildCityListView / buildNodeInspectView：我國城池清單（重要度、月貢獻、守軍、戰略意義、失城後果）與地圖點城詳情
 * - buildStateOpsView：內政／軍事／外交三大分頁之可行選項、代價預估與群臣方針建議
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function Ec() { return Game.War._economy; }

  function fortGrade(defVal) {
    if (defVal >= 1.55) { return '銅牆鐵壁'; }
    if (defVal >= 1.30) { return '險要堅固'; }
    if (defVal >= 1.05) { return '城垣尚完'; }
    return '守備薄弱';
  }

  function creditGrade(val) {
    if (val >= 80) { return '信義素著'; }
    if (val >= 60) { return '尚守盟信'; }
    if (val >= 40) { return '頗受疑忌'; }
    return '失信於天下';
  }

  function buildCityListView(world, state, playerCountryId, W) {
    var u = U();
    var ec = Ec();
    var ownIds = u.ownedNodes(state, playerCountryId);
    var g = Game.War._routes.getGraph(world, Game.Balance.DEFAULT_CONST);
    var cities = ownIds.map(function (nid) {
      var nd = g.nodeById[nid];
      var ne = state.war && state.war.nodeEconomy ? state.war.nodeEconomy[nid] : { pop: 0, foodYield: 0 };
      var type = state.nodeTypes[nid] || (nd ? nd.type : '邑');
      var tax = ec.nodeMonthlyTax(state, nid, playerCountryId, W);
      var gar = Math.round(u.garrisonAt(world, state, nid, W));
      var nbrs = (g.adj[nid] || []).map(function (x) { return x.to; });
      var foreignNbrs = [];
      nbrs.forEach(function (nb) {
        var ow = state.nodeOwners[nb];
        if (ow && ow !== playerCountryId) {
          var nm = u.nameOf(world, state, ow);
          if (foreignNbrs.indexOf(nm) === -1) { foreignNbrs.push(nm); }
        }
      });
      var score = (type === '都' ? 1000 : (type === '關' ? 500 : 200)) + tax * 5 + Math.round((ne.foodYield || 0) / 50) + foreignNbrs.length * 40;
      var strat = [];
      if (type === '都') { strat.push('國政中樞'); }
      if (type === '關') { strat.push('要隘關口'); }
      if (foreignNbrs.length > 0) { strat.push('接壤：' + foreignNbrs.slice(0, 3).join('、')); }
      else { strat.push('腹地重鎮（連通 ' + nbrs.length + ' 路）'); }
      var lossParts = ['月稅少 ' + tax, '年糧少 ' + (ne.foodYield || 0), '民心受挫'];
      if (type === '都') { lossParts.push('迫使遷都、士氣重挫'); }
      else if (type === '關') { lossParts.push('喪失險要屏障'); }
      if (ownIds.length === 1) { lossParts.push('失去此城即社稷傾覆'); }
      var fortProj = (state.war.fortify || []).filter(function (f) { return f.nodeId === nid; })[0] || null;
      return {
        nodeId: nid, name: nd ? nd.name : nid,
        typeCode: type, typeLabel: type === '都' ? '國都' : (type === '關' ? '關隘' : '城邑'),
        importanceScore: score, importanceRank: 1,
        monthlyTax: tax, annualFoodYield: ne.foodYield || 0, monthlyFoodEquiv: Math.round((ne.foodYield || 0) / 12),
        households: ne.pop || 0,
        manpowerCap: Math.floor((ne.pop || 0) * W.MAX_TROOPS_PER_POP),
        garrisonCount: gar,
        fortGrade: fortGrade(state.war.nodeDefenses[nid] || 1),
        fortifyRemainingMonths: fortProj ? Math.max(1, fortProj.completeAbsMonth - state.absMonth) : 0,
        strategicText: strat.join('；'),
        lossImpactText: '若失守：' + lossParts.join('、') + '。'
      };
    });
    cities.sort(function (a, b) { return b.importanceScore !== a.importanceScore ? (b.importanceScore - a.importanceScore) : u.compareIds(a.nodeId, b.nodeId); });
    cities.forEach(function (c, idx) { c.importanceRank = idx + 1; });
    return cities;
  }

  /** 地圖點城詳情：本國回傳同份城池卡；他國嚴格依認知地圖與情報顯示，無情報顯示「不詳」 */
  function buildNodeInspectView(world, state, playerCountryId, nodeId, W) {
    if (!world || !state || !nodeId) { return null; }
    if (state.nodeOwners[nodeId] === playerCountryId) {
      var mine = buildCityListView(world, state, playerCountryId, W).filter(function (c) { return c.nodeId === nodeId; })[0];
      if (mine) { mine.isOwn = true; mine.ownerName = U().nameOf(world, state, playerCountryId); return mine; }
    }
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCountryId);
    var nd = (pMap.nodes || []).filter(function (n) { return n.id === nodeId; })[0];
    if (!nd) { return null; }
    var snap = state.perception && state.perception.countrySnapshots ? state.perception.countrySnapshots[nd.owner] : null;
    var hasIntel = snap && snap.foodStatusCode && snap.foodStatusCode !== 'UNKNOWN';
    return {
      isOwn: false, nodeId: nd.id, name: nd.name,
      ownerId: nd.owner, ownerName: nd.ownerName, isMajor: Boolean(nd.isMajor),
      typeLabel: nd.type === '都' ? '國都' : (nd.type === '關' ? '關隘' : '城邑'),
      monthlyTax: '不詳', annualFoodYield: '不詳', garrisonCount: '不詳', fortGrade: '不詳',
      intelStatus: hasIntel ? (snap.foodStatusText + '（截至第 ' + snap.asOf.year + ' 年 ' + snap.asOf.month + ' 月）') : '遠邦虛實不詳（尚無傳報抵達）。'
    };
  }

  function buildMonthlySummaryView(state) {
    var led = state.war ? state.war.lastMonthLedger : null;
    if (!led) { return null; }
    var labels = {
      treasury: '府庫', foodStock: '存糧', troops: '兵冊', population: '戶口',
      publicOrder: '民心（奏報趨勢）', morale: '士氣（奏報趨勢）', credit: '外交威望'
    };
    var bookStats = { treasury: true, foodStock: true, troops: true, population: true };
    var entries = led.items.map(function (it) {
      if (bookStats[it.stat]) {
        return { stat: it.stat, label: labels[it.stat], deltaText: (it.delta > 0 ? '+' : '') + it.delta, cause: it.cause, isBook: true };
      }
      return { stat: it.stat, label: labels[it.stat] || it.stat, deltaText: it.delta > 0 ? '回升' : '下降', cause: it.cause, isBook: false };
    });
    return { year: led.year, month: led.month, entries: entries };
  }

  function buildDashboardView(world, state, playerCountryId, W, CT) {
    var u = U();
    var cd = state.countries[playerCountryId];
    if (!cd) { return null; }
    var pSnap = state.perception.countrySnapshots[playerCountryId] || null;
    var reported = Game.War._reports.buildReportedDomesticMetrics(world, state, playerCountryId, CT);
    var homeT = u.homeTroops(state, playerCountryId);
    var fieldT = u.armyTroops(state, playerCountryId);
    var cities = buildCityListView(world, state, playerCountryId, W);
    var activeWars = u.warsOf(state, playerCountryId).map(function (w) {
      var foe = w.sideA === playerCountryId ? w.sideB : w.sideA;
      return { warId: w.id, enemyId: foe, enemyName: u.nameOf(world, state, foe) };
    });
    var activeAllies = u.alliesOf(state, playerCountryId).map(function (aid) {
      return { countryId: aid, countryName: u.nameOf(world, state, aid) };
    });
    var ongoing = [];
    (state.war.fortify || []).forEach(function (f) {
      if (f.countryId === playerCountryId) {
        ongoing.push({ kind: '築城', label: '修築守備（' + f.nodeId + '）', remainingMonths: Math.max(1, f.completeAbsMonth - state.absMonth) });
      }
    });
    (state.court.investigations || []).forEach(function (inv) {
      if (inv.countryId === playerCountryId && inv.status === 'active') {
        ongoing.push({ kind: '調查', label: '暗訪 ' + inv.targetName, remainingMonths: Math.max(1, inv.completeAbsMonth - state.absMonth) });
      }
    });
    u.armiesOf(state, playerCountryId).forEach(function (a) {
      var arInfo = Game.War._armyRecall
        ? Game.War._armyRecall.describeArmyView(world, state, a, playerCountryId, Game.Balance.DEFAULT_CONST, Game.Turn.DEFAULT_CONST, W)
        : null;
      ongoing.push({
        kind: '軍隊',
        label: a.generalName + '部（' + (arInfo ? arInfo.statusLabel : a.status) + '）',
        remainingMonths: arInfo ? arInfo.remainingMonths : 0,
        remainingCapped: arInfo ? arInfo.remainingCapped : false,
        remainingText: arInfo ? arInfo.remainingText : ''
      });
    });
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var signCount = (state.court.signs || []).filter(function (s) { return s.countryId === playerCountryId && s.arriveAbsMonth <= settledAbs; }).length;

    return {
      ledgerTreasury: cd.treasury,
      ledgerFood: cd.foodStock,
      foodStatusText: pSnap ? pSnap.foodStatusText : '',
      ledgerTroops: cd.troops,
      ledgerHomeTroops: homeT,
      ledgerFieldTroops: fieldT,
      ledgerPop: cd.population,
      cityCount: cities.length,
      monthlyTaxTotal: Game.War._economy.countryMonthlyTax(state, playerCountryId, W),
      prestigeGrade: creditGrade(cd.credit),
      orderReport: reported ? reported.orderReport : null,
      moraleReport: reported ? reported.moraleReport : null,
      activeWars: activeWars,
      activeAllies: activeAllies,
      ongoingCommands: ongoing,
      arrivedSignCount: signCount,
      playerFallen: Boolean(state.war.playerFallen),
      monthlySummary: buildMonthlySummaryView(state),
      history: (state.war.playerHistory || []).map(function (h) {
        return { y: h.y, m: h.m, pop: h.pop, food: h.food, ledgerTroops: h.troops, ledgerTre: h.tre };
      })
    };
  }

  function buildStateOpsView(world, state, playerCountryId, B, T, W) {
    var u = U();
    var P = Game.War._preview;
    var cities = buildCityListView(world, state, playerCountryId, W);
    var domList = [
      { type: 'CONSCRIPT', label: '徵兵' },
      { type: 'DISBAND', label: '遣散' },
      { type: 'TAX', label: '加徵賦稅' },
      { type: 'RELIEF', mode: 'treasury', label: '購糧賑災' },
      { type: 'RELIEF', mode: 'food', label: '開倉賑災' },
      { type: 'ENCOURAGE_FARM', label: '勸農' }
    ].map(function (spec) {
      var pr = P.previewStateCommand(world, state, playerCountryId, spec, B, T, W);
      return { cmd: spec, label: spec.label, ok: pr.ok, reason: pr.message, preview: pr };
    });
    var fortifyOptions = cities.map(function (c) {
      var cmd = { type: 'FORTIFY', nodeId: c.nodeId };
      var pr = P.previewStateCommand(world, state, playerCountryId, cmd, B, T, W);
      return { nodeId: c.nodeId, nodeName: c.name, fortGrade: c.fortGrade, ok: pr.ok, reason: pr.message, preview: pr };
    });

    var cc = state.court.countries[playerCountryId];
    var generals = cc ? cc.ministers.filter(function (m) { return m.status === 'active' && !m.commandingArmyId; }).map(function (m) {
      return { id: m.id, name: m.name, title: m.title, publicImage: m.publicImage, assignedTroopPct: m.troopShare };
    }) : [];
    var armies = u.armiesOf(state, playerCountryId).map(function (a) {
      return Game.War._armyRecall.describeArmyView(world, state, a, playerCountryId, B, T, W);
    });
    // 可出兵目標節點（交戰國城邑＋鄰近小邦）
    var targetNodes = [];
    world.map.nodes.forEach(function (nd) {
      var ow = state.nodeOwners[nd.id];
      if (!ow || ow === playerCountryId) { return; }
      if (u.isMinor(world, ow) || u.activeWar(state, playerCountryId, ow)) {
        targetNodes.push({ nodeId: nd.id, nodeName: nd.name, ownerId: ow, ownerName: u.nameOf(world, state, ow), isMinor: u.isMinor(world, ow) });
      }
    });

    // 外交對象清單
    var dipCountries = u.activeIds(world, state).filter(function (x) { return x !== playerCountryId; }).map(function (oid) {
      var atWar = Boolean(u.activeWar(state, playerCountryId, oid));
      var allied = Boolean(u.allianceBetween(state, playerCountryId, oid));
      var tr = u.activeTruce(state, playerCountryId, oid);
      var isRebel = Boolean(state.dynamicCountries && state.dynamicCountries[oid]);
      return {
        countryId: oid, name: u.nameOf(world, state, oid), atWar: atWar, allied: allied, hasTruce: Boolean(tr), isRebel: isRebel,
        declareWar: P.previewStateCommand(world, state, playerCountryId, { type: 'DECLARE_WAR', targetCountryId: oid }, B, T, W),
        proposePeace: P.previewStateCommand(world, state, playerCountryId, { type: 'PROPOSE_PEACE', targetCountryId: oid }, B, T, W),
        proposeAlly: P.previewStateCommand(world, state, playerCountryId, { type: 'PROPOSE_ALLIANCE', targetCountryId: oid }, B, T, W),
        recognizeRebel: isRebel ? P.previewStateCommand(world, state, playerCountryId, { type: 'RECOGNIZE_REBEL', targetCountryId: oid }, B, T, W) : null
      };
    });
    var proposals = (state.war.proposals || []).filter(function (p) { return p.toCountryId === playerCountryId && p.status === 'pending'; }).map(function (p) {
      return {
        id: p.id, kind: p.kind, fromCountryId: p.fromCountryId, fromName: u.nameOf(world, state, p.fromCountryId),
        enemyCountryId: p.enemyCountryId || null, enemyName: p.enemyCountryId ? u.nameOf(world, state, p.enemyCountryId) : null,
        termType: p.termType || null, termSummary: p.termSummary || null,
        cedeNodeId: p.cedeNodeId || null, cedeNodeName: p.cedeNodeName || null,
        indemnityAmount: p.indemnityAmount || 0, truceMonths: p.truceMonths || W.TRUCE_DURATION_MONTHS,
        remainingMonths: Math.max(1, (p.expireAbsMonth || state.absMonth) - state.absMonth)
      };
    });

    var pendingLootCards = (state.war.pendingLootCards || []).filter(function (c) { return c.status === 'pending'; }).map(function (c) {
      return {
        id: c.id, nodeId: c.nodeId, nodeName: c.nodeName, nodeType: c.nodeType,
        defenderId: c.defenderId, defenderName: c.defenderName,
        year: c.year, month: c.month, absMonth: c.absMonth,
        pacifyOrderDelta: c.pacifyOrderDelta, plunderOrderDelta: c.plunderOrderDelta,
        pacifyView: { lootFood: c.pacify.food, lootGold: c.pacify.treasury, lootCaptives: c.pacify.troops },
        plunderView: { lootFood: c.plunder.food, lootGold: c.plunder.treasury, lootCaptives: c.plunder.troops }
      };
    });
    var warSummaries = (state.perception && Array.isArray(state.perception.warSummaries))
      ? state.perception.warSummaries.slice().reverse() : [];

    var coalitionView = (Game.Coalition && Game.Coalition._view)
      ? Game.Coalition._view.buildCoalitionView(world, state, playerCountryId) : null;

    return {
      domesticOptions: domList,
      fortifyOptions: fortifyOptions,
      generals: generals,
      armies: armies,
      targetNodes: targetNodes.slice(0, 30),
      diplomacyCountries: dipCountries,
      pendingProposals: proposals,
      pendingLootCards: pendingLootCards,
      warSummaries: warSummaries,
      coalitionView: coalitionView,
      councilAdvice: Game.War._reports.buildCouncilDirectiveAdvice(world, state, playerCountryId)
    };
  }

  Game.War._view = {
    buildDashboardView: buildDashboardView,
    buildCityListView: buildCityListView,
    buildNodeInspectView: buildNodeInspectView,
    buildStateOpsView: buildStateOpsView
  };
})(window.Game);
