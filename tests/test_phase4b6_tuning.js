/**
 * tests/test_phase4b6_tuning.js
 * 4B-6「體感加強與數值調整」自動化測試 95～98：
 * - 測試 95（D-079/080）：會盟受邀機率依距離與國力調整、標準首次會盟落於 24–48 月、壓迫／會盟難度常數嚴格單調
 * - 測試 96（D-081）：玩家賞罰獨立倍率生效、預覽與實效一致、AI 朝廷維持原值不變
 * - 測試 97（D-081）：賞罰後即時回饋（忠誠／怨氣感知描述、叛心區間前後對照、依個性挑選台詞、零真相鍵與真相詞外洩）
 * - 測試 98（D-080）：歲貢與盟約防疊加失控（活躍盟約 ≤ 上限、單一納貢國同時至多 1 筆歲貢盟約、單次歲貢受府庫／存糧比例上限約束）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function boot(seed, difficulty) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var PC = Game.Pressure.DEFAULT_CONST;
    var SC = Game.Summit.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T, { difficulty: difficulty || 'standard' });
    return { world: world, pid: pid, state: state, B: B, T: T, W: W, CT: CT, PC: PC, SC: SC };
  }

  function hasAnyTruthLeak(obj) {
    var CT = Game.Court.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var PC = Game.Pressure.DEFAULT_CONST;
    var SC = Game.Summit.DEFAULT_CONST;
    var CD = Game.CourtDebate.DEFAULT_CONST;
    var raw = JSON.stringify(obj || {});
    var forbidden = ['奸臣', '間諜', '細作', '外忠內奸', '真人才', '騙子', 'flatterer', 'loyal_blunt'];
    var hasForb = forbidden.some(function (w) { return raw.indexOf(w) !== -1; });
    return Boolean(
      hasForb ||
      Game.Balance._public.scanObjectForTruthLeaks(obj, []) ||
      Game.Turn._validate.scanCourtKeys(obj, CT.COURT_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, W.WAR_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, EC.MEMORIAL_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, PC.PRESSURE_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, SC.SUMMIT_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, CD.DEBATE_TRUTH_ONLY_KEYS)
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

  function runTest95InviteAndFirstSummit() {
    var ctx = boot('TUNE4B6_95_INV', 'standard');
    var u = Game.War._util;
    var st = Game.Serialize.deepClone(ctx.state);
    var ids = u.activeIds(ctx.world, st).filter(function (x) { return x !== ctx.pid; });

    // 1. 依距離與國力比較玩家受邀機率（鄰國／中大國高、偏遠小國低）
    var borderCid = null;
    var farCid = null;
    var maxDist = -1;
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var bp = Game.Pressure._covet.findBorderPair(ctx.world, st, ids[i], ctx.pid, ctx.B);
      if (bp.bordering && !borderCid) { borderCid = ids[i]; }
      if (!bp.bordering && bp.distMonths > maxDist) { maxDist = bp.distMonths; farCid = ids[i]; }
    }
    var rankedStrong = [{ cid: ctx.pid, score: 999 }].concat(ids.map(function (c, idx) { return { cid: c, score: 500 - idx * 10 }; }));
    var rankedWeak = ids.map(function (c, idx) { return { cid: c, score: 500 - idx * 10 }; }).concat([{ cid: ctx.pid, score: 10 }]);

    var probBorderStrong = Game.Summit._engine.computePlayerInviteProb(ctx.world, st, borderCid || ids[0], ctx.pid, rankedStrong);
    var stSmall = Game.Serialize.deepClone(st);
    var pNodes = u.ownedNodes(stSmall, ctx.pid);
    for (i = 1; i < pNodes.length; i += 1) {
      if (stSmall.nodeTypes[pNodes[i]] !== '都') { stSmall.nodeOwners[pNodes[i]] = ids[0]; }
    }
    var probBorderSmall = Game.Summit._engine.computePlayerInviteProb(ctx.world, stSmall, borderCid || ids[0], ctx.pid, rankedWeak);
    var probFarStrong = Game.Summit._engine.computePlayerInviteProb(ctx.world, st, farCid || ids[ids.length - 1], ctx.pid, rankedStrong);
    var probFarSmall = Game.Summit._engine.computePlayerInviteProb(ctx.world, stSmall, farCid || ids[ids.length - 1], ctx.pid, rankedWeak);

    var distPowerOk = probBorderStrong >= 0.90 &&
      probBorderSmall > probFarSmall &&
      probFarStrong > probFarSmall &&
      probFarSmall <= 0.65;

    // 2. 標準難度 6 種子首次會盟皆落於第 24–48 月
    var firstMonths = [];
    var s;
    for (s = 0; s < 6; s += 1) {
      var w = Game.WorldGen.generatePlayableWorld('TUNE4B6_95_S_' + (s + 1), ctx.B).world;
      var pid = Object.keys(w.truth.countries).sort()[s % Object.keys(w.truth.countries).length];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, ctx.B);
      var stS = Game.Turn.initDynamicState(w, pid, ctx.B, ctx.T, { difficulty: 'standard' });
      var firstM = null;
      var m;
      for (m = 0; m < 60; m += 1) {
        var r = Game.Turn.stepOneMonth(w, stS, pid, ctx.B, ctx.T, { travelCache: cache, isFastForward: true, consecutiveMonths: (m % 12) + 1 });
        if (!r.ok) { break; }
        stS = r.nextState;
        if (firstM === null && stS.war.summit && stS.war.summit.stats.totalSummits > 0) { firstM = m + 1; break; }
      }
      firstMonths.push(firstM);
    }
    var firstInRange = firstMonths.every(function (fm) { return typeof fm === 'number' && fm >= 24 && fm <= 48; });

    // 3. 背盟基礎機率與壓迫常數嚴格單調（太平 < 標準 < 亂世）
    var bd = ctx.SC.SUMMIT_BETRAY_BASE_BY_DIFFICULTY;
    var dp = ctx.PC.DIFFICULTY_PROFILES;
    var constMonoOk = Boolean(
      bd && bd.peaceful < bd.standard && bd.standard < bd.chaotic &&
      dp.peaceful.covetThreshold > dp.standard.covetThreshold && dp.standard.covetThreshold > dp.chaotic.covetThreshold &&
      dp.peaceful.maxConcurrentPlayerWars < dp.standard.maxConcurrentPlayerWars && dp.standard.maxConcurrentPlayerWars < dp.chaotic.maxConcurrentPlayerWars
    );

    return {
      pass: Boolean(distPowerOk && firstInRange && constMonoOk),
      detail: 'prob(bS/bW/fS/fW)=' + probBorderStrong.toFixed(2) + '/' + probBorderSmall.toFixed(2) + '/' +
        probFarStrong.toFixed(2) + '/' + probFarSmall.toFixed(2) + ' firstM=' + JSON.stringify(firstMonths) + ' mono=' + constMonoOk
    };
  }

  function runTest96RewardPunishMultAi() {
    var ctx = boot('TUNE4B6_96_RP', 'standard');
    var CT = ctx.CT;

    // 1. 倍率常數合理（1.5–2.2）且對應玩家賞罰常數
    var multOk = CT.PLAYER_REWARD_LOYALTY_MULT >= 1.5 && CT.PLAYER_REWARD_LOYALTY_MULT <= 2.2 &&
      CT.PLAYER_REWARD_GRIEVANCE_MULT >= 1.5 && CT.PLAYER_REWARD_GRIEVANCE_MULT <= 2.2 &&
      CT.PLAYER_PUNISH_LOYALTY_MULT >= 1.5 && CT.PLAYER_PUNISH_LOYALTY_MULT <= 2.2 &&
      CT.PLAYER_PUNISH_GRIEVANCE_MULT >= 1.5 && CT.PLAYER_PUNISH_GRIEVANCE_MULT <= 2.2 &&
      CT.CMD_REWARD_GIFT_LOYALTY === Math.round(CT.AI_REWARD_GIFT_LOYALTY * CT.PLAYER_REWARD_LOYALTY_MULT) &&
      CT.CMD_REWARD_GIFT_GRIEVANCE === Math.round(CT.AI_REWARD_GIFT_GRIEVANCE * CT.PLAYER_REWARD_GRIEVANCE_MULT) &&
      CT.AI_REWARD_GIFT_LOYALTY === 8 && CT.AI_REWARD_GIFT_GRIEVANCE === -10;

    // 2. 玩家賞賜／處罰實際變動與預覽一致
    var st = Game.Serialize.deepClone(ctx.state);
    var m0 = st.court.countries[ctx.pid].ministers.filter(function (x) { return x.status === 'active'; })[0];
    m0.loyalty = 42; m0.grievance = 46; m0.ambition = 58; m0.troopShare = 20; m0.coupLockUntilAbsMonth = null;
    m0.rebelPressure = Game.Court._rebel.computeRebelPressure(m0, CT);

    var prRew = Game.War._preview.previewCourtCommand(ctx.world, st, ctx.pid, { type: 'REWARD', ministerId: m0.id, mode: 'gift' }, CT);
    var stRew = Game.Serialize.deepClone(st);
    var exRew = Game.Court._commands.executePlayerCommand(stRew, ctx.world, ctx.pid, { type: 'REWARD', ministerId: m0.id, mode: 'gift' }, CT);
    var rcRew = Game.War._preview.buildReceipt(st, stRew, ctx.pid, { type: 'REWARD', ministerId: m0.id, mode: 'gift' }, exRew.message, ctx.world);
    var mRew = stRew.court.countries[ctx.pid].ministers.filter(function (x) { return x.id === m0.id; })[0];

    var prPun = Game.War._preview.previewCourtCommand(ctx.world, st, ctx.pid, { type: 'PUNISH', ministerId: m0.id, includeClan: false }, CT);
    var stPun = Game.Serialize.deepClone(st);
    var exPun = Game.Court._commands.executePlayerCommand(stPun, ctx.world, ctx.pid, { type: 'PUNISH', ministerId: m0.id, includeClan: false }, CT);
    var rcPun = Game.War._preview.buildReceipt(st, stPun, ctx.pid, { type: 'PUNISH', ministerId: m0.id, includeClan: false }, exPun.message, ctx.world);
    var mPun = stPun.court.countries[ctx.pid].ministers.filter(function (x) { return x.id === m0.id; })[0];

    var playerEffectOk = exRew.ok && exPun.ok &&
      (mRew.loyalty - m0.loyalty) === CT.CMD_REWARD_GIFT_LOYALTY &&
      (mRew.grievance - m0.grievance) === CT.CMD_REWARD_GIFT_GRIEVANCE &&
      (mPun.loyalty - m0.loyalty) === CT.CMD_PUNISH_LOYALTY &&
      (mPun.grievance - m0.grievance) === CT.CMD_PUNISH_GRIEVANCE &&
      (mPun.ambition - m0.ambition) === CT.CMD_PUNISH_AMBITION;

    var previewParityOk = Boolean(
      prRew.ok && prRew.rebelPreview && rcRew.perceivedFeedback &&
      prRew.rebelPreview.rebelDirection === 'down' &&
      rcRew.perceivedFeedback.rebelAfterHigh <= rcRew.perceivedFeedback.rebelBeforeHigh &&
      Math.abs(prRew.rebelPreview.rebelAfterLow - rcRew.perceivedFeedback.rebelAfterLow) <= 5 &&
      Math.abs(prRew.rebelPreview.rebelAfterHigh - rcRew.perceivedFeedback.rebelAfterHigh) <= 5 &&
      prPun.ok && prPun.rebelPreview && rcPun.perceivedFeedback &&
      prPun.rebelPreview.rebelDirection === 'up' &&
      rcPun.perceivedFeedback.rebelAfterHigh >= rcPun.perceivedFeedback.rebelBeforeHigh &&
      Math.abs(prPun.rebelPreview.rebelAfterLow - rcPun.perceivedFeedback.rebelAfterLow) <= 5 &&
      Math.abs(prPun.rebelPreview.rebelAfterHigh - rcPun.perceivedFeedback.rebelAfterHigh) <= 5
    );

    // 3. AI 朝廷沿用原數值（+8 / -10），不受玩家倍率影響
    var stAi = Game.Serialize.deepClone(ctx.state);
    var aiCid = Object.keys(ctx.world.truth.countries).sort().filter(function (x) { return x !== ctx.pid; })[0];
    var aiCc = stAi.court.countries[aiCid];
    aiCc.ruler.isPuppet = false;
    var aiM = aiCc.ministers.filter(function (x) { return x.status === 'active'; })[0];
    aiM.loyalty = 40; aiM.grievance = 65; aiM.troopShare = 5; aiM.rebelPressure = 30;
    var aiCT = Game.Serialize.deepClone(CT);
    aiCT.AI_ACTION_PROB = 1.0;
    var aiStep = Game.Court.stepCourtsMonth({
      state: stAi, world: ctx.world, playerCountryId: ctx.pid,
      settledYear: stAi.year, settledMonth: stAi.month, settledAbsMonth: stAi.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(ctx.world, ctx.pid, ctx.B),
      seqRef: { value: stAi.nextEventSeq }, monthRng: Game.RNG.createRng('AI_COURT_96'),
      baseMonthEvents: [], B: ctx.B, T: ctx.T, CT: aiCT, suppressRandom: false
    });
    var aiUnchangedOk = Boolean(aiStep) && aiM.loyalty === 48 && aiM.grievance === 55;

    return {
      pass: Boolean(multOk && playerEffectOk && previewParityOk && aiUnchangedOk),
      detail: 'mult=' + multOk + ' eff=' + playerEffectOk + ' parity=' + previewParityOk + ' ai=' + aiUnchangedOk +
        ' aiLoy=' + aiM.loyalty + ' aiGrv=' + aiM.grievance
    };
  }

  function runTest97RewardPunishFeedbackAndQuotes() {
    var ctx = boot('TUNE4B6_97_FB', 'standard');
    var CT = ctx.CT;
    var tplData = Game.CourtDebate._templates.DATA.REWARD_PUNISH_REACTIONS;

    function testCase(setupFn, cmd) {
      var st = Game.Serialize.deepClone(ctx.state);
      var m = st.court.countries[ctx.pid].ministers.filter(function (x) { return x.status === 'active'; })[0];
      m.coupLockUntilAbsMonth = null;
      setupFn(m);
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
      var stAfter = Game.Serialize.deepClone(st);
      var ex = Game.Court._commands.executePlayerCommand(stAfter, ctx.world, ctx.pid, {
        type: cmd.type, ministerId: m.id, mode: cmd.mode, includeClan: cmd.includeClan
      }, CT);
      var rc = Game.War._preview.buildReceipt(st, stAfter, ctx.pid, {
        type: cmd.type, ministerId: m.id, mode: cmd.mode, includeClan: cmd.includeClan
      }, ex.message, ctx.world);
      return { ex: ex, rc: rc };
    }

    var rLoyal = testCase(function (m) { m.trueArchetype = 'LOYAL_UPRIGHT'; m.loyalty = 75; m.grievance = 10; m.integrity = 85; m.ambition = 15; }, { type: 'REWARD', mode: 'gift' });
    var rFlat = testCase(function (m) { m.trueArchetype = 'GREEDY_VILLAIN'; m.loyalty = 45; m.grievance = 15; m.integrity = 18; m.ambition = 45; }, { type: 'REWARD', mode: 'gift' });
    var rCold = testCase(function (m) { m.trueArchetype = 'AMBITIOUS_POWER'; m.loyalty = 30; m.grievance = 55; m.integrity = 35; m.ambition = 75; }, { type: 'REWARD', mode: 'gift' });
    var pFear = testCase(function (m) { m.trueArchetype = 'GREEDY_VILLAIN'; m.loyalty = 50; m.grievance = 10; m.integrity = 20; m.ambition = 30; }, { type: 'PUNISH', includeClan: false });
    var pResent = testCase(function (m) { m.trueArchetype = 'AMBITIOUS_POWER'; m.loyalty = 45; m.grievance = 40; m.integrity = 35; m.ambition = 80; }, { type: 'PUNISH', includeClan: false });

    var quotesOk = tplData.reward_loyal.indexOf(rLoyal.rc.reaction.quote) !== -1 &&
      tplData.reward_flatterer.indexOf(rFlat.rc.reaction.quote) !== -1 &&
      tplData.reward_disgruntled.indexOf(rCold.rc.reaction.quote) !== -1 &&
      tplData.punish_fearful.indexOf(pFear.rc.reaction.quote) !== -1 &&
      tplData.punish_resentful.indexOf(pResent.rc.reaction.quote) !== -1;

    var allReceipts = [rLoyal.rc, rFlat.rc, rCold.rc, pFear.rc, pResent.rc];
    var fieldsOk = allReceipts.every(function (rc) {
      var pf = rc && rc.perceivedFeedback;
      return Boolean(pf && pf.loyaltyChangeText && pf.grievanceChangeText &&
        pf.rebelBeforeText && pf.rebelAfterText && rc.reaction && rc.reaction.quote);
    });
    var noExactDigitsInPerceived = allReceipts.every(function (rc) {
      var pf = rc.perceivedFeedback;
      return !/\d/.test(pf.loyaltyChangeText) && !/\d/.test(pf.grievanceChangeText);
    });
    var zeroLeak = allReceipts.every(function (rc) { return !hasAnyTruthLeak(rc); });

    return {
      pass: Boolean(quotesOk && fieldsOk && noExactDigitsInPerceived && zeroLeak),
      detail: 'quotes=' + quotesOk + ' fields=' + fieldsOk + ' noDigits=' + noExactDigitsInPerceived + ' leak=' + zeroLeak
    };
  }

  function runTest98PactAndTributeStackingCap() {
    var ctx = boot('TUNE4B6_98_CAP', 'standard');
    var st = Game.Serialize.deepClone(ctx.state);
    var ids = Object.keys(ctx.world.truth.countries).sort().filter(function (x) { return x !== ctx.pid; });
    var SC = ctx.SC;
    var dCtx = makeDipCtx(ctx.world, st, ctx.pid, ctx.B, ctx.T);

    // 連續成立 4 份玩家為納貢方的歲貢盟約，驗證上限即時生效且不疊加失控
    var k;
    var exceededActive = false;
    var exceededTrib = false;
    for (k = 0; k < 4; k += 1) {
      var heg = ids[k % ids.length];
      var other = ids[(k + 1) % ids.length];
      var mockSum = { id: 'SUM_CAP_' + k, place: '葵丘' };
      Game.Summit._engine.finalizePactAndRecord(dCtx, mockSum, heg, 'TRIBUTE_TO_HEGEMON', null, [heg, ctx.pid, other], ctx.W);
      var activeCount = st.war.summit.pacts.filter(function (p) { return p.active; }).length;
      var playerTribCount = st.war.summit.pacts.filter(function (p) {
        return p.active && p.clause === 'TRIBUTE_TO_HEGEMON' && p.hegemonId !== ctx.pid && p.memberIds.indexOf(ctx.pid) !== -1;
      }).length;
      if (activeCount > SC.SUMMIT_MAX_ACTIVE_PACTS) { exceededActive = true; }
      if (playerTribCount > SC.SUMMIT_MAX_TRIBUTE_PACTS_PER_PAYER) { exceededTrib = true; }
    }

    // 驗證單次歲貢受府庫／存糧比例上限約束（避免低資源時抽乾）
    st.countries[ctx.pid].treasury = 50;
    st.countries[ctx.pid].foodStock = 1000;
    var actTrib = st.war.summit.pacts.filter(function (p) {
      return p.active && p.clause === 'TRIBUTE_TO_HEGEMON' && p.memberIds.indexOf(ctx.pid) !== -1;
    })[0];
    actTrib.nextTributeAbsMonth = st.absMonth;
    dCtx.settledAbsMonth = st.absMonth;
    Game.Summit._step.stepSummitMonth(dCtx, ctx.W);
    var goldPaid = 50 - st.countries[ctx.pid].treasury;
    var foodPaid = 1000 - st.countries[ctx.pid].foodStock;
    var ratioCapOk = goldPaid <= Math.floor(50 * SC.SUMMIT_TRIBUTE_MAX_GOLD_RATIO) &&
      foodPaid <= Math.floor(1000 * SC.SUMMIT_TRIBUTE_MAX_FOOD_RATIO) &&
      goldPaid > 0 && foodPaid > 0;

    return {
      pass: Boolean(!exceededActive && !exceededTrib && ratioCapOk),
      detail: 'exAct=' + exceededActive + ' exTrib=' + exceededTrib + ' paidG=' + goldPaid + ' paidF=' + foodPaid + ' cap=' + ratioCapOk
    };
  }

  globalScope.GameTestPhase4b6Tuning = {
    runTest95InviteAndFirstSummit: runTest95InviteAndFirstSummit,
    runTest96RewardPunishMultAi: runTest96RewardPunishMultAi,
    runTest97RewardPunishFeedbackAndQuotes: runTest97RewardPunishFeedbackAndQuotes,
    runTest98PactAndTributeStackingCap: runTest98PactAndTributeStackingCap
  };
})(window);
