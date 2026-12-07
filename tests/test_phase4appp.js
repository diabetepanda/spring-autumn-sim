/**
 * tests/test_phase4appp.js
 * 4A+++ 自動化測試 50～53（D-042 出兵勝算估計與建議、D-043 承認叛變新國得失說明）：
 * - 測試 50：真相隔離（認知資料不變、只改真實守軍／城防／武將隱藏能力與忠誠，estimateAssault 輸出完全相同＋零真相鍵）
 * - 測試 51：無副作用與可重現（呼叫前後狀態與主亂數不變、同輸入結果一致、舊情報區間變寬、無情報輸出「不詳」）
 * - 測試 52：建議兵力確實為讓勝算下限 >= 0.7 的最小 500 檔位（傾國不足輸出「傾國之兵亦難取」）
 * - 測試 53：承認叛變新國卡出處標註、預覽欄位完整（含無盟友情報標「不詳」），且預覽關係變化數值 === 實際執行效果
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
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function hasAnyTruthLeak(obj) {
    var CT = Game.Court.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var l1 = Game.Balance._public.scanObjectForTruthLeaks(obj, []);
    var l2 = Game.Turn._validate.scanCourtKeys(obj, CT.COURT_TRUTH_ONLY_KEYS);
    var l3 = Game.Turn._validate.scanCourtKeys(obj, W.WAR_TRUTH_ONLY_KEYS);
    var l4 = Game.Turn._validate.scanCourtKeys(obj, EC.MEMORIAL_TRUTH_ONLY_KEYS);
    var l5 = Game.Turn._validate.scanCourtKeys(obj, ['defense']);
    return l1 || l2 || l3 || l4 || l5;
  }

  function pickIntelTarget(world, state, pid, requireDirect) {
    var ni = (state.perception && state.perception.nodeIntel) ? state.perception.nodeIntel : {};
    var ids = Object.keys(ni).sort();
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var nid = ids[i];
      if (!state.nodeOwners[nid] || state.nodeOwners[nid] === pid) { continue; }
      if (requireDirect) {
        var probe = Game.Exp4app.estimateAssault(world, state, pid, { targetNodeId: nid, troops: 1500 });
        if (probe.hasIntermediateHostile) { continue; }
      }
      return nid;
    }
    return null;
  }

  function runTest50TruthIsolation() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld('EST_ISO_50', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var st1 = Game.Turn.initDynamicState(world, pid, B, T);
    var targetId = pickIntelTarget(world, st1, pid);
    var gen = st1.court.countries[pid].ministers.filter(function (m) { return m.status === 'active'; })[0];
    if (!targetId || !gen) { return { pass: false, detail: '找不到目標城或將領' }; }

    var params = { targetNodeId: targetId, troops: 1500, generalMinisterId: gen.id, routeIndex: 0 };
    var est1 = Game.Exp4app.estimateAssault(world, st1, pid, params);
    var adv1 = Game.Exp4app._assault.buildAssaultAdvice(world, st1, pid, targetId, 1500, gen.id, 0);
    var pop1 = Game.Exp4app._assault.buildNodeAssaultPopup(world, st1, pid, targetId);

    // 複製狀態並大幅篡改真實守軍、真實城防、真實武將能力與忠誠，但保持 state.perception 完全相同
    var st2 = Game.Serialize.deepClone(st1);
    var owner = st2.nodeOwners[targetId];
    if (Game.War._util.isMinor(world, owner) && st2.war.minors[owner]) {
      st2.war.minors[owner].troops = 99999;
    } else if (st2.countries[owner]) {
      st2.countries[owner].troops = 99999;
      st2.countries[owner].morale = 5;
    }
    st2.war.nodeDefenses[targetId] = W.NODE_DEFENSE_MAX;
    st2.court.countries[pid].ministers.forEach(function (m) {
      m.ability = (m.ability > 50) ? 10 : 98;
      m.loyalty = 5;
      m.integrity = 5;
      m.ambition = 99;
    });
    st2.countries[pid].morale = 12;

    var est2 = Game.Exp4app.estimateAssault(world, st2, pid, params);
    var adv2 = Game.Exp4app._assault.buildAssaultAdvice(world, st2, pid, targetId, 1500, gen.id, 0);

    var sameEst = Game.Serialize.canonicalStringify(est1) === Game.Serialize.canonicalStringify(est2);
    var sameAdv = Game.Serialize.canonicalStringify(adv1) === Game.Serialize.canonicalStringify(adv2);
    var zeroLeak = !hasAnyTruthLeak(est1) && !hasAnyTruthLeak(adv1) && !hasAnyTruthLeak(pop1) && !hasAnyTruthLeak(st1.perception);

    return {
      pass: Boolean(est1.hasIntel && sameEst && sameAdv && zeroLeak),
      hasIntel: est1.hasIntel, sameEst: sameEst, sameAdv: sameAdv, zeroLeak: zeroLeak
    };
  }

  function runTest51PurityReproAndStaleness() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld('EST_PURE_51', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
    var targetId = pickIntelTarget(world, st, pid);
    var gen = st.court.countries[pid].ministers.filter(function (m) { return m.status === 'active'; })[0];

    var beforeJson = Game.Serialize.canonicalStringify(st);
    var eA = Game.Exp4app.estimateAssault(world, st, pid, { targetNodeId: targetId, troops: 1500, generalMinisterId: gen.id });
    var eB = Game.Exp4app.estimateAssault(world, st, pid, { targetNodeId: targetId, troops: 1500, generalMinisterId: gen.id });
    Game.Exp4app._assault.buildAssaultAdvice(world, st, pid, targetId, 1500, gen.id, 0);
    var afterJson = Game.Serialize.canonicalStringify(st);

    var stateUnchanged = beforeJson === afterJson;
    var reproOk = Game.Serialize.canonicalStringify(eA) === Game.Serialize.canonicalStringify(eB);

    // 驗證不影響主亂數與下一回合結算
    var stClean = Game.Turn.initDynamicState(world, pid, B, T);
    var nextAfterEst = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache }).nextState;
    var nextClean = Game.Turn.stepOneMonth(world, stClean, pid, B, T, { travelCache: cache }).nextState;
    var rngUntouched = Game.Serialize.canonicalStringify(nextAfterEst) === Game.Serialize.canonicalStringify(nextClean);

    // 驗證情報越舊，區間越寬；完全無情報時輸出「不詳」
    var stFresh = Game.Serialize.deepClone(st);
    stFresh.perception.nodeIntel[targetId] = { gEst: 1200, fortEst: 1.15, fortGrade: '城垣尚完', year: stFresh.year, month: stFresh.month, absMonth: stFresh.absMonth };
    var estFresh = Game.Exp4app.estimateAssault(world, stFresh, pid, { targetNodeId: targetId, troops: 1800, generalMinisterId: gen.id });

    var stOld = Game.Serialize.deepClone(stFresh);
    stOld.year = 2;
    stOld.month = 3;
    stOld.absMonth = Game.Turn._calendar.toAbsMonth(2, 3, B);
    var estOld = Game.Exp4app.estimateAssault(world, stOld, pid, { targetNodeId: targetId, troops: 1800, generalMinisterId: gen.id });
    var widenOk = (estOld.winHigh - estOld.winLow) > (estFresh.winHigh - estFresh.winLow);

    var stNoIntel = Game.Serialize.deepClone(stFresh);
    delete stNoIntel.perception.nodeIntel[targetId];
    var estUnknown = Game.Exp4app.estimateAssault(world, stNoIntel, pid, { targetNodeId: targetId, troops: 1800, generalMinisterId: gen.id });
    var unknownOk = !estUnknown.hasIntel && estUnknown.winRangeText === '不詳' && estUnknown.winProb === null;

    // 4A+++b：顯示上下限檢查（最高只到「約九成以上」永不顯示「十成」，最低「不足一成」永不顯示「零成」）
    var fmt = Game.Exp4app._assault.formatWinRange;
    var boundsOk = fmt(0.95, 1.0) === '約九成以上' &&
      fmt(0.85, 1.0) === '約八至九成以上' &&
      fmt(0.0, 0.05) === '不足一成' &&
      fmt(0.95, 1.0).indexOf('十成') === -1 &&
      fmt(0.85, 1.0).indexOf('十成') === -1 &&
      fmt(0.0, 0.05).indexOf('零成') === -1;

    return {
      pass: stateUnchanged && reproOk && rngUntouched && widenOk && unknownOk && boundsOk,
      stateUnchanged: stateUnchanged, reproOk: reproOk, rngUntouched: rngUntouched,
      widenOk: widenOk, unknownOk: unknownOk, boundsOk: boundsOk,
      freshWidth: Number((estFresh.winHigh - estFresh.winLow).toFixed(2)),
      oldWidth: Number((estOld.winHigh - estOld.winLow).toFixed(2))
    };
  }

  function runTest52RecommendTroopsMinTier() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var EC2 = Game.Exp4app.DEFAULT_CONST;
    var step = EC2.ESTIMATE_TROOP_STEP;
    var targetWin = EC2.ESTIMATE_TARGET_WIN;

    var checkedReachable = 0;
    var minTierOk = true;
    var seeds = ['EST_REC_52_A', 'EST_REC_52_B', 'EST_REC_52_C'];
    var sIdx;
    for (sIdx = 0; sIdx < seeds.length; sIdx += 1) {
      var w = Game.WorldGen.generatePlayableWorld(seeds[sIdx], B).world;
      var pid = Object.keys(w.truth.countries).sort()[0];
      var st = Game.Turn.initDynamicState(w, pid, B, T);
      st.countries[pid].troops = 18000;
      st.countries[pid].foodStock = 200000;
      var gen = st.court.countries[pid].ministers.filter(function (m) { return m.status === 'active'; })[0];
      var targetId = pickIntelTarget(w, st, pid, true);
      if (!targetId || !gen) { continue; }
      st.perception.nodeIntel[targetId] = { gEst: 1200, fortEst: 1.15, fortGrade: '城垣尚完', year: st.year, month: st.month, absMonth: st.absMonth };
      var rec = Game.Exp4app._assault.recommendTroops(w, st, pid, { targetNodeId: targetId, generalMinisterId: gen.id });
      if (!rec.canReachTarget || !rec.recommendedCount) { minTierOk = false; continue; }
      checkedReachable += 1;
      var estAt = Game.Exp4app.estimateAssault(w, st, pid, { targetNodeId: targetId, troops: rec.recommendedCount, generalMinisterId: gen.id });
      if (estAt.winLow < targetWin) { minTierOk = false; }
      if (rec.recommendedCount % step === 0 && rec.recommendedCount > step) {
        var estPrev = Game.Exp4app.estimateAssault(w, st, pid, { targetNodeId: targetId, troops: rec.recommendedCount - step, generalMinisterId: gen.id });
        if (estPrev.winLow >= targetWin) { minTierOk = false; }
      }
    }

    // 驗證傾國之兵亦難取
    var wHard = Game.WorldGen.generatePlayableWorld('EST_REC_HARD_52', B).world;
    var pHard = Object.keys(wHard.truth.countries).sort()[0];
    var stHard = Game.Turn.initDynamicState(wHard, pHard, B, T);
    stHard.countries[pHard].troops = 1500;
    var gHard = stHard.court.countries[pHard].ministers.filter(function (m) { return m.status === 'active'; })[0];
    var tHard = pickIntelTarget(wHard, stHard, pHard);
    stHard.perception.nodeIntel[tHard] = { gEst: 25000, fortEst: 1.8, fortGrade: '銅牆鐵壁', year: stHard.year, month: stHard.month, absMonth: stHard.absMonth };
    var recHard = Game.Exp4app._assault.recommendTroops(wHard, stHard, pHard, { targetNodeId: tHard, generalMinisterId: gHard.id });
    var unreachableOk = !recHard.canReachTarget && recHard.recommendedCount === null && recHard.recommendText === '傾國之兵亦難取';

    // 4A+++b：驗證同目標點地圖小窗與軍事面板第一名一致、三將勝算相當優先兵權較低者、以及三處情報守軍與日期完全相同
    var parityRes = withMemDriver(function () {
      Game.Session.generateWorld('EST_PARITY_52B');
      var pId = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pId);
      var ops = Game.Session.getStateOpsView();
      var tgt = ops && ops.targetNodes && ops.targetNodes.length > 0 ? ops.targetNodes[0].nodeId : null;
      if (!tgt) { return { genParityOk: false, intelParityOk: false }; }
      var pop = Game.Session.getNodeAssaultPopup(tgt);
      var adv = Game.Session.getAssaultAdvice(tgt, 1000, ops.generals[0].id, 0);
      var insp = Game.Session.getNodeInspectView(tgt);
      var genParityOk = Boolean(pop && adv && adv.recommendedGenerals.length > 0 &&
        pop.topGeneralId === adv.recommendedGenerals[0].ministerId);
      var intelParityOk = Boolean(pop && adv && insp &&
        pop.garrisonEst === adv.estimate.garrisonEst &&
        pop.garrisonEst === insp.garrisonEst &&
        pop.intelYear === adv.estimate.intelYear &&
        pop.intelYear === insp.intelYear &&
        pop.intelMonth === adv.estimate.intelMonth &&
        pop.intelMonth === insp.intelMonth &&
        pop.fortGrade === insp.fortGrade);
      var tieOrderOk = true;
      if (adv.top3Tied && adv.recommendedGenerals.length >= 2) {
        tieOrderOk = adv.generalsTieNote === '三將勝算相當，優先推薦兵權較低者' &&
          adv.recommendedGenerals[0].assignedTroopPct <= adv.recommendedGenerals[1].assignedTroopPct;
      }
      return { genParityOk: genParityOk, intelParityOk: intelParityOk, tieOrderOk: tieOrderOk };
    });

    return {
      pass: checkedReachable >= 3 && minTierOk && unreachableOk && parityRes.genParityOk && parityRes.intelParityOk && parityRes.tieOrderOk,
      checkedReachable: checkedReachable, minTierOk: minTierOk, unreachableOk: unreachableOk,
      genParityOk: parityRes.genParityOk, intelParityOk: parityRes.intelParityOk, tieOrderOk: parityRes.tieOrderOk
    };
  }

  function runTest53RecognizeRebelParity() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC2 = Game.Exp4app.DEFAULT_CONST;

    return withMemDriver(function () {
      var world = Game.WorldGen.generatePlayableWorld('DIP_REBEL_53', B).world;
      var majors = Object.keys(world.truth.countries).sort();
      var pid = majors[0];
      var st = Game.Turn.initDynamicState(world, pid, B, T);
      var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);

      // 挑一個非玩家的宗主國製造割據新國
      var parentCid = null;
      var fiefId = null;
      var i;
      for (i = 1; i < majors.length; i += 1) {
        var cid = majors[i];
        var nonCaps = world.map.nodes.filter(function (n) { return n.owner === cid && n.type !== '都'; });
        if (nonCaps.length > 0) { parentCid = cid; fiefId = nonCaps[0].id; break; }
      }
      if (!parentCid) { return { pass: false, detail: '找不到可割據宗主國' }; }

      // 先推進 1 月建立 lastSettled，再製造割據並同步情報
      st = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true }).nextState;
      var pCourt = st.court.countries[parentCid];
      var rebMin = pCourt.ministers.filter(function (m) { return m.status === 'active'; })[0];
      pCourt.ministers.forEach(function (m) {
        m.fiefNodeIds = (m.fiefNodeIds || []).filter(function (x) { return x !== fiefId; });
      });
      rebMin.fiefNodeIds = [fiefId];
      var splitRes = Game.Court._rebelSplit.executeSecessionSplit(
        st, world, parentCid, rebMin, st.lastSettled.year, st.lastSettled.month, st.lastSettled.absMonth, cache,
        Game.RNG.createRng(world.meta.actualSeed).fork('t53_split'), B, T, CT
      );
      if (!splitRes) { return { pass: false, detail: '割據失敗' }; }
      var rebelCid = splitRes.newCountryId;

      // 標記玩家已收到叛變傳報（以 lastSettled 時間點抵達，符合 validateDynamicState 時序）
      st.perception.intel.push({
        intelId: 'I_T53', eventId: 'E_T53', eventType: T.EVENT_TYPES.REBELLION,
        source: T.INTEL_SOURCES.DISPATCH, asOf: { year: st.lastSettled.year, month: st.lastSettled.month },
        arrivedAt: { year: st.lastSettled.year, month: st.lastSettled.month },
        countryId: parentCid, countryName: world.public.countries[parentCid].name,
        secondaryCountryId: rebelCid, secondaryCountryName: splitRes.newCountryName,
        nodeId: splitRes.capitalNodeId, nodeName: splitRes.capitalNodeId,
        levelLabel: '重大', summary: '叛變割據'
      });
      Game.Exp4ap._rel.setDiplomacyEdge(st, parentCid, rebelCid, 'war', '叛變割據開戰', st.lastSettled.year, st.lastSettled.month);

      // 先驗證無原宗主盟友情報時顯示「不詳」
      var kList = Object.keys(st.perception.diplomacyEdges || {});
      kList.forEach(function (k) {
        var e = st.perception.diplomacyEdges[k];
        if ((e.a === parentCid || e.b === parentCid) && e.a !== pid && e.b !== pid && e.a !== rebelCid && e.b !== rebelCid) {
          delete st.perception.diplomacyEdges[k];
        }
      });
      var effNoAlly = Game.Exp4app._dipCards.computeRecognizeRebelEffects(world, st, pid, rebelCid, EC2);
      var unknownAllyOk = effNoAlly && effNoAlly.parentAlliesText === '不詳';

      // 加入一筆原宗主已知盟友情報，檢查預覽列出盟友可能不滿
      var allyCid = majors.filter(function (x) { return x !== pid && x !== parentCid; })[0];
      if (allyCid) {
        Game.Exp4ap._rel.setDiplomacyEdge(st, parentCid, allyCid, 'allied', '開局盟約', 1, 3);
      }

      // 透過完整 Session 存檔／讀檔路徑驗證預覽 === 實際效果
      var hash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(world));
      var payload = Game.Turn._sessionHelpers.buildSavePayload(world, hash, pid, st);
      Game.Storage.saveState(payload);
      var ld = Game.Session.loadExistingSave();
      if (!ld.ok) { return { pass: false, detail: '載入測試狀態失敗：' + ld.message }; }

      var cardsBefore = Game.Session.getDiplomacyCardsView();
      var allBefore = cardsBefore.primary.concat(cardsBefore.collapsed);
      var rebelCard = allBefore.filter(function (c) { return c.countryId === rebelCid; })[0];
      var parentCardBefore = allBefore.filter(function (c) { return c.countryId === parentCid; })[0];
      var expectedOrigin = '自' + world.public.countries[parentCid].name + '國叛出（第 ' + st.lastSettled.year + ' 年 ' + st.lastSettled.month + ' 月）';
      var originOk = Boolean(rebelCard && rebelCard.rebelOriginText === expectedOrigin);

      var prev = Game.Session.previewCommand('state', { type: 'RECOGNIZE_REBEL', targetCountryId: rebelCid });
      var det = prev && prev.recognizeDetail ? prev.recognizeDetail : null;
      var previewFieldsOk = Boolean(det &&
        typeof det.parentRelationDelta === 'number' &&
        typeof det.rebelRelationDelta === 'number' &&
        ['強', '中', '弱'].indexOf(det.parentPowerGrade) !== -1 &&
        typeof det.parentIsBordering === 'boolean' &&
        det.parentAlliesText.indexOf(world.public.countries[allyCid].name) !== -1 &&
        det.rebelParentAtWar === true && det.rebelParentWarText === '交戰中');

      // 4A+++b：驗證「日後結盟率 +20%」於實際外交公式（diplomacy.js）確實生效：
      // (a) 已與原宗主敵對情境下，承認新國使結盟率精確 +0.20；(b) 本局情境下承認後加上共敵加成亦完全吻合公式
      var W = Game.War.DEFAULT_CONST;
      var stHostile = Game.Serialize.deepClone(st);
      if (!stHostile.dynamicRelations[parentCid]) { stHostile.dynamicRelations[parentCid] = {}; }
      stHostile.dynamicRelations[parentCid][pid] = { hostile: true };
      var pHBefore = Game.Diplomacy.computeAllyAcceptProb(world, stHostile, pid, rebelCid, W);
      Game.Diplomacy.evalDiplomacy(world, stHostile, pid, { type: 'RECOGNIZE_REBEL', targetCountryId: rebelCid }, B, T, W).apply();
      var pHAfter = Game.Diplomacy.computeAllyAcceptProb(world, stHostile, pid, rebelCid, W);
      var expDirect = Math.min(0.92, Number((pHBefore + 0.2).toFixed(4)));
      var allyBonusOk = Math.abs(pHAfter - expDirect) < 1e-6 && Math.abs((pHAfter - pHBefore) - 0.2) < 1e-6;

      var execRes = Game.Session.executeStateCommand({ type: 'RECOGNIZE_REBEL', targetCountryId: rebelCid });
      var cardsAfter = Game.Session.getDiplomacyCardsView();
      var allAfter = cardsAfter.primary.concat(cardsAfter.collapsed);
      var rebelCardAfter = allAfter.filter(function (c) { return c.countryId === rebelCid; })[0];
      var parentCardAfter = allAfter.filter(function (c) { return c.countryId === parentCid; })[0];

      var actualParentDelta = parentCardAfter.relationScore - parentCardBefore.relationScore;
      var actualRebelDelta = rebelCardAfter.relationScore - rebelCard.relationScore;
      var exactDeltaOk = execRes.ok &&
        actualParentDelta === det.parentRelationDelta &&
        actualRebelDelta === det.rebelRelationDelta;
      var isoOk = !hasAnyTruthLeak(cardsBefore) && !hasAnyTruthLeak(prev);

      return {
        pass: unknownAllyOk && originOk && previewFieldsOk && exactDeltaOk && allyBonusOk && isoOk,
        unknownAllyOk: unknownAllyOk, originOk: originOk, previewFieldsOk: previewFieldsOk,
        exactDeltaOk: exactDeltaOk, allyBonusOk: allyBonusOk, isoOk: isoOk,
        allyProbBefore: pHBefore, allyProbAfter: pHAfter,
        previewParentDelta: det ? det.parentRelationDelta : null,
        actualParentDelta: actualParentDelta,
        previewRebelDelta: det ? det.rebelRelationDelta : null,
        actualRebelDelta: actualRebelDelta
      };
    });
  }

  globalScope.GameTestPhase4appp = {
    runTest50TruthIsolation: runTest50TruthIsolation,
    runTest51PurityReproAndStaleness: runTest51PurityReproAndStaleness,
    runTest52RecommendTroopsMinTier: runTest52RecommendTroopsMinTier,
    runTest53RecognizeRebelParity: runTest53RecognizeRebelParity
  };
})(window);
