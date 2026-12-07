/**
 * tests/test_phase4ap_core.js
 * 4A+ 自動化測試 39、40、42：
 * - 測試 39：4A+ 決定性、12+12 存讀一致、以及舊 4A 存檔（無 memorials／認知關係欄位）載入後可正常推進 12 月（裁定 4）
 * - 測試 40：4A+ 零真相洩漏、他國未抵達事件列國圖標「不詳」、以及同模板一般版 vs 奸臣版預覽與回執逐字完全相同（裁定 8）
 * - 測試 42：本月要事排序 Top 3、全部文字長度上限（裁定 9）、Top 6 重臣分流與傳聞可信度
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

  function runTest39DeterminismAndLegacySave() {
    var seed = 'PHASE4AP_DET_SEED_39';
    function runSim(doSplit) {
      return withMemDriver(function (store) {
        Game.Session.generateWorld(seed);
        var pid = Game.Session.getPublicCountryList()[0].id;
        Game.Session.confirmSelectCountry(pid);
        var i;
        for (i = 0; i < 12; i += 1) {
          Game.Session.advanceOneMonth();
          var mv = Game.Session.getMemorialsView();
          if (mv.active.length > 0) {
            var opt = mv.active[0].options.filter(function (o) { return o.ok; })[0];
            if (opt) { Game.Session.resolveMemorial(mv.active[0].id, opt.id); }
          }
        }
        if (doSplit) {
          var raw = store[Game.Storage.DEFAULT_SAVE_KEY];
          Game.Session.generateWorld('TEMP_OTHER_39');
          store[Game.Storage.DEFAULT_SAVE_KEY] = raw;
          var ld = Game.Session.loadExistingSave();
          if (!ld.ok) { return { ok: false, err: ld.message }; }
        }
        for (i = 0; i < 12; i += 1) {
          Game.Session.advanceOneMonth();
          var mv2 = Game.Session.getMemorialsView();
          if (mv2.active.length > 0) {
            var opt2 = mv2.active[0].options.filter(function (o) { return o.ok; })[0];
            if (opt2) { Game.Session.resolveMemorial(mv2.active[0].id, opt2.id); }
          }
        }
        return {
          ok: true,
          hash: Game.SerializeFast.crc32(Game.Serialize.canonicalStringify({
            t: Game.Session.getTurnState(),
            m: Game.Session.getMemorialsView(),
            cg: Game.Session.getCourtGraphView(),
            dg: Game.Session.getDiplomacyGraphView(),
            hl: Game.Session.getMonthlyHighlights()
          }))
        };
      });
    }

    var r1 = runSim(false);
    var r2 = runSim(false);
    var rSplit = runSim(true);
    var detOk = r1.ok && r2.ok && rSplit.ok && r1.hash === r2.hash && r1.hash === rSplit.hash;

    // 裁定 4：構造舊 4A 存檔（移除 memorials、courtRelations、diplomacyEdges、factionId）載入並推進 12 月
    var legacyOk = withMemDriver(function (store) {
      Game.Session.generateWorld('PHASE4AP_LEGACY_4A');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      var env = JSON.parse(store[Game.Storage.DEFAULT_SAVE_KEY]);
      var p = env.payload;
      delete p.dynamicState.memorials;
      delete p.dynamicState.perception.courtRelations;
      delete p.dynamicState.perception.diplomacyEdges;
      Object.keys(p.dynamicState.court.countries).forEach(function (cid) {
        p.dynamicState.court.countries[cid].ministers.forEach(function (m) {
          delete m.factionId;
          delete m.recentActions;
        });
      });
      Game.Storage.saveState(p);
      var loaded = Game.Session.loadExistingSave();
      if (!loaded.ok) { return false; }
      var mIdx;
      for (mIdx = 0; mIdx < 12; mIdx += 1) {
        var step = Game.Session.advanceOneMonth();
        if (!step.ok) { return false; }
      }
      var cg = Game.Session.getCourtGraphView();
      var dg = Game.Session.getDiplomacyGraphView();
      return Boolean(cg && cg.nodes.length > 0 && dg && dg.nodes.length > 0);
    });

    return {
      pass: detOk && legacyOk,
      detOk: detOk,
      legacyOk: legacyOk,
      hash1: r1.hash || 'ERR',
      hashSplit: rSplit.hash || 'ERR'
    };
  }

  function runTest40IsolationAndSchemerParity() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;

    // 1. 全 API 真相零外洩 + 禁詞掃描
    var isoRes = withMemDriver(function () {
      Game.Session.generateWorld('PHASE4AP_ISO_40');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      var i;
      for (i = 0; i < 8; i += 1) { Game.Session.advanceOneMonth(); }
      var bundle = {
        hl: Game.Session.getMonthlyHighlights(),
        cards: Game.Session.getCourtCardsView(),
        cg: Game.Session.getCourtGraphView(),
        dg: Game.Session.getDiplomacyGraphView(),
        mem: Game.Session.getMemorialsView(),
        cv: Game.Session.getCourtView()
      };
      var l1 = Game.Balance._public.scanObjectForTruthLeaks(bundle, []);
      var l2 = Game.Turn._validate.scanCourtKeys(bundle, CT.COURT_TRUTH_ONLY_KEYS);
      var l3 = Game.Turn._validate.scanCourtKeys(bundle, W.WAR_TRUTH_ONLY_KEYS);
      var l4 = Game.Turn._validate.scanCourtKeys(bundle, EC.MEMORIAL_TRUTH_ONLY_KEYS);
      var rawStr = JSON.stringify(bundle);
      var forbidden = ['奸臣', '間諜', '細作', '外忠內奸', '真人才', '騙子'];
      var hasForbidden = forbidden.some(function (w) { return rawStr.indexOf(w) !== -1; });
      return { clean: !l1 && !l2 && !l3 && !l4 && !hasForbidden, hasForbidden: hasForbidden };
    });

    // 2. 裁定 8：同一模板一般版與奸臣版，預覽與回執文字逐字完全相同
    var world = Game.WorldGen.generatePlayableWorld('PHASE4AP_SCHEMER_40', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var stNorm = Game.Turn.initDynamicState(world, pid, B, T);
    var cc = stNorm.court.countries[pid];
    var pMin = cc.ministers[0];
    var oMin = cc.ministers[1];
    stNorm.memorials.active = [{
      id: 'MEM_TEST_F03', templateId: 'F03', category: 'FIN',
      title: '請清查倉廩核對帳目',
      summary: pMin.title + pMin.name + '自請督辦清查倉廩以杜弊端；' + oMin.title + oMin.name + '稱驚擾地方不宜輕動。',
      proposerId: pMin.id, proposerName: pMin.name, proposerTitle: pMin.title,
      opponentId: oMin.id, opponentName: oMin.name, opponentTitle: oMin.title,
      targetCountryId: null, createdYear: 1, createdMonth: 3, createdAbsMonth: 3, deadlineAbsMonth: 6,
      status: 'active', isSchemerVariant: false, hiddenMotive: 'public_stance', hiddenBeneficiaryId: 'crown'
    }];
    var stSchemer = Game.Serialize.deepClone(stNorm);
    stSchemer.memorials.active[0].isSchemerVariant = true;
    stSchemer.memorials.active[0].hiddenMotive = 'self_interest';
    stSchemer.memorials.active[0].hiddenBeneficiaryId = pMin.id;

    var prNorm = Game.Exp4ap._memResolve.previewMemorialOption(world, stNorm, pid, 'MEM_TEST_F03', 'approve', B, W);
    var prSch = Game.Exp4ap._memResolve.previewMemorialOption(world, stSchemer, pid, 'MEM_TEST_F03', 'approve', B, W);
    var resNorm = Game.Exp4ap._memResolve.resolveMemorial(world, stNorm, pid, 'MEM_TEST_F03', 'approve', B, T, W, CT, EC);
    var resSch = Game.Exp4ap._memResolve.resolveMemorial(world, stSchemer, pid, 'MEM_TEST_F03', 'approve', B, T, W, CT, EC);
    var parityOk = Game.Serialize.canonicalStringify(prNorm) === Game.Serialize.canonicalStringify(prSch) &&
      Game.Serialize.canonicalStringify(resNorm.receipt) === Game.Serialize.canonicalStringify(resSch.receipt) &&
      stNorm.memorials.delayedEffects[0].effectSpec.foodStock === 500 &&
      stSchemer.memorials.delayedEffects[0].effectSpec.treasury === -45;

    // 3. 列國關係圖他國之間情報延遲（抵達前不詳，抵達當月才顯交戰）
    var stDip = Game.Turn.initDynamicState(world, pid, B, T);
    var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
    var majors = Object.keys(world.truth.countries).sort().filter(function (x) { return x !== pid; });
    var pairA = null;
    var pairB = null;
    var delayM = 0;
    var ai, bi;
    for (ai = 0; ai < majors.length && !pairA; ai += 1) {
      var dA = Game.Turn._calendar.computeIntelDelayMonths(pid, majors[ai], null, null, cache, T);
      if (dA < 2) { continue; }
      for (bi = ai + 1; bi < majors.length; bi += 1) {
        var pk = Game.Exp4ap._rel.pairKey(majors[ai], majors[bi]);
        if (!stDip.perception.diplomacyEdges[pk]) {
          pairA = majors[ai]; pairB = majors[bi]; delayM = dA; break;
        }
      }
    }
    var dipDelayOk = true;
    if (pairA && pairB) {
      var s0 = Game.Turn.stepOneMonth(world, stDip, pid, B, T, {
        travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true,
        injectEvents: [{ type: T.EVENT_TYPES.WAR_DECLARED, countryId: pairA, secondaryCountryId: pairB, severity: 2, cause: ['測試構造宣戰'] }]
      });
      stDip = s0.nextState;
      var dgBefore = Game.Exp4ap._rel.buildDiplomacyGraphData(world, stDip, pid);
      var pkT = Game.Exp4ap._rel.pairKey(pairA, pairB);
      var hiddenBefore = !dgBefore.edges.some(function (e) { return e.id === pkT; });
      var k;
      for (k = 1; k <= delayM; k += 1) {
        stDip = Game.Turn.stepOneMonth(world, stDip, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true }).nextState;
      }
      var dgAfter = Game.Exp4ap._rel.buildDiplomacyGraphData(world, stDip, pid);
      var shownAfter = dgAfter.edges.some(function (e) { return e.id === pkT && e.status === 'war'; });
      dipDelayOk = hiddenBefore && shownAfter;
    }

    return {
      pass: isoRes.clean && parityOk && dipDelayOk,
      isoClean: isoRes.clean,
      schemerParityOk: parityOk,
      dipDelayOk: dipDelayOk
    };
  }

  function runTest42RankLengthsAndCards() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;

    // 1. 本月要事排序純函式 + ≤ 24 字硬上限
    var sample = [
      { id: 'E1', rankType: 'NEW_MEMORIAL', scope: 'player', levelLabel: '輕微', needsDecision: true, headline: '大司馬東門偃上奏請增兵備邊以防鄰邦突襲邊關要隘超長標題測試', absMonth: 5 },
      { id: 'E2', rankType: 'CITY_CAPTURED', scope: 'player', levelLabel: '重大', needsDecision: false, headline: '敵軍侵入澠關', absMonth: 5 },
      { id: 'E3', rankType: 'COURT_SIGN_WARNING', scope: 'player', levelLabel: '顯著', needsDecision: false, headline: '東門偃異動跡象已多', absMonth: 5 },
      { id: 'E4', rankType: 'DISPATCH_FOREIGN', scope: 'known', levelLabel: '重大', needsDecision: false, headline: '盟國郐國旱災', absMonth: 5 },
      { id: 'E5', rankType: 'DOMESTIC_DONE', scope: 'player', levelLabel: '輕微', needsDecision: false, headline: '城防修築完工', absMonth: 5 }
    ];
    var ranked = Game.Exp4ap.rankMonthlyHighlights(sample, EC);
    var orderOk = ranked.top3.length === 3 && ranked.collapsed.length === 2 &&
      ranked.top3[0].id === 'E2' && ranked.top3[1].id === 'E1' && ranked.top3[2].id === 'E3';
    var headLenOk = ranked.all.every(function (x) { return x.headline.length <= EC.HEADLINE_MAX_CHARS; });

    // 2. 裁定 9：24 種模板全部符合標題 ≤ 24、摘要 ≤ 60、選項名 ≤ 8
    var tpls = Game.Exp4ap._memEngine.allTemplates();
    var tplCountOk = tpls.length >= 20;
    var tplLenOk = tpls.every(function (t) {
      if (t.title.length > EC.MEMORIAL_TITLE_MAX_CHARS) { return false; }
      if (t.summary.length > EC.MEMORIAL_SUMMARY_MAX_CHARS) { return false; }
      return (t.options || []).length >= 2 && t.options.every(function (o) {
        return o.label.length <= EC.MEMORIAL_OPTION_LABEL_MAX_CHARS;
      });
    });

    // 3. Top 6 分流與首屏簡介 ≤ 80 字
    var world = Game.WorldGen.generatePlayableWorld('PHASE4AP_CARDS_42', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    var cards = Game.Exp4ap._cards.buildCourtCardsView(world, st, pid, CT, EC);
    var top6Ok = cards && cards.top6.length <= EC.TOP_COURT_MINISTERS_COUNT &&
      (cards.top6.length + cards.others.length) === cards.totalActive;
    var bioLenOk = cards && cards.top6.concat(cards.others).every(function (m) {
      return m.firstScreenBio.length <= EC.MINISTER_DETAIL_FIRST_SCREEN_MAX_CHARS && m.tagLine.length > 0;
    });

    return {
      pass: orderOk && headLenOk && tplCountOk && tplLenOk && top6Ok && bioLenOk,
      orderOk: orderOk, headLenOk: headLenOk, tplCount: tpls.length, tplLenOk: tplLenOk, top6Ok: top6Ok, bioLenOk: bioLenOk
    };
  }

  globalScope.GameTestPhase4apCore = {
    runTest39DeterminismAndLegacySave: runTest39DeterminismAndLegacySave,
    runTest40IsolationAndSchemerParity: runTest40IsolationAndSchemerParity,
    runTest42RankLengthsAndCards: runTest42RankLengthsAndCards
  };
})(window);
