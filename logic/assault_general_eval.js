/**
 * logic/assault_general_eval.js
 * 4B-1.5 B-4（D-053）出兵推薦武將評估（純邏輯、零 DOM、零非決定性來源、零真相讀取）：
 * - 異動警告嚴格沿用 character_tags.js 之 computeSuspicionFlagMap（計分達門檻且最多標 2 人），
 *   消除原 arrivedSignCount > 0 中後期人人誤報的問題。
 * - 僅依公開資訊（公開形象、帳面兵權、年齡、已核實奏報戰績、行軍月數）產出白話長處／短處。
 */
(function (Game) {
  'use strict';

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

  function evaluateGeneral(pubMin, est, suspFlagMap, c2, W) {
    var cfg = c2 || Game.Exp4app.DEFAULT_CONST;
    var warC = W || Game.War.DEFAULT_CONST;
    var hasSusp = Boolean(suspFlagMap && pubMin && suspFlagMap[pubMin.id]);
    var warnings = buildWarnings(pubMin, est, hasSusp, cfg, warC);
    var pc = buildProsAndCons(pubMin, est, hasSusp, cfg, warC, Game.Exp4ap.DEFAULT_CONST);
    return {
      hasSuspicionWarning: hasSusp,
      warnings: warnings,
      pros: pc.pros,
      cons: pc.cons,
      reasonSummary: pc.reasonSummary
    };
  }

  Game.Exp4app._generalEval = {
    getSuspicionFlagMap: getSuspicionFlagMap,
    evaluateGeneral: evaluateGeneral
  };
})(window.Game);
