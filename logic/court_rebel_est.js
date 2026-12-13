/**
 * logic/court_rebel_est.js
 * 4B-1.5 C-5（D-061）官員叛心區間估計、能力評等與賞罰預覽變化：
 * - 叛心估計區間以真值加上 seeded RNG fork 偏移生成，保證 low <= 真值 <= high 且不直接洩漏真值；
 *   耳目／暗訪／已核實奏報／已抵達徵兆越多，區間越窄（仍維持最小寬度防單點外洩）。
 * - 能力評等依公開與情報觀測分級（甲上／甲／乙／丙／丁），零真相鍵外洩。
 * - 賞賜／處罰／削權預覽忠誠與叛心區間的大約變化。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function C15() { return Game.Exp4b15c.DEFAULT_CONST; }

  function countMinisterIntel(state, playerCid, ministerId, arrivedSigns, minister) {
    var invDone = 0;
    var invs = (state && state.court && Array.isArray(state.court.investigations)) ? state.court.investigations : [];
    var i;
    for (i = 0; i < invs.length; i += 1) {
      if (invs[i].countryId === playerCid && invs[i].targetMinisterId === ministerId && invs[i].status === 'completed') {
        invDone += 1;
      }
    }
    var rs = (minister && minister.reportStats) ? minister.reportStats : { correct: 0, wrong: 0 };
    var verified = (rs.correct || 0) + (rs.wrong || 0);
    var signCodes = {};
    (arrivedSigns || []).forEach(function (sg) { if (sg && sg.code) { signCodes[sg.code] = true; } });
    var distinctSigns = Object.keys(signCodes).length;
    return { invDone: invDone, verified: verified, distinctSigns: distinctSigns };
  }

  /**
   * 產出官員叛心估計區間（約 lo～hi%）：必包含真值，耳目越多越窄，絕不輸出真值或 truth-only 鍵。
   */
  function computeRebelRiskEstimate(world, state, playerCid, minister, arrivedSigns, CT) {
    var c15 = C15();
    var truePressure = (minister && typeof minister.rebelPressure === 'number')
      ? minister.rebelPressure
      : (minister && Game.Court && Game.Court._rebel ? Game.Court._rebel.computeRebelPressure(minister, CT || Game.Court.DEFAULT_CONST) : 0);
    var trueVal = Math.round(clamp(truePressure, 0, 100));

    var intel = countMinisterIntel(state, playerCid, minister ? minister.id : '', arrivedSigns, minister);
    var narrow = Math.min(c15.REBEL_EST_INV_NARROW_CAP, intel.invDone * c15.REBEL_EST_INV_NARROW) +
      (intel.verified >= 4 ? c15.REBEL_EST_REPORT_NARROW_HIGH : (intel.verified >= 2 ? c15.REBEL_EST_REPORT_NARROW_LOW : 0)) +
      Math.min(c15.REBEL_EST_SIGN_NARROW_CAP, intel.distinctSigns * c15.REBEL_EST_SIGN_NARROW_PER);
    var halfW = clamp(c15.REBEL_EST_BASE_HALF_WIDTH - narrow, c15.REBEL_EST_MIN_HALF_WIDTH, c15.REBEL_EST_MAX_HALF_WIDTH);
    var span = halfW * 2;

    var seed = (world && world.meta && world.meta.actualSeed) ? world.meta.actualSeed : 'REBEL_EST';
    var bucket = Math.floor(((state && state.absMonth) || 0) / c15.REBEL_EST_REFRESH_MONTHS);
    var rng = Game.RNG.createRng(seed).fork('rebel_est:' + bucket + ':' + playerCid + ':' + (minister ? minister.id : 'x'));
    // 偏移嚴格落於 (0.18, 0.82) 確保中點不等於真值且真值必落於區間內
    var offset = rng.float(0.18, 0.82);
    var rawLo = trueVal - span * offset;
    var rawHi = rawLo + span;
    if (rawLo < 0) { rawLo = 0; rawHi = Math.min(100, span); }
    if (rawHi > 100) { rawHi = 100; rawLo = Math.max(0, 100 - span); }

    var step = c15.REBEL_EST_ROUND_STEP || 5;
    var lo = Math.max(0, Math.floor(rawLo / step) * step);
    var hi = Math.min(100, Math.ceil(rawHi / step) * step);
    if (lo > trueVal) { lo = Math.max(0, Math.floor(trueVal / step) * step); }
    if (hi < trueVal) { hi = Math.min(100, Math.ceil(trueVal / step) * step); }
    if (hi - lo < step * 2) {
      if (hi + step <= 100) { hi += step; }
      else if (lo - step >= 0) { lo -= step; }
    }

    var intelLevel = narrow >= 8 ? '耳目詳密' : (narrow >= 4 ? '略有所聞' : '傳聞粗估');
    return {
      low: lo,
      high: hi,
      width: hi - lo,
      intelLevel: intelLevel,
      text: '約 ' + lo + '～' + hi + '%'
    };
  }

  /**
   * 官員能力評等（甲上／甲／乙／丙／丁）：以 seeded RNG 依情報精度加入雜訊後分級，不洩漏精確數值
   */
  function computeAbilityRating(world, state, playerCid, minister, arrivedSigns) {
    var c15 = C15();
    var intel = countMinisterIntel(state, playerCid, minister ? minister.id : '', arrivedSigns, minister);
    var noiseSpan = intel.invDone > 0 ? 4 : (intel.verified >= 3 ? 7 : 12);
    var seed = (world && world.meta && world.meta.actualSeed) ? world.meta.actualSeed : 'AB_RATE';
    var rng = Game.RNG.createRng(seed).fork('ab_rate:' + playerCid + ':' + (minister ? minister.id : 'x'));
    var baseAb = (minister && typeof minister.ability === 'number') ? minister.ability : 50;
    var obs = clamp(Math.round(baseAb + rng.float(-noiseSpan, noiseSpan)), 0, 100);
    var ths = c15.ABILITY_RATING_THRESHOLDS || [];
    var i;
    for (i = 0; i < ths.length; i += 1) {
      if (obs >= ths[i].min) { return ths[i].label; }
    }
    return '丙';
  }

  /**
   * 賞賜／處罰／削權預覽：計算忠誠與叛心區間的大約變化（僅用常數推導變化量，不洩漏忠誠真值）
   */
  function previewRebelAndLoyaltyChange(world, state, playerCid, minister, cmd, CT) {
    var c15 = C15();
    var ct = CT || Game.Court.DEFAULT_CONST;
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var signs = (state.court && Array.isArray(state.court.signs))
      ? state.court.signs.filter(function (s) { return s.countryId === playerCid && s.ministerId === minister.id && s.arriveAbsMonth <= settledAbs; })
      : [];
    var curEst = computeRebelRiskEstimate(world, state, playerCid, minister, signs, ct);

    var dLoy = 0;
    var dGriev = 0;
    var dAmb = 0;
    var dTroop = 0;
    var dFief = 0;

    if (cmd.type === 'REWARD') {
      if (cmd.mode === 'fief') {
        dLoy = ct.CMD_REWARD_FIEF_LOYALTY;
        dGriev = ct.CMD_REWARD_FIEF_GRIEVANCE;
        dAmb = ct.CMD_REWARD_FIEF_AMBITION;
        dFief = ct.FIEF_NODE_SCORE;
      } else {
        dLoy = ct.CMD_REWARD_GIFT_LOYALTY;
        dGriev = ct.CMD_REWARD_GIFT_GRIEVANCE;
        dAmb = ct.CMD_REWARD_GIFT_AMBITION;
      }
    } else if (cmd.type === 'PUNISH') {
      dLoy = ct.CMD_PUNISH_LOYALTY;
      dGriev = ct.CMD_PUNISH_GRIEVANCE;
      dAmb = ct.CMD_PUNISH_AMBITION;
    } else if (cmd.type === 'STRIP_POWER') {
      dLoy = ct.CMD_STRIP_LOYALTY;
      dGriev = ct.CMD_STRIP_GRIEVANCE;
      dTroop = ct.CMD_STRIP_TROOPS_DELTA;
    }

    var dP = dAmb * ct.REBEL_W_AMBITION +
      dGriev * ct.REBEL_W_GRIEVANCE +
      dTroop * ct.REBEL_W_TROOP +
      dFief * ct.REBEL_W_FIEF -
      dLoy * ct.REBEL_W_LOYALTY;

    var step = c15.REBEL_EST_ROUND_STEP || 5;
    var shift = Math.round(dP / step) * step;
    if (shift === 0 && Math.abs(dP) >= 3) { shift = dP > 0 ? step : -step; }
    var nextLo = clamp(curEst.low + shift, 0, 100);
    var nextHi = clamp(curEst.high + shift, 0, 100);
    if (nextHi - nextLo < step * 2) {
      if (nextHi + step <= 100) { nextHi = Math.min(100, nextLo + Math.max(step * 2, curEst.width)); }
      else { nextLo = Math.max(0, nextHi - Math.max(step * 2, curEst.width)); }
    }

    var loyTxt = dLoy > 0
      ? ('預計大幅上升（約 +' + Math.max(1, dLoy - 2) + '～+' + (dLoy + 2) + '）')
      : (dLoy < 0 ? ('預計顯著下降（約 ' + (dLoy - 2) + '～' + (dLoy + 2) + '）') : '大致持平');
    var grievTxt = dGriev < 0
      ? ('預計怨氣大為緩和（約 ' + (dGriev - 2) + '～' + Math.min(-1, dGriev + 2) + '）')
      : (dGriev > 0 ? ('預計怨氣顯著加深（約 +' + Math.max(1, dGriev - 2) + '～+' + (dGriev + 2) + '）') : '大致持平');
    var dirTxt = dP < -2 ? '下降' : (dP > 2 ? '上升' : '變化有限');

    return {
      loyaltyChangeText: loyTxt,
      grievanceChangeText: grievTxt,
      rebelBefore: curEst,
      rebelAfterLow: nextLo,
      rebelAfterHigh: nextHi,
      rebelAfterText: '約 ' + nextLo + '～' + nextHi + '%',
      rebelDeltaApprox: Math.round(dP),
      rebelDirection: dP < -2 ? 'down' : (dP > 2 ? 'up' : 'flat'),
      rebelTrendLabel: dirTxt
    };
  }

  function describePerceivedLoyaltyDelta(d) {
    if (d >= 10) { return '忠誠似有大幅提升'; }
    if (d >= 4) { return '忠誠似有提升'; }
    if (d > 0) { return '忠誠略見好轉'; }
    if (d === 0) { return '忠誠看似持平'; }
    if (d <= -20) { return '忠誠恐已驟降'; }
    if (d <= -8) { return '忠誠顯見動搖'; }
    return '忠誠略有受損';
  }

  function describePerceivedGrievanceDelta(d) {
    if (d <= -12) { return '怨望似大為消解'; }
    if (d <= -4) { return '怨氣似有緩和'; }
    if (d < 0) { return '怨氣略見平復'; }
    if (d === 0) { return '心境看似無異'; }
    if (d >= 24) { return '怨懟驟生、怒色難掩'; }
    if (d >= 10) { return '怨氣顯著加深'; }
    return '略有不滿';
  }

  function pickRewardPunishCategory(cmdType, bMin, aMin) {
    if (cmdType === 'REWARD') {
      if ((bMin.grievance || 0) >= 45 || (aMin.grievance || 0) >= 35 || (bMin.loyalty || 0) <= 35) {
        return 'reward_disgruntled';
      }
      if (bMin.trueArchetype === 'GREEDY_VILLAIN' || ((bMin.integrity || 50) <= 35 && (bMin.loyalty || 50) <= 55)) {
        return 'reward_flatterer';
      }
      if (bMin.trueArchetype === 'LOYAL_UPRIGHT' || ((bMin.integrity || 50) >= 70 && (bMin.loyalty || 50) >= 65)) {
        return 'reward_loyal';
      }
      return 'reward_neutral';
    }
    if ((bMin.ambition || 0) >= 55 || (aMin.grievance || 0) >= 55 ||
        bMin.trueArchetype === 'AMBITIOUS_POWER' || bMin.trueArchetype === 'FIERCE_GENERAL' || bMin.trueArchetype === 'TWO_FACED') {
      return 'punish_resentful';
    }
    return 'punish_fearful';
  }

  /** 4B-6：賞罰後即時純感知回饋（忠誠／怨氣感知描述、叛心估計區間前後對照、依個性挑選反應台詞，零真相鍵） */
  function buildRewardPunishFeedback(world, beforeState, afterState, cid, cmd, bMin, aMin) {
    var dLoy = (aMin.loyalty || 0) - (bMin.loyalty || 0);
    var dGriev = (aMin.grievance || 0) - (bMin.grievance || 0);
    var CT = Game.Court ? Game.Court.DEFAULT_CONST : null;
    var sB = (beforeState.court && Array.isArray(beforeState.court.signs))
      ? beforeState.court.signs.filter(function (s) { return s.countryId === cid && s.ministerId === bMin.id && s.arriveAbsMonth <= (beforeState.absMonth || 1); }) : [];
    var sA = (afterState.court && Array.isArray(afterState.court.signs))
      ? afterState.court.signs.filter(function (s) { return s.countryId === cid && s.ministerId === aMin.id && s.arriveAbsMonth <= (afterState.absMonth || 1); }) : [];
    var bEst = computeRebelRiskEstimate(world, beforeState, cid, bMin, sB, CT);
    var aEst = computeRebelRiskEstimate(world, afterState, cid, aMin, sA, CT);
    var quote = null;
    if (Game.CourtDebate && Game.CourtDebate._templates && Game.CourtDebate._templates.pickRewardPunishReaction) {
      var cat = pickRewardPunishCategory(cmd.type, bMin, aMin);
      var seed = (world && world.meta && world.meta.actualSeed) ? world.meta.actualSeed : 'RP_REACT';
      var rng = Game.RNG.createRng(seed).fork('rp_react:' + (afterState.absMonth || 1) + ':' + aMin.id + ':' + cmd.type);
      quote = Game.CourtDebate._templates.pickRewardPunishReaction(cat, { minister: aMin.name, title: aMin.title }, rng);
    }
    return {
      loyaltyChangeText: describePerceivedLoyaltyDelta(dLoy),
      grievanceChangeText: describePerceivedGrievanceDelta(dGriev),
      rebelBeforeText: bEst ? bEst.text : null,
      rebelAfterText: aEst ? aEst.text : null,
      rebelBeforeLow: bEst ? bEst.low : null,
      rebelBeforeHigh: bEst ? bEst.high : null,
      rebelAfterLow: aEst ? aEst.low : null,
      rebelAfterHigh: aEst ? aEst.high : null,
      reactionQuote: quote
    };
  }

  Game.Exp4b15c._rebelEst = {
    computeRebelRiskEstimate: computeRebelRiskEstimate,
    computeAbilityRating: computeAbilityRating,
    previewRebelAndLoyaltyChange: previewRebelAndLoyaltyChange,
    buildRewardPunishFeedback: buildRewardPunishFeedback
  };
})(window.Game);
