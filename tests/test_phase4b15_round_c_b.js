/**
 * tests/test_phase4b15_round_c_b.js
 * 4B-1.5 C 回合自動化測試 73～75（下篇，D-060～D-061）：
 * - 測試 73（C-4）：選將適任分（0～100、明細扣分文字、前三名排除重大異動與過老入不建議區、篡改真相輸出不變）
 * - 測試 74（C-5）：官員叛心估計區間（必含真值、耳目越多越窄、輸出不含真值與真相鍵）、能力評等與賞罰預覽
 * - 測試 75（C-6＋舊檔）：議和與滅國戰役戰報（得失城池、兵損、戰利品、耗時、零真相鍵）＋ 舊存檔推進 12 月
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;
  var H = globalScope.GameTestPhase4b15RoundC._helpers;

  function runTest73GeneralSuitabilityAndTruthIso() {
    var ctx = H.boot('ROUND_C_SUIT_73');
    var st = Game.Serialize.deepClone(ctx.state);
    var actives = st.court.countries[ctx.pid].ministers.filter(function (m) { return m.status === 'active'; });
    if (actives.length < 4) { return { pass: false, detail: '在職大臣不足 4 人' }; }

    actives[0].age = 38;
    actives[1].age = 67;
    actives[2].age = 35;
    actives[3].age = 40;
    st.court.signs = [
      { signId: 'SG_C4_1', code: 'S_RITUAL', countryId: ctx.pid, ministerId: actives[0].id, ministerName: actives[0].name, year: st.year, month: st.month, arriveYear: st.year, arriveMonth: st.month, arriveAbsMonth: st.absMonth, source: '密報', summary: '僭越' },
      { signId: 'SG_C4_2', code: 'S_PRIVATE', countryId: ctx.pid, ministerId: actives[0].id, ministerName: actives[0].name, year: st.year, month: st.month, arriveYear: st.year, arriveMonth: st.month, arriveAbsMonth: st.absMonth, source: '密報', summary: '蓄兵' }
    ];

    var targetId = Object.keys(st.perception.nodeIntel || {}).sort().filter(function (nid) { return st.nodeOwners[nid] !== ctx.pid; })[0];
    if (!targetId) { return { pass: false, detail: '找不到情報敵城' }; }

    var adv1 = Game.Exp4app._assault.buildAssaultAdvice(ctx.world, st, ctx.pid, targetId, 1500, actives[2].id, 0);
    var top3 = adv1.recommendedGenerals || [];
    var notRec = adv1.notRecommendedGenerals || [];

    var scoresValid = top3.length > 0 && top3.concat(notRec).every(function (g) {
      return typeof g.suitabilityScore === 'number' && g.suitabilityScore >= 0 && g.suitabilityScore <= 100 &&
        Array.isArray(g.suitabilityFactors) && g.suitabilityFactors.length > 0;
    });
    var sortedOk = true;
    var i;
    for (i = 1; i < top3.length; i += 1) {
      if (top3[i].suitabilityScore > top3[i - 1].suitabilityScore) { sortedOk = false; }
    }
    var excludedFromTop3 = top3.every(function (g) { return g.ministerId !== actives[0].id && g.ministerId !== actives[1].id; });
    var listedInNotRec = notRec.some(function (g) { return g.ministerId === actives[0].id; }) &&
      notRec.some(function (g) { return g.ministerId === actives[1].id; });
    var hasTextPenalty = notRec.some(function (g) {
      return g.suitabilityFactors.some(function (f) { return f.text.indexOf('-') !== -1; });
    });

    var stMut = Game.Serialize.deepClone(st);
    stMut.court.countries[ctx.pid].ministers.forEach(function (m) {
      m.ability = m.ability > 50 ? 11 : 98;
      m.loyalty = 2;
      m.ambition = 99;
      m.integrity = 3;
      m.grievance = 99;
      m.rebelPressure = 95;
    });
    var tOwner = stMut.nodeOwners[targetId];
    if (stMut.countries[tOwner]) { stMut.countries[tOwner].troops = 88888; }
    stMut.war.nodeDefenses[targetId] = ctx.W.NODE_DEFENSE_MAX;
    var adv2 = Game.Exp4app._assault.buildAssaultAdvice(ctx.world, stMut, ctx.pid, targetId, 1500, actives[2].id, 0);
    var isoOk = Game.Serialize.canonicalStringify(adv1) === Game.Serialize.canonicalStringify(adv2) && !H.hasAnyTruthLeak(adv1);

    return {
      pass: Boolean(scoresValid && sortedOk && excludedFromTop3 && listedInNotRec && hasTextPenalty && isoOk),
      detail: 'valid=' + scoresValid + ' sort=' + sortedOk + ' excl=' + excludedFromTop3 +
        ' notRec=' + listedInNotRec + ' iso=' + isoOk
    };
  }

  function runTest74RebelIntervalAndRewardPreview() {
    var ctx = H.boot('ROUND_C_REBEL_74');
    var st = Game.Serialize.deepClone(ctx.state);
    var cc = st.court.countries[ctx.pid];
    var m0 = cc.ministers.filter(function (m) { return m.status === 'active'; })[0];
    if (!m0) { return { pass: false, detail: '無在職大臣' }; }

    var cv1 = Game.Court._view.buildCourtView(ctx.world, st, ctx.pid, ctx.CT);
    var allContainTrue = cv1.ministers.every(function (vm) {
      var raw = cc.ministers.filter(function (x) { return x.id === vm.id; })[0];
      var trueVal = Math.round(Math.max(0, Math.min(100, raw.rebelPressure || 0)));
      return vm.rebelRiskEst && vm.rebelRiskEst.low <= trueVal && trueVal <= vm.rebelRiskEst.high &&
        vm.rebelRiskEst.high > vm.rebelRiskEst.low && Boolean(vm.abilityRating);
    });
    var zeroLeak = !H.hasAnyTruthLeak(cv1);

    var beforeWidth = cv1.ministers.filter(function (x) { return x.id === m0.id; })[0].rebelRiskEst.width;
    var stIntel = Game.Serialize.deepClone(st);
    var mIntel = stIntel.court.countries[ctx.pid].ministers.filter(function (x) { return x.id === m0.id; })[0];
    mIntel.reportStats = { correct: 4, wrong: 1, unverified: 0 };
    stIntel.court.investigations.push({
      invId: 'INV_T74', countryId: ctx.pid, targetMinisterId: m0.id, targetName: m0.name,
      investigatorMinisterId: 'M_OTHER', investigatorName: '他臣',
      startAbsMonth: 1, completeAbsMonth: 2, status: 'completed', completedAt: { year: 1, month: 4 }, conclusion: '查核完畢', isTruthful: true
    });
    var cv2 = Game.Court._view.buildCourtView(ctx.world, stIntel, ctx.pid, ctx.CT);
    var est2 = cv2.ministers.filter(function (x) { return x.id === m0.id; })[0].rebelRiskEst;
    var trueVal0 = Math.round(Math.max(0, Math.min(100, mIntel.rebelPressure || 0)));
    var narrowedOk = est2.width < beforeWidth && est2.low <= trueVal0 && trueVal0 <= est2.high && est2.width >= 8;

    var prRew = Game.War._preview.previewCourtCommand(ctx.world, st, ctx.pid, { type: 'REWARD', ministerId: m0.id, mode: 'gift' }, ctx.CT);
    var prPun = Game.War._preview.previewCourtCommand(ctx.world, st, ctx.pid, { type: 'PUNISH', ministerId: m0.id, includeClan: false }, ctx.CT);
    var previewOk = prRew.ok && prPun.ok &&
      Boolean(prRew.rebelPreview && prRew.rebelPreview.rebelDirection === 'down') &&
      Boolean(prPun.rebelPreview && prPun.rebelPreview.rebelDirection === 'up') &&
      !H.hasAnyTruthLeak(prRew) && !H.hasAnyTruthLeak(prPun);

    return {
      pass: Boolean(allContainTrue && zeroLeak && narrowedOk && previewOk),
      detail: 'contain=' + allContainTrue + ' leak=' + zeroLeak + ' narrow=' + narrowedOk + ' preview=' + previewOk
    };
  }

  function runTest75WarSummariesAndLegacySave() {
    var ctx = H.boot('ROUND_C_SUMMARY_75');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var foe = ids[1];
    var st = Game.Serialize.deepClone(ctx.state);
    var dCtx = H.makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
    Game.Diplomacy.createWarRecord(dCtx, pid, foe, '戰報測試', false, ctx.W);
    var war = Game.War._util.activeWar(st, pid, foe);
    war.startAbsMonth = st.absMonth - 5;
    Game.Exp4b15c._warLoot.recordWarCasualties(st, pid, 420, foe, 680);
    var foeNode = Game.War._util.ownedNodes(st, foe)[0];
    Game.War._conquest.captureNode(dCtx, foeNode, pid, ctx.W, { preGarrison: 900 });
    if (st.war.pendingLootCards.length > 0) {
      Game.Exp4b15c._warLoot.evalResolveBattleLoot(ctx.world, st, pid, { cardId: st.war.pendingLootCards[0].id, mode: 'pacify' }, ctx.T, ctx.W).apply();
    }
    var stillWar = Game.War._util.activeWar(st, pid, foe);
    if (stillWar) {
      Game.Exp4b15c._peace.executePeaceSettlement(dCtx, pid, foe, stillWar, { termType: 'WHITE_PEACE', direction: 'none', summary: '單純停戰' }, ctx.B, ctx.T, ctx.W);
    }
    var pSums = st.perception.warSummaries || [];
    var s0 = pSums[pSums.length - 1];
    var summaryOk = Boolean(s0 && s0.durationMonths >= 5 && s0.ownCasualties === 420 && s0.enemyCasualtiesEst === 680 &&
      s0.citiesGained.length >= 1 && s0.lootFood > 0 && !H.hasAnyTruthLeak(pSums));

    var legacyOk = H.withMemDriver(function (store) {
      Game.Session.generateWorld('ROUND_C_LEGACY_75');
      var p = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(p);
      var env = JSON.parse(store[Game.Storage.DEFAULT_SAVE_KEY]);
      var ds = env.payload.dynamicState;
      delete ds.war.peaceProposalCooldowns;
      delete ds.war.pendingLootCards;
      delete ds.war.warSummaries;
      delete ds.perception.warSummaries;
      Game.Storage.saveState(env.payload);
      if (!Game.Session.loadExistingSave().ok) { return false; }
      var m;
      for (m = 0; m < 12; m += 1) {
        if (!Game.Session.advanceOneMonth().ok) { return false; }
      }
      var ops = Game.Session.getStateOpsView();
      return Boolean(ops && Array.isArray(ops.pendingLootCards) && Array.isArray(ops.warSummaries));
    });

    return {
      pass: Boolean(summaryOk && legacyOk),
      detail: 'summary=' + summaryOk + ' legacy=' + legacyOk
    };
  }

  globalScope.GameTestPhase4b15RoundC.runTest73GeneralSuitabilityAndTruthIso = runTest73GeneralSuitabilityAndTruthIso;
  globalScope.GameTestPhase4b15RoundC.runTest74RebelIntervalAndRewardPreview = runTest74RebelIntervalAndRewardPreview;
  globalScope.GameTestPhase4b15RoundC.runTest75WarSummariesAndLegacySave = runTest75WarSummariesAndLegacySave;
})(window);
