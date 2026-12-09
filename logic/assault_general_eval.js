/**
 * logic/assault_general_eval.js
 * 4B-1.5 B-4（D-053）＋ C-4（D-060）出兵推薦武將適任分與公開評估（純邏輯、零 DOM、零非決定性來源、零真相讀取）：
 * - 針對本次出征目標計算「出征適任分」（0～100），由公開推估能力、兵種／地形相性、年齡、異動嫌疑、
 *   兵權與往昔奏報戰績組成，每項加減分附白話明細文字（例：「年老 -8」「有異動跡象 -20」）。
 * - 重大異動者或過老者（>= SUITABILITY_TOO_OLD_AGE）標註為不建議（不入前三名，另列「不建議」區）。
 * - 異動警告嚴格沿用 character_tags.js 之 computeSuspicionFlagMap（計分達門檻且最多標 2 人）。
 */
(function (Game) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function getSuspicionFlagMap(world, state, playerCid, EC2) {
    if (!world || !state || !playerCid || !Game.Exp4ap || !Game.Exp4ap._cards) { return {}; }
    var fn = Game.Exp4ap._cards.computeSuspicionFlagMap;
    if (typeof fn !== 'function') { return {}; }
    return fn(world, state, playerCid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST, EC2 || Game.Exp4app.DEFAULT_CONST);
  }

  function buildWarnings(pubMin, est, hasSuspicionFlag, c2, W) {
    var warns = [];
    if (pubMin.assignedTroopPct >= c2.ESTIMATE_WARN_TROOP_SHARE_PCT) {
      warns.push('兵權已達 ' + pubMin.assignedTroopPct + '%，再加兵恐難制');
    }
    if (est && typeof est.estimatedMonths === 'number' && est.estimatedMonths > c2.ESTIMATE_WARN_LONG_MARCH_MONTHS) {
      warns.push('路程逾 ' + c2.ESTIMATE_WARN_LONG_MARCH_MONTHS + ' 月，糧道吃緊');
    } else if (est && typeof est.estimatedMonths === 'number' && est.estimatedMonths > W.SUPPLY_RANGE_MONTHS) {
      warns.push('行軍逾 ' + W.SUPPLY_RANGE_MONTHS + ' 月，須防遠征斷糧');
    }
    if (hasSuspicionFlag) {
      warns.push('朝堂已有明顯異動徵兆，授以兵權宜慎');
    }
    var rs = pubMin.reportStats || { correct: 0, wrong: 0 };
    if (rs.wrong >= 2 && rs.wrong > rs.correct) {
      warns.push('往昔奏報屢有失實，軍情回報宜核實');
    }
    if (pubMin.age >= c2.ESTIMATE_WARN_OLD_AGE) {
      warns.push('年逾 ' + c2.ESTIMATE_WARN_OLD_AGE + ' 歲，遠征恐力有未逮');
    }
    return warns;
  }

  function buildProsAndCons(pubMin, est, hasSuspicionFlag, c2, W, EC) {
    var ec = EC || Game.Exp4ap.DEFAULT_CONST;
    var pros = [];
    var cons = [];

    var proByImg = c2.GENERAL_PRO_BY_IMAGE || {};
    if (pubMin.publicImage && proByImg[pubMin.publicImage]) {
      pros.push(proByImg[pubMin.publicImage]);
    }
    if ((pubMin.assignedTroopPct || 0) <= c2.GENERAL_REASON_LOW_TROOP_PCT) {
      pros.push('現行兵權尚輕（' + (pubMin.assignedTroopPct || 0) + '%），授兵較無尾大不掉之虞');
    }
    var rs = pubMin.reportStats || { correct: 0, wrong: 0 };
    var verified = (rs.correct || 0) + (rs.wrong || 0);
    if (verified >= ec.TAG_REPORT_GOOD_MIN_VERIFIED && (rs.correct / verified) >= ec.TAG_REPORT_GOOD_ACC) {
      pros.push('往昔奏報頗準，前線回報較可信');
    }
    if (typeof pubMin.age === 'number' && pubMin.age <= c2.GENERAL_REASON_PRIME_MAX_AGE) {
      pros.push('年富力強，堪任遠征調度');
    }

    if (hasSuspicionFlag) {
      cons.push('朝堂已有明顯異動徵兆，授兵宜慎');
    }
    if ((pubMin.assignedTroopPct || 0) >= c2.ESTIMATE_WARN_TROOP_SHARE_PCT) {
      cons.push('兵權已達 ' + pubMin.assignedTroopPct + '%，再加兵恐難制衡');
    }
    if (rs.wrong >= 2 && rs.wrong > rs.correct) {
      cons.push('往昔奏報屢有失實，軍情回報須核實');
    }
    var lowPriorImgs = c2.GENERAL_REASON_LOW_PRIOR_IMAGES || [];
    if (pubMin.publicImage && lowPriorImgs.indexOf(pubMin.publicImage) !== -1) {
      cons.push('素非以統兵謀略見長，臨陣勝算恐較遜');
    }
    if (typeof pubMin.age === 'number' && pubMin.age >= c2.ESTIMATE_WARN_OLD_AGE) {
      cons.push('年逾 ' + c2.ESTIMATE_WARN_OLD_AGE + ' 歲，遠征恐力有未逮');
    }
    if (est && typeof est.estimatedMonths === 'number' && est.estimatedMonths > W.SUPPLY_RANGE_MONTHS) {
      cons.push('此役行軍逾 ' + W.SUPPLY_RANGE_MONTHS + ' 月，須防遠征斷糧');
    }

    var maxPros = c2.GENERAL_REASON_MAX_PROS || 2;
    var maxCons = c2.GENERAL_REASON_MAX_CONS || 2;
    var outPros = pros.slice(0, maxPros);
    var outCons = cons.slice(0, maxCons);
    if (outPros.length === 0) { outPros.push('官職資歷齊備，可堪領軍'); }
    if (outCons.length === 0) { outCons.push('就目前公開資料，尚無顯著顧慮'); }

    return {
      pros: outPros,
      cons: outCons,
      reasonSummary: '長處：' + outPros.join('；') + '｜短處：' + outCons.join('；')
    };
  }

  /** 依路線地形（純公開地圖）取最具代表性之主要地形 */
  function dominantTerrainOf(est) {
    var list = (est && Array.isArray(est.terrains) && est.terrains.length > 0) ? est.terrains : ['平原'];
    var priority = ['關隘', '山地', '河川', '丘陵', '平原'];
    var i;
    for (i = 0; i < priority.length; i += 1) {
      if (list.indexOf(priority[i]) !== -1) { return priority[i]; }
    }
    return list[0] || '平原';
  }

  /** C-4 計算本次出征目標之「出征適任分」（0～100），只讀玩家可見資訊，回傳分數與加減分明細 */
  function computeSuitabilityScore(pubMin, est, hasSuspicionFlag, c2, W) {
    var c15 = Game.Exp4b15c ? Game.Exp4b15c.DEFAULT_CONST : null;
    if (!c15 || !pubMin) {
      return { score: 50, factors: [], notRecommended: false, notRecommendedReasons: [] };
    }
    var estAb = (Game.Exp4app && Game.Exp4app._assaultSim)
      ? Game.Exp4app._assaultSim.estimateGeneralAbilityFromPublic(pubMin, c2)
      : 55;
    var factors = [];
    var notRecReasons = [];

    // 1. 公開推估能力（基準 48 + (估計能力 - 50) * 0.48）
    var abDelta = Math.round((estAb - 50) * c15.SUITABILITY_ABILITY_SCALE);
    var raw = c15.SUITABILITY_BASE_SCORE + abDelta;
    if (abDelta > 0) { factors.push({ text: '公開聲望推估 +' + abDelta, delta: abDelta }); }
    else if (abDelta < 0) { factors.push({ text: '統兵聲望較遜 ' + abDelta, delta: abDelta }); }

    // 2. 兵種／地形相性（純由公開形象與路線地形推導）
    var uMap = c15.SUITABILITY_UNIT_BY_IMAGE || {};
    var uSpec = uMap[pubMin.publicImage] || { label: '步卒正兵', 平原: 2, 丘陵: 0, 河川: 0, 山地: 0, 關隘: 0, siegeCity: 0 };
    var domT = dominantTerrainOf(est);
    var tDelta = typeof uSpec[domT] === 'number' ? uSpec[domT] : 0;
    if (tDelta !== 0) {
      raw += tDelta;
      factors.push({
        text: uSpec.label + '・' + domT + '相性 ' + (tDelta > 0 ? ('+' + tDelta) : String(tDelta)),
        delta: tDelta
      });
    }
    if (est && typeof est.estimatedMonths === 'number' && est.estimatedMonths > W.SUPPLY_RANGE_MONTHS) {
      if (uSpec.logistics) {
        raw += c15.SUITABILITY_LONG_MARCH_LOGISTICS_BONUS;
        factors.push({ text: '善理輜重遠征 +' + c15.SUITABILITY_LONG_MARCH_LOGISTICS_BONUS, delta: c15.SUITABILITY_LONG_MARCH_LOGISTICS_BONUS });
      } else {
        raw += c15.SUITABILITY_LONG_MARCH_PENALTY;
        factors.push({ text: '遠征糧道吃緊 ' + c15.SUITABILITY_LONG_MARCH_PENALTY, delta: c15.SUITABILITY_LONG_MARCH_PENALTY });
      }
    }

    // 3. 年齡加減分
    var age = typeof pubMin.age === 'number' ? pubMin.age : 40;
    if (age >= c15.SUITABILITY_TOO_OLD_AGE) {
      raw += c15.SUITABILITY_TOO_OLD_PENALTY;
      factors.push({ text: '年邁過老（' + age + '歲） ' + c15.SUITABILITY_TOO_OLD_PENALTY, delta: c15.SUITABILITY_TOO_OLD_PENALTY });
      notRecReasons.push('年逾 ' + c15.SUITABILITY_TOO_OLD_AGE + ' 歲過老');
    } else if (age >= c15.SUITABILITY_OLD_AGE_HIGH) {
      raw += c15.SUITABILITY_OLD_AGE_HIGH_PENALTY;
      factors.push({ text: '年老（' + age + '歲） ' + c15.SUITABILITY_OLD_AGE_HIGH_PENALTY, delta: c15.SUITABILITY_OLD_AGE_HIGH_PENALTY });
    } else if (age >= c15.SUITABILITY_OLD_AGE_MILD) {
      raw += c15.SUITABILITY_OLD_AGE_MILD_PENALTY;
      factors.push({ text: '年老（' + age + '歲） ' + c15.SUITABILITY_OLD_AGE_MILD_PENALTY, delta: c15.SUITABILITY_OLD_AGE_MILD_PENALTY });
    } else if (age <= c15.SUITABILITY_PRIME_AGE_MAX) {
      raw += c15.SUITABILITY_PRIME_AGE_BONUS;
      factors.push({ text: '年富力強 +' + c15.SUITABILITY_PRIME_AGE_BONUS, delta: c15.SUITABILITY_PRIME_AGE_BONUS });
    }

    // 4. 異動嫌疑（重大異動扣分並移出前三名入「不建議」區）
    if (hasSuspicionFlag) {
      raw += c15.SUITABILITY_SUSPICION_MAJOR_PENALTY;
      factors.push({ text: '有重大異動跡象 ' + c15.SUITABILITY_SUSPICION_MAJOR_PENALTY, delta: c15.SUITABILITY_SUSPICION_MAJOR_PENALTY });
      notRecReasons.push('朝堂有重大異動跡象');
    } else if ((pubMin.arrivedSignCount || 0) > 0) {
      raw += c15.SUITABILITY_SUSPICION_MILD_PENALTY;
      factors.push({ text: '有輕微異動風聞 ' + c15.SUITABILITY_SUSPICION_MILD_PENALTY, delta: c15.SUITABILITY_SUSPICION_MILD_PENALTY });
    }

    // 5. 帳面兵權過重扣分
    var pct = pubMin.assignedTroopPct || 0;
    if (pct >= c15.SUITABILITY_VERY_HEAVY_TROOP_PCT) {
      raw += c15.SUITABILITY_VERY_HEAVY_TROOP_PENALTY;
      factors.push({ text: '兵權過重（' + pct + '%） ' + c15.SUITABILITY_VERY_HEAVY_TROOP_PENALTY, delta: c15.SUITABILITY_VERY_HEAVY_TROOP_PENALTY });
    } else if (pct >= c15.SUITABILITY_HEAVY_TROOP_PCT) {
      raw += c15.SUITABILITY_HEAVY_TROOP_PENALTY;
      factors.push({ text: '兵權偏重（' + pct + '%） ' + c15.SUITABILITY_HEAVY_TROOP_PENALTY, delta: c15.SUITABILITY_HEAVY_TROOP_PENALTY });
    }

    // 6. 往昔奏報戰績
    var rs = pubMin.reportStats || { correct: 0, wrong: 0 };
    var ver = (rs.correct || 0) + (rs.wrong || 0);
    if (rs.wrong >= 2 && rs.wrong > rs.correct) {
      raw += c15.SUITABILITY_BAD_REPORT_PENALTY;
      factors.push({ text: '奏報多誤 ' + c15.SUITABILITY_BAD_REPORT_PENALTY, delta: c15.SUITABILITY_BAD_REPORT_PENALTY });
    } else if (ver >= 3 && (rs.correct / ver) >= 0.75) {
      raw += c15.SUITABILITY_GOOD_REPORT_BONUS;
      factors.push({ text: '奏報頗準 +' + c15.SUITABILITY_GOOD_REPORT_BONUS, delta: c15.SUITABILITY_GOOD_REPORT_BONUS });
    }

    return {
      score: clamp(Math.round(raw), 0, 100),
      unitLabel: uSpec.label,
      dominantTerrain: domT,
      factors: factors,
      notRecommended: notRecReasons.length > 0,
      notRecommendedReasons: notRecReasons
    };
  }

  function evaluateGeneral(pubMin, est, suspFlagMap, c2, W) {
    var cfg = c2 || Game.Exp4app.DEFAULT_CONST;
    var warC = W || Game.War.DEFAULT_CONST;
    var hasSusp = Boolean(suspFlagMap && pubMin && suspFlagMap[pubMin.id]);
    var warnings = buildWarnings(pubMin, est, hasSusp, cfg, warC);
    var pc = buildProsAndCons(pubMin, est, hasSusp, cfg, warC, Game.Exp4ap.DEFAULT_CONST);
    var suit = computeSuitabilityScore(pubMin, est, hasSusp, cfg, warC);
    return {
      hasSuspicionWarning: hasSusp,
      warnings: warnings,
      pros: pc.pros,
      cons: pc.cons,
      reasonSummary: pc.reasonSummary,
      suitabilityScore: suit.score,
      suitabilityUnitLabel: suit.unitLabel,
      suitabilityTerrain: suit.dominantTerrain,
      suitabilityFactors: suit.factors,
      notRecommended: suit.notRecommended,
      notRecommendedReasons: suit.notRecommendedReasons
    };
  }

  /** C-4 依適任分排序並切分：前三名僅放無重大異動且未過老者；重大異動／過老者入 notRecommended */
  function partitionAndSortGenerals(list, topCount) {
    var cmpSuit = function (a, b) {
      var sa = typeof a.suitabilityScore === 'number' ? a.suitabilityScore : 50;
      var sb = typeof b.suitabilityScore === 'number' ? b.suitabilityScore : 50;
      if (sb !== sa) { return sb - sa; }
      if (a.assignedTroopPct !== b.assignedTroopPct) { return a.assignedTroopPct - b.assignedTroopPct; }
      var pa = typeof a.winProb === 'number' ? a.winProb : -1;
      var pb = typeof b.winProb === 'number' ? b.winProb : -1;
      if (pb !== pa) { return pb - pa; }
      return cmpId(a.ministerId, b.ministerId);
    };
    var clean = list.filter(function (g) { return !g.notRecommended; }).sort(cmpSuit);
    var notRec = list.filter(function (g) { return Boolean(g.notRecommended); }).sort(cmpSuit);
    var limit = topCount || 3;
    var top = clean.slice(0, limit);
    return { recommended: top, notRecommended: notRec, allSorted: clean.concat(notRec) };
  }

  Game.Exp4app._generalEval = {
    getSuspicionFlagMap: getSuspicionFlagMap,
    computeSuitabilityScore: computeSuitabilityScore,
    evaluateGeneral: evaluateGeneral,
    partitionAndSortGenerals: partitionAndSortGenerals
  };
})(window.Game);
