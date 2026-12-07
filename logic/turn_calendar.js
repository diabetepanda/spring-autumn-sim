/**
 * logic/turn_calendar.js
 * 月份推進、季節與當月旗標（D-006、D-024）以及情報延遲月數計算。
 * 行軍月數直接沿用 logic/balance_travel.js 之 REF_SEASON 算法，不另寫一套。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function containsValue(list, target) {
    return Array.isArray(list) && list.indexOf(target) !== -1;
  }

  function toAbsMonth(year, month, B) {
    return (year - 1) * B.MONTHS_PER_YEAR + month;
  }

  function fromAbsMonth(absMonth, B) {
    var zeroBased = absMonth - 1;
    var year = Math.floor(zeroBased / B.MONTHS_PER_YEAR) + 1;
    var month = (zeroBased % B.MONTHS_PER_YEAR) + 1;
    return { year: year, month: month };
  }

  function nextYearMonth(year, month, B) {
    if (month >= B.MONTHS_PER_YEAR) {
      return { year: year + 1, month: 1 };
    }
    return { year: year, month: month + 1 };
  }

  function getSeasonForMonth(month, T) {
    var keys = Object.keys(T.SEASON_MONTHS);
    var i;
    for (i = 0; i < keys.length; i += 1) {
      if (containsValue(T.SEASON_MONTHS[keys[i]], month)) {
        return keys[i];
      }
    }
    throw new Error('無效月份，無法對應季節：' + String(month));
  }

  function getMonthFlags(month, B, T) {
    var season = getSeasonForMonth(month, T);
    return {
      season: season,
      isWinter: containsValue(B.WINTER_MONTHS, month),
      isRainy: containsValue(T.RAINY_MONTHS, month),
      isFarmBusy: containsValue(T.FARM_BUSY_MONTHS, month),
      isHarvest: month === B.HARVEST_MONTH
    };
  }

  function findCapitalNodeId(map, countryId) {
    var nodes = (map && map.nodes) ? map.nodes : [];
    var fallback = null;
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      if (n.owner === countryId) {
        if (n.type === '都') {
          return n.id;
        }
        if (!fallback) {
          fallback = n.id;
        }
      }
    }
    return fallback;
  }

  /**
   * 預先計算玩家國都至全圖各節點之 REF_SEASON 最短行軍月數（快取供單局重複查詢）
   */
  function buildPlayerTravelCache(world, playerCountryId, B) {
    var capId = findCapitalNodeId(world.map, playerCountryId);
    var res = Game.Balance._travel.computeNodeTravelFrom(world.map, capId, B);
    return {
      playerCountryId: playerCountryId,
      playerCapitalNodeId: capId,
      distByNodeId: res.distByNodeId,
      capitalNodeByCountry: res.capitalNodeByCountry,
      nodeById: res.nodeById
    };
  }

  function computeDelayFromMarchMonths(marchMonths, T) {
    if (typeof marchMonths !== 'number' || !isFinite(marchMonths)) {
      return T.INTEL_MAX_DELAY;
    }
    var raw = Math.ceil(marchMonths / T.INTEL_MONTHS_PER_DELAY);
    if (raw < 0) {
      return 0;
    }
    if (raw > T.INTEL_MAX_DELAY) {
      return T.INTEL_MAX_DELAY;
    }
    return raw;
  }

  /**
   * 計算事件對玩家之情報延遲月數：
   * 延遲 = clamp(ceil(玩家國都到事件地點行軍月數 / INTEL_MONTHS_PER_DELAY), 0, INTEL_MAX_DELAY)
   * 涉及玩家本國一律為 0。
   */
  function computeIntelDelayMonths(playerCountryId, countryId, secondaryCountryId, nodeId, travelCache, T) {
    if (countryId === playerCountryId || secondaryCountryId === playerCountryId) {
      return 0;
    }
    var distByNode = travelCache.distByNodeId || {};
    var capByCountry = travelCache.capitalNodeByCountry || {};

    if (secondaryCountryId) {
      var capA = capByCountry[countryId];
      var capB = capByCountry[secondaryCountryId];
      var distA = capA && typeof distByNode[capA] === 'number' ? distByNode[capA] : Infinity;
      var distB = capB && typeof distByNode[capB] === 'number' ? distByNode[capB] : Infinity;
      var minDist = distA < distB ? distA : distB;
      return computeDelayFromMarchMonths(minDist, T);
    }

    var targetNodeId = nodeId || capByCountry[countryId];
    var marchMonths = targetNodeId && typeof distByNode[targetNodeId] === 'number'
      ? distByNode[targetNodeId]
      : Infinity;
    return computeDelayFromMarchMonths(marchMonths, T);
  }

  Game.Turn._calendar = {
    toAbsMonth: toAbsMonth,
    fromAbsMonth: fromAbsMonth,
    nextYearMonth: nextYearMonth,
    getSeasonForMonth: getSeasonForMonth,
    getMonthFlags: getMonthFlags,
    findCapitalNodeId: findCapitalNodeId,
    buildPlayerTravelCache: buildPlayerTravelCache,
    computeDelayFromMarchMonths: computeDelayFromMarchMonths,
    computeIntelDelayMonths: computeIntelDelayMonths
  };
})(window.Game);
