/**
 * logic/balance_country.js
 * 單國檢查（C1~C9）、首年糧食逐月模擬（C3）與優劣勢計算（A1~A7、D1~D7）。
 * 嚴格遵守 S4：除 0、1、-1 外不得出現任何數字字面值，所有常數一律從 C 讀取。
 */
(function (Game) {
  'use strict';

  function containsValue(list, target) {
    return list.indexOf(target) !== -1;
  }

  /**
   * C3 首年糧食模擬：從 START_MONTH 到開局後第一段連續冬季最後一個月（含）
   * 月內順序固定為：① 收成入倉 -> ② 扣當月口糧 -> ③ 記錄月底存量
   */
  function simulateFirstYearFood(country, C) {
    var winterMonths = C.WINTER_MONTHS || [];
    var stock = country.foodStock;
    var monthlyConsume = country.population * C.FOOD_PER_CAPITA;
    var minStock = Infinity;
    var month = C.START_MONTH;
    var enteredWinter = false;
    var steps = 0;

    while (steps < C.MONTHS_PER_YEAR) {
      if (month === C.HARVEST_MONTH) {
        stock += country.foodYield;
      }
      stock -= monthlyConsume;
      if (stock < minStock) {
        minStock = stock;
      }

      var isWinter = containsValue(winterMonths, month);
      if (isWinter) {
        enteredWinter = true;
      } else if (enteredWinter) {
        break;
      }

      var nextMonth = month + 1;
      if (nextMonth > C.MONTHS_PER_YEAR) {
        nextMonth = 1;
      }
      if (enteredWinter && !containsValue(winterMonths, nextMonth)) {
        break;
      }
      month = nextMonth;
      steps += 1;
    }

    var bufferMonths = monthlyConsume > 0 ? minStock / monthlyConsume : (minStock >= 0 ? C.FOOD_BUFFER_MONTHS : -1);
    return {
      minStock: minStock,
      monthlyConsume: monthlyConsume,
      bufferMonths: bufferMonths
    };
  }

  function hasLoyalVassal(world, truth, countryId, M) {
    var truthCountries = truth.countries || {};
    var minorStates = truth.minorStates || {};
    var majorKeys = Object.keys(truthCountries);
    var i;

    for (i = 0; i < majorKeys.length; i += 1) {
      var vid = majorKeys[i];
      if (vid === countryId) {
        continue;
      }
      var relCV = M.getRelation(truth, countryId, vid);
      var relVC = M.getRelation(truth, vid, countryId);
      var isVassal = Boolean((relCV && relCV.vassal === true) || (relVC && relVC.suzerain === true));
      if (isVassal && (!relVC || relVC.loyal !== false) && M.hasMutualPeace(truth, countryId, vid)) {
        return true;
      }
    }
    var minorKeys = Object.keys(minorStates);
    for (i = 0; i < minorKeys.length; i += 1) {
      var ms = minorStates[minorKeys[i]];
      if (ms && ms.protectorId === countryId && ms.vassal === true && ms.loyal !== false) {
        return true;
      }
    }
    return false;
  }

  function hasFakeAlliance(world, countryId, M) {
    var truth = world.truth;
    var pubCountry = world.public && world.public.countries ? world.public.countries[countryId] : null;
    var pubRels = pubCountry && Array.isArray(pubCountry.relations) ? pubCountry.relations : [];
    var i;
    for (i = 0; i < pubRels.length; i += 1) {
      var pr = pubRels[i];
      if (pr.type !== 'alliance') {
        continue;
      }
      var rel = M.getRelation(truth, countryId, pr.targetId);
      var rev = M.getRelation(truth, pr.targetId, countryId);
      if ((rel && (rel.effective === false || rel.secretCollusion === true)) ||
          (rev && (rev.effective === false || rev.secretCollusion === true))) {
        return true;
      }
    }
    return false;
  }

  function hasAmbitionSuzerain(world, countryId, M) {
    var truth = world.truth;
    var majorIds = Object.keys(truth.countries || {});
    var hasAnnex = Game.Balance._paths.hasAnnexAmbition;
    var i;
    for (i = 0; i < majorIds.length; i += 1) {
      var sid = majorIds[i];
      if (sid === countryId) {
        continue;
      }
      var relCS = M.getRelation(truth, countryId, sid);
      var relSC = M.getRelation(truth, sid, countryId);
      var isSuz = Boolean((relCS && relCS.suzerain === true) || (relSC && relSC.vassal === true));
      if (isSuz && hasAnnex(truth, sid, countryId, M)) {
        return true;
      }
    }
    return false;
  }

  function hasNearbyFeud(world, ctx, countryId, C, M) {
    var truth = world.truth;
    var majorIds = Object.keys(truth.countries || {});
    var i;
    for (i = 0; i < majorIds.length; i += 1) {
      var oid = majorIds[i];
      if (oid === countryId) {
        continue;
      }
      var near = M.getTravelTime(ctx.travel, oid, countryId) <= C.THREAT_REACH_MONTHS ||
        M.getTravelTime(ctx.travel, countryId, oid) <= C.THREAT_REACH_MONTHS;
      if (near && (M.hasFeudDirected(truth, oid, countryId) || M.hasFeudDirected(truth, countryId, oid))) {
        return true;
      }
    }
    return false;
  }

  function evaluateAdvDisadv(world, ctx, countryId, metrics, paths, C) {
    var M = Game.Balance._metrics;
    var truth = world.truth;
    var c = truth.countries[countryId];
    var adv = [];
    var disadv = [];

    if (metrics.annualFoodRatio >= C.FOOD_SURPLUS_MIN) {
      adv.push('A1');
    }
    if (metrics.fort >= C.FORTRESS_MIN) {
      adv.push('A2');
    }
    if (containsValue(paths, 'P1')) {
      adv.push('A3');
    }
    if (containsValue(paths, 'P3')) {
      adv.push('A4');
    }
    if (hasLoyalVassal(world, truth, countryId, M)) {
      adv.push('A5');
    }
    var avgTierPop = ctx.tierAvgPop[c.tier] || c.population;
    if (c.population > avgTierPop * C.POP_ADV_RATIO) {
      adv.push('A6');
    }
    if (metrics.maxEnemyTroops > 0 && c.troops > metrics.maxEnemyTroops * C.TROOP_ADV_RATIO) {
      adv.push('A7');
    }

    if (metrics.cOneVal >= C.THREAT_WARN_RATIO) {
      disadv.push('D1');
    }
    if (metrics.annualFoodRatio < C.FOOD_TIGHT_MAX) {
      disadv.push('D2');
    }
    if (hasFakeAlliance(world, countryId, M)) {
      disadv.push('D3');
    }
    var risks = Array.isArray(c.internalRisks) ? c.internalRisks : [];
    var hasSevereRisk = false;
    var i;
    for (i = 0; i < risks.length; i += 1) {
      if (risks[i] && risks[i].severity >= C.RISK_SEVERE) {
        hasSevereRisk = true;
        break;
      }
    }
    if (hasSevereRisk) {
      disadv.push('D4');
    }
    if (metrics.reachableCount >= C.CROWDED_MIN) {
      disadv.push('D5');
    }
    if (hasAmbitionSuzerain(world, countryId, M)) {
      disadv.push('D6');
    }
    if (hasNearbyFeud(world, ctx, countryId, C, M)) {
      disadv.push('D7');
    }

    var score = 0;
    for (i = 0; i < adv.length; i += 1) {
      score += C.W[adv[i]];
    }
    for (i = 0; i < disadv.length; i += 1) {
      score -= C.W[disadv[i]];
    }

    return {
      advantages: adv,
      disadvantages: disadv,
      score: score
    };
  }

  function evaluateCountry(world, ctx, countryId, isWedge, C) {
    var c = world.truth.countries[countryId];
    var m = ctx.countryMetrics[countryId];
    var foodSim = simulateFirstYearFood(c, C);
    var annualFoodRatio = (c.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR) > 0
      ? c.foodYield / (c.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR)
      : 0;
    m.annualFoodRatio = annualFoodRatio;

    var paths = Game.Balance._paths.evaluatePaths(world, ctx, countryId, C);
    var advDis = evaluateAdvDisadv(world, ctx, countryId, m, paths, C);

    var minPathsReq = isWedge ? C.MIN_PATHS_WEDGE : C.MIN_PATHS;
    var minDisadvReq = c.tier <= C.STRONG_TIER_MAX ? C.MIN_DISADV_STRONG : 1;
    var band = isWedge ? C.BALANCE_BAND_WEDGE : C.BALANCE_BAND_BY_TIER[c.tier];
    var bandMin = band[0];
    var bandMax = band[1];

    var checks = [
      { id: 'C1', value: m.cOneVal, threshold: C.THREAT_RATIO_MAX, pass: m.cOneVal <= C.THREAT_RATIO_MAX },
      { id: 'C2', value: m.cTwoVal, threshold: C.COMBINED_THREAT_MAX, pass: m.cTwoVal <= C.COMBINED_THREAT_MAX },
      { id: 'C3', value: foodSim.bufferMonths, threshold: C.FOOD_BUFFER_MONTHS, pass: foodSim.bufferMonths >= C.FOOD_BUFFER_MONTHS },
      { id: 'C4', value: annualFoodRatio, threshold: C.ANNUAL_FOOD_MIN, pass: annualFoodRatio >= C.ANNUAL_FOOD_MIN },
      { id: 'C5', value: paths.length, threshold: minPathsReq, pass: paths.length >= minPathsReq },
      { id: 'C6', value: advDis.advantages.length, threshold: 1, pass: advDis.advantages.length >= 1 },
      { id: 'C7', value: advDis.disadvantages.length, threshold: minDisadvReq, pass: advDis.disadvantages.length >= minDisadvReq },
      { id: 'C8', value: advDis.score, threshold: band, pass: advDis.score >= bandMin && advDis.score <= bandMax },
      { id: 'C9', value: m.reachableCount, threshold: C.MIN_INTERACTIONS, pass: m.reachableCount >= C.MIN_INTERACTIONS }
    ];

    var pubChecks = Game.Balance._public.evaluatePublicChecks(world, countryId, advDis.disadvantages, C);
    var i;
    for (i = 0; i < pubChecks.length; i += 1) {
      checks.push(pubChecks[i]);
    }

    var allPass = true;
    for (i = 0; i < checks.length; i += 1) {
      if (!checks[i].pass) {
        allPass = false;
        break;
      }
    }

    return {
      pass: allPass,
      wedge: isWedge,
      checks: checks,
      paths: paths,
      advantages: advDis.advantages,
      disadvantages: advDis.disadvantages,
      score: advDis.score
    };
  }

  Game.Balance._country = {
    TRUTH_ONLY_FIELD_KEYS: Game.Balance._public.TRUTH_ONLY_FIELD_KEYS,
    scanObjectForTruthLeaks: Game.Balance._public.scanObjectForTruthLeaks,
    simulateFirstYearFood: simulateFirstYearFood,
    evaluateCountry: evaluateCountry
  };
})(window.Game);
