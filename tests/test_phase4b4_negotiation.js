/**
 * tests/test_phase4b4_negotiation.js
 * 4B-4 談判與統計自動化測試 84～86：
 * - 測試 84（B1–B3, B5–B6）：三場合（勒索／議和／結盟）、五行動、耐心歸零破裂、估計區間隨使者／情報收窄且隔離真值、台詞多樣性、NEGOTIATION_TURN
 * - 測試 85（B4, C-1）：虛張聲勢成功與識破扣信雙分支、既有 C-1 PEACE proposal 3 個月逾期規則仍有效
 * - 測試 86（A4）：三種亂世程度（太平／標準／亂世）10 年統計門檻與最大存檔檢查
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;
  var H = globalScope.GameTestPhase4b4Pressure._helpers;

  function runTest84NegotiationEngine() {
    var ctx = H.boot('NEG_TEST_84', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var ai1 = ids[1];
    var ai2 = ids[2];

    // 1. 議和談判 + 耐心歸零破裂 + NEGOTIATION_TURN 停快轉
    var stP = Game.Serialize.deepClone(ctx.state);
    var dCtx = H.makeDipCtx(ctx.world, stP, pid, ctx.B, ctx.T);
    Game.Diplomacy.createWarRecord(dCtx, ai1, pid, '談判測試', false, ctx.W);
    var sEv = Game.Diplomacy.evalDiplomacy(ctx.world, stP, pid, { type: 'START_NEGOTIATION', kind: 'PEACE', targetCountryId: ai1 }, ctx.B, ctx.T, ctx.W);
    if (sEv.ok) { sEv.apply(dCtx); }
    var negView1 = Game.Negotiation._view.buildNegotiationView(ctx.world, stP, pid);
    var viewSafe = Boolean(negView1 && negView1.hasActive && !H.hasAnyTruthLeak(negView1) && negView1.patienceEst.width >= 10);

    // 談判期間推進回合觸發 NEGOTIATION_TURN
    var stopStep = Game.Turn.stepOneMonth(ctx.world, stP, pid, ctx.B, ctx.T, { isFastForward: true, suppressRandomEvents: true });
    var negStopOk = stopStep.stopReasons.some(function (r) { return r.code === ctx.T.STOP_REASON_CODES.NEGOTIATION_TURN; });

    // 強硬消耗耐心直到歸零必破裂
    stP.war.negotiation.active.truth.patience = 20;
    var fEv = Game.Diplomacy.evalDiplomacy(ctx.world, stP, pid, { type: 'NEGOTIATION_ACTION', action: 'FIRM' }, ctx.B, ctx.T, ctx.W);
    if (fEv.ok) { fEv.apply(dCtx); }
    var patienceZeroBreaks = stP.war.negotiation.active.status === 'broken';

    // 2. 估計區間隨使者能力與情報品質收窄，且必含真值
    var stN = Game.Serialize.deepClone(ctx.state);
    stN.war.negotiation.active = {
      id: 'NEG_W_84', kind: 'PEACE', status: 'active', round: 1,
      aiCountryId: ai1, aiName: '齊', envoyName: '甲', envoyTitle: '大夫', termSummary: '停戰', termValue: 45,
      truth: { patience: 40, maxPatience: 60, bottomLine: 50, maxRounds: 3, powerRatio: 1.0, envoyAbility: 35, intelQuality: 0.1, personality: '老成持重' },
      history: [], lastAiLine: ''
    };
    var wideView = Game.Negotiation._view.buildNegotiationView(ctx.world, stN, pid);
    stN.war.negotiation.active.truth.envoyAbility = 95;
    stN.war.negotiation.active.truth.intelQuality = 0.90;
    var narrowView = Game.Negotiation._view.buildNegotiationView(ctx.world, stN, pid);
    var truePct = Math.round((40 / 60) * 100);
    var intervalOk = narrowView.patienceEst.width < wideView.patienceEst.width &&
      wideView.patienceEst.lowPct <= truePct && truePct <= wideView.patienceEst.highPct &&
      narrowView.patienceEst.lowPct <= truePct && truePct <= narrowView.patienceEst.highPct;

    // 3. 結盟談判 + 拖延＋利誘＋讓步成交 + 台詞多樣性
    var stA = Game.Serialize.deepClone(ctx.state);
    stA.alliances = [];
    stA.countries[pid].treasury = 400;
    stA.countries[pid].foodStock = 15000;
    var aCtx = H.makeDipCtx(ctx.world, stA, pid, ctx.B, ctx.T);
    var saEv = Game.Diplomacy.evalDiplomacy(ctx.world, stA, pid, { type: 'START_NEGOTIATION', kind: 'ALLIANCE', targetCountryId: ai2 }, ctx.B, ctx.T, ctx.W);
    if (saEv.ok) { saEv.apply(aCtx); }
    var linesSet = {};
    linesSet[stA.war.negotiation.active.lastAiLine] = true;
    ['STALL', 'BRIBE', 'CONCEDE', 'CONCEDE'].forEach(function (act) {
      if (stA.war.negotiation.active.status !== 'active') { return; }
      var ae = Game.Diplomacy.evalDiplomacy(ctx.world, stA, pid, { type: 'NEGOTIATION_ACTION', action: act }, ctx.B, ctx.T, ctx.W);
      if (ae.ok) {
        ae.apply(aCtx);
        linesSet[stA.war.negotiation.active.lastAiLine] = true;
      }
    });
    var allyDealOk = stA.war.negotiation.active.status === 'deal' && Boolean(Game.War._util.allianceBetween(stA, pid, ai2));
    var linesVaried = Object.keys(linesSet).length >= 3;

    return {
      pass: Boolean(viewSafe && negStopOk && patienceZeroBreaks && intervalOk && allyDealOk && linesVaried),
      detail: 'safe=' + viewSafe + ' stop=' + negStopOk + ' pat0=' + patienceZeroBreaks +
        ' int=' + intervalOk + ' ally=' + allyDealOk + ' lines=' + Object.keys(linesSet).length
    };
  }

  function runTest85BluffAndPeaceExpire() {
    var ctx = H.boot('NEG_BLUFF_85', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var ai = ids[1];

    // 1. 虛張聲勢（玩家兵力遠弱於 AI，選 THREATEN）：測試多組回合／種子以驗證「成功」與「被識破扣信」雙分支
    var sawBluffOk = false;
    var sawBluffFail = false;
    var k;
    for (k = 1; k <= 30 && (!sawBluffOk || !sawBluffFail); k += 1) {
      var st = Game.Serialize.deepClone(ctx.state);
      st.alliances = [];
      st.countries[pid].troops = 1200;
      st.countries[ai].troops = 3200;
      st.countries[pid].credit = 80;
      var dCtx = H.makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
      Game.Diplomacy.createWarRecord(dCtx, ai, pid, '虛張聲勢測試', false, ctx.W);
      var sEv = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'START_NEGOTIATION', kind: 'PEACE', targetCountryId: ai }, ctx.B, ctx.T, ctx.W);
      if (sEv.ok) { sEv.apply(dCtx); }
      st.war.negotiation.active.id = 'NEG_BLUFF_' + k;
      st.war.negotiation.active.truth.envoyAbility = k % 2 === 0 ? 92 : 35;
      var bottomBefore = st.war.negotiation.active.truth.bottomLine;
      var tEv = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'NEGOTIATION_ACTION', action: 'THREATEN' }, ctx.B, ctx.T, ctx.W);
      if (tEv.ok) { tEv.apply(dCtx); }
      var act = st.war.negotiation.active;
      if (act.status === 'broken' && st.countries[pid].credit < 80) {
        sawBluffFail = true;
      } else if (act.status === 'active' && act.truth.bottomLine < bottomBefore) {
        sawBluffOk = true;
      }
    }

    // 2. 既有 C-1 PEACE proposal 3 個月逾期規則仍然有效
    var stC1 = Game.Serialize.deepClone(ctx.state);
    var cCtx = H.makeDipCtx(ctx.world, stC1, pid, ctx.B, ctx.T);
    Game.Diplomacy.createWarRecord(cCtx, ai, pid, 'C1逾期測試', false, ctx.W);
    stC1.war.proposals.push({
      id: 'PR_C1_85', kind: 'PEACE', fromCountryId: ai, toCountryId: pid,
      warId: stC1.war.wars[0].id, termType: 'WHITE_PEACE', termSummary: '單純停戰',
      createdAbsMonth: stC1.absMonth, expireAbsMonth: stC1.absMonth + 3, status: 'pending'
    });
    var m;
    for (m = 0; m < 4; m += 1) {
      stC1 = Game.Turn.stepOneMonth(ctx.world, stC1, pid, ctx.B, ctx.T, { suppressRandomEvents: true }).nextState;
    }
    var prAfter = stC1.war.proposals.filter(function (p) { return p.id === 'PR_C1_85'; })[0];
    var c1ExpireOk = Boolean(prAfter && prAfter.status === 'expired' && Game.War._util.activeWar(stC1, ai, pid));

    return {
      pass: Boolean(sawBluffOk && sawBluffFail && c1ExpireOk),
      detail: 'bluffOk=' + sawBluffOk + ' bluffFail=' + sawBluffFail + ' c1Exp=' + c1ExpireOk
    };
  }

  function simulateDifficultyStats(diff, seedCount, months) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var PC = Game.Pressure.DEFAULT_CONST;
    var massings = 0;
    var ultimatums = 0;
    var playerWars = 0;
    var survived = 0;
    var maxBytes = 0;
    var capExceeded = false;
    var maxCap = PC.DIFFICULTY_PROFILES[diff].maxConcurrentPlayerWars;

    var s;
    for (s = 0; s < seedCount; s += 1) {
      var world = Game.WorldGen.generatePlayableWorld('DIFF_STAT_' + (s + 1), B).world;
      var majors = Object.keys(world.truth.countries).sort();
      var pid = majors[s % majors.length];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
      var st = Game.Turn.initDynamicState(world, pid, B, T, { difficulty: diff });
      var seenMass = {};
      var seenUlt = {};
      var m;
      for (m = 0; m < months; m += 1) {
        var r = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache, isFastForward: true, consecutiveMonths: (m % 12) + 1 });
        if (!r.ok) { break; }
        st = r.nextState;
        if (st.war && st.war.pressure) {
          st.war.pressure.massings.forEach(function (ms) {
            if (!seenMass[ms.id] && ms.stopAlerted) { seenMass[ms.id] = true; massings += 1; }
          });
          st.war.pressure.ultimatums.forEach(function (ul) {
            if (!seenUlt[ul.id]) { seenUlt[ul.id] = true; ultimatums += 1; }
          });
        }
        r.monthEvents.forEach(function (ev) {
          if (ev.type === T.EVENT_TYPES.WAR_DECLARED && ev.secondaryCountryId === pid) { playerWars += 1; }
        });
        var activeMassUlts = (st.war && st.war.pressure)
          ? (st.war.pressure.massings.filter(function (x) { return x.status === 'massing' && x.targetCid === pid; }).length +
             st.war.pressure.ultimatums.filter(function (x) { return (x.status === 'pending' || x.status === 'negotiating') && x.toCountryId === pid; }).length)
          : 0;
        if (activeMassUlts > maxCap) { capExceeded = true; }
      }
      if (!st.war.playerFallen) { survived += 1; }
      var bytes = Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(st));
      if (bytes > maxBytes) { maxBytes = bytes; }
    }
    var dec = seedCount * (months / 120);
    return {
      difficulty: diff,
      massingsPerDecade: Number((massings / dec).toFixed(2)),
      ultimatumsPerDecade: Number((ultimatums / dec).toFixed(2)),
      warsOnPlayerPerDecade: Number((playerWars / dec).toFixed(2)),
      survivalRate: Number((survived / seedCount).toFixed(3)),
      maxSaveBytes: maxBytes,
      capExceeded: capExceeded
    };
  }

  function runTest86DifficultyStats() {
    var PC = Game.Pressure.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var pStat = simulateDifficultyStats('peaceful', PC.TEST86_SEEDS, PC.TEST86_MONTHS);
    var sStat = simulateDifficultyStats('standard', PC.TEST86_SEEDS, PC.TEST86_MONTHS);
    var cStat = simulateDifficultyStats('chaotic', PC.TEST86_SEEDS, PC.TEST86_MONTHS);

    var peaceOk = pStat.massingsPerDecade <= PC.TEST86_PEACE_MASSING_MAX &&
      pStat.survivalRate >= PC.TEST86_PEACE_SURVIVAL_MIN;
    var stdOk = sStat.massingsPerDecade >= PC.TEST86_STD_MASSING_MIN && sStat.massingsPerDecade <= PC.TEST86_STD_MASSING_MAX &&
      sStat.ultimatumsPerDecade >= PC.TEST86_STD_ULTIMATUM_MIN && sStat.ultimatumsPerDecade <= PC.TEST86_STD_ULTIMATUM_MAX &&
      sStat.warsOnPlayerPerDecade >= PC.TEST86_STD_WARS_MIN && sStat.warsOnPlayerPerDecade <= PC.TEST86_STD_WARS_MAX &&
      sStat.survivalRate >= PC.TEST86_STD_SURVIVAL_MIN && sStat.survivalRate <= PC.TEST86_STD_SURVIVAL_MAX;
    var chaosOk = cStat.massingsPerDecade >= PC.TEST86_CHAOS_MASSING_MIN && cStat.massingsPerDecade <= PC.TEST86_CHAOS_MASSING_MAX &&
      cStat.ultimatumsPerDecade >= PC.TEST86_CHAOS_ULTIMATUM_MIN && cStat.ultimatumsPerDecade <= PC.TEST86_CHAOS_ULTIMATUM_MAX &&
      cStat.warsOnPlayerPerDecade >= PC.TEST86_CHAOS_WARS_MIN && cStat.warsOnPlayerPerDecade <= PC.TEST86_CHAOS_WARS_MAX &&
      cStat.survivalRate >= PC.TEST86_CHAOS_SURVIVAL_MIN && cStat.survivalRate <= PC.TEST86_CHAOS_SURVIVAL_MAX;
    var monotonicOk = pStat.massingsPerDecade < sStat.massingsPerDecade && sStat.massingsPerDecade < cStat.massingsPerDecade &&
      pStat.ultimatumsPerDecade < sStat.ultimatumsPerDecade && sStat.ultimatumsPerDecade < cStat.ultimatumsPerDecade &&
      pStat.warsOnPlayerPerDecade < sStat.warsOnPlayerPerDecade && sStat.warsOnPlayerPerDecade < cStat.warsOnPlayerPerDecade &&
      pStat.survivalRate > sStat.survivalRate && sStat.survivalRate > cStat.survivalRate;
    var saveOk = Math.max(pStat.maxSaveBytes, sStat.maxSaveBytes, cStat.maxSaveBytes) <= CT.MAX_SAVE_BYTES_TARGET;

    return {
      pass: Boolean(peaceOk && stdOk && chaosOk && monotonicOk && saveOk && !pStat.capExceeded && !sStat.capExceeded && !cStat.capExceeded),
      peaceful: pStat,
      standard: sStat,
      chaotic: cStat,
      detail: 'P=' + pStat.massingsPerDecade + '/' + pStat.ultimatumsPerDecade + '/' + pStat.warsOnPlayerPerDecade + '/' + pStat.survivalRate +
        ' S=' + sStat.massingsPerDecade + '/' + sStat.ultimatumsPerDecade + '/' + sStat.warsOnPlayerPerDecade + '/' + sStat.survivalRate +
        ' C=' + cStat.massingsPerDecade + '/' + cStat.ultimatumsPerDecade + '/' + cStat.warsOnPlayerPerDecade + '/' + cStat.survivalRate
    };
  }

  globalScope.GameTestPhase4b4Negotiation = {
    runTest84NegotiationEngine: runTest84NegotiationEngine,
    runTest85BluffAndPeaceExpire: runTest85BluffAndPeaceExpire,
    runTest86DifficultyStats: runTest86DifficultyStats,
    simulateDifficultyStats: simulateDifficultyStats
  };
})(window);
