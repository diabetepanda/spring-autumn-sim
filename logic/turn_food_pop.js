/**
 * logic/turn_food_pop.js
 * 回合引擎之盟約派生、收成前天災套用與 D-007 糧食／人口月結算（從 turn_engine.js 拆出以保單檔 <= 400 行）。
 * 支援原主要國與第三階段動態叛變新國。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function clamp(val, minVal, maxVal) {
    return val < minVal ? minVal : (val > maxVal ? maxVal : val);
  }

  function initAlliances(world, B, T) {
    var Cal = Game.Turn._calendar;
    var rootRng = Game.RNG.createRng(world.meta.actualSeed);
    var treatyRng = rootRng.fork('treaties_init');
    var majorIds = Object.keys(world.truth.countries).sort(compareIds);
    var relations = world.truth.relations || {};
    var startAbs = Cal.toAbsMonth(1, B.START_MONTH, B);
    var alliances = [];
    var seq = 1;
    var i;
    var j;

    for (i = 0; i < majorIds.length; i += 1) {
      for (j = i + 1; j < majorIds.length; j += 1) {
        var aId = majorIds[i];
        var bId = majorIds[j];
        var rAB = relations[aId] && relations[aId][bId];
        var rBA = relations[bId] && relations[bId][aId];
        var isAlliance = Boolean((rAB && rAB.alliance === true) || (rBA && rBA.alliance === true));
        if (!isAlliance) { continue; }
        var isEffective = !((rAB && rAB.effective === false) || (rBA && rBA.effective === false));
        var termMonths = treatyRng.int(T.ALLIANCE_TERM_MIN_MONTHS, T.ALLIANCE_TERM_MAX_MONTHS);
        var expAbs = startAbs + termMonths;
        var expYM = Cal.fromAbsMonth(expAbs, B);
        var aid = 'AL_' + (seq < 10 ? '0' : '') + String(seq);
        seq += 1;

        alliances.push({
          id: aid,
          countryA: aId,
          countryB: bId,
          effective: isEffective,
          startAbsMonth: startAbs,
          expireYear: expYM.year,
          expireMonth: expYM.month,
          expireAbsMonth: expAbs,
          active: true
        });
      }
    }
    return alliances;
  }

  function applyPreFoodDisasters(state, preEvents, T) {
    var ET = T.EVENT_TYPES;
    var harvestAdjByCountry = {};
    var i;

    for (i = 0; i < preEvents.length; i += 1) {
      var ev = preEvents[i];
      var cd = state.countries[ev.countryId];
      if (!cd) { continue; }
      if (ev.type === ET.HARVEST_BUMPER) {
        harvestAdjByCountry[ev.countryId] = (harvestAdjByCountry[ev.countryId] || 0) + (ev.truthData.harvestBonus || 0);
      } else if (ev.type === ET.HARVEST_POOR) {
        harvestAdjByCountry[ev.countryId] = (harvestAdjByCountry[ev.countryId] || 0) - (ev.truthData.harvestPenalty || 0);
      } else if (ev.type === ET.FLOOD || ev.type === ET.DROUGHT) {
        var lossRate = ev.truthData.foodLossRate || 0;
        var foodLoss = Math.round(cd.foodStock * lossRate);
        cd.foodStock = Math.max(0, cd.foodStock - foodLoss);
        ev.truthData.foodDelta = -foodLoss;
        cd.pendingHarvestPenalty = Math.min(1, cd.pendingHarvestPenalty + (ev.truthData.harvestPenalty || 0));
      } else if (ev.type === ET.PLAGUE) {
        var popRate = ev.truthData.popLossRate || 0;
        var rawLoss = Math.max(1, Math.round(cd.population * popRate));
        var nextPop = Math.max(T.POP_MIN, cd.population - rawLoss);
        ev.truthData.popDelta = nextPop - cd.population;
        cd.population = nextPop;
      }
    }
    return harvestAdjByCountry;
  }

  function getCountryBaseFoodYield(world, state, cid) {
    var cd = state.countries[cid];
    if (cd && typeof cd.foodYield === 'number') { return cd.foodYield; }
    if (world.truth.countries[cid]) { return world.truth.countries[cid].foodYield; }
    if (state.dynamicCountriesTruth && state.dynamicCountriesTruth[cid]) {
      return state.dynamicCountriesTruth[cid].foodYield;
    }
    return 0;
  }

  function settleFoodAndPopMonth(world, state, monthFlags, harvestAdjByCountry, B, T, playerCountryId) {
    var H = Game.Turn._eventsHelpers;
    var Ec = Game.War && Game.War._economy ? Game.War._economy : null;
    var majorIds = H.getAllMajorCountryIds(world, state);
    var i;

    // D-007：① 收成入倉 -> ② 扣當月口糧
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var cd = state.countries[cid];
      if (!cd || cd.eliminated) { continue; }
      var baseYield = getCountryBaseFoodYield(world, state, cid);
      if (monthFlags.isHarvest) {
        var bonus = cd.pendingHarvestBonus || 0;
        var adj = (harvestAdjByCountry[cid] || 0) + bonus - cd.pendingHarvestPenalty;
        var mult = clamp(1 + adj, T.HARVEST_MOD_MIN, T.HARVEST_MOD_MAX);
        var harvested = Math.round(baseYield * mult);
        cd.foodStock = Math.max(0, cd.foodStock + harvested);
        if (Ec && harvested > 0) {
          var hCause = bonus > 0 ? '秋收（含勸農加成）' : (cd.pendingHarvestPenalty > 0 ? '秋收（受災或農忙徵兵打折）' : '秋收入倉');
          Ec.recordLedger(state, cid, playerCountryId, 'foodStock', harvested, hCause);
        }
        cd.pendingHarvestPenalty = 0;
        cd.pendingHarvestBonus = 0;
      }
      var ration = Math.round(cd.population * B.FOOD_PER_CAPITA);
      var realRation = Math.min(cd.foodStock, ration);
      cd.foodStock = Math.max(0, cd.foodStock - ration);
      if (Ec && realRation > 0) { Ec.recordLedger(state, cid, playerCountryId, 'foodStock', -realRation, '月度軍民口糧'); }
    }
  }

  function settlePopulationMonth(world, state, B, T, playerCountryId) {
    var H = Game.Turn._eventsHelpers;
    var Ec = Game.War && Game.War._economy ? Game.War._economy : null;
    var majorIds = H.getAllMajorCountryIds(world, state);
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var pcd = state.countries[cid];
      if (!pcd || pcd.eliminated) { continue; }
      var baseYield = getCountryBaseFoodYield(world, state, cid);
      var monthlyRation = pcd.population * B.FOOD_PER_CAPITA;
      var annualConsume = monthlyRation * B.MONTHS_PER_YEAR;
      var annualRatio = annualConsume > 0 ? (baseYield / annualConsume) : 0;
      var delta = 0;
      if (pcd.foodStock === 0) {
        delta = -pcd.population * T.POP_STARVE_LOSS_RATE;
      } else if (annualRatio > 1 && pcd.foodStock >= T.FOOD_STATUS_MONTHS.STABLE * monthlyRation) {
        var growthScale = Math.min(1, (annualRatio - 1) / T.POP_GROWTH_FULL_MARGIN);
        delta = pcd.population * T.POP_GROWTH_RATE * growthScale;
      }
      if (delta !== 0) {
        pcd.popFrac += delta;
        var whole = pcd.popFrac >= 0 ? Math.floor(pcd.popFrac) : Math.ceil(pcd.popFrac);
        if (whole !== 0) {
          pcd.popFrac -= whole;
          var prevP = pcd.population;
          pcd.population = Math.max(T.POP_MIN, pcd.population + whole);
          var realDiff = pcd.population - prevP;
          if (realDiff !== 0 && Ec) {
            Ec.recordLedger(state, cid, playerCountryId, 'population', realDiff, realDiff > 0 ? '餘糧充足人口自然增長' : '斷糧飢荒人口折損');
            Ec.syncCountryNodesToTotals(state, cid);
          }
        }
      }
    }
  }

  Game.Turn._foodPop = {
    initAlliances: initAlliances,
    applyPreFoodDisasters: applyPreFoodDisasters,
    settleFoodAndPopMonth: settleFoodAndPopMonth,
    settlePopulationMonth: settlePopulationMonth
  };
})(window.Game);
