/**
 * logic/balance_check.js
 * 可玩性檢查主函式 Game.Balance.check(world, CONST)。
 * 純函式：不讀全域狀態、不修改傳入的 world 與 CONST、不在內部補預設值。
 * 嚴格遵守 S4：除 0、1、-1 外不得出現任何數字字面值，所有常數一律從 C 讀取。
 */
(function (Game) {
  'use strict';

  /**
   * W9：驗證常數表自身是否自洽
   */
  function validateConstants(C) {
    if (!C || typeof C !== 'object') {
      return '常數表誤差：未傳入 CONST 物件';
    }
    if (!C.TIER_COUNT_RANGE || typeof C.MAJOR_COUNT_MIN !== 'number' || typeof C.MAJOR_COUNT_MAX !== 'number') {
      return '常數表誤差：缺少國力級別或國家數範圍設定';
    }
    var tierKeys = Object.keys(C.TIER_COUNT_RANGE);
    if (tierKeys.length === 0) {
      return '常數表誤差：TIER_COUNT_RANGE 不可為空';
    }
    var minSum = 0;
    var maxSum = 0;
    var i;
    for (i = 0; i < tierKeys.length; i += 1) {
      var range = C.TIER_COUNT_RANGE[tierKeys[i]];
      if (!Array.isArray(range) || range[0] > range[1]) {
        return '常數表誤差：TIER_COUNT_RANGE 範圍格式錯誤';
      }
      minSum += range[0];
      maxSum += range[1];
    }
    if (minSum > C.MAJOR_COUNT_MAX || maxSum < C.MAJOR_COUNT_MIN) {
      return '常數表錯誤：TIER_COUNT_RANGE 各級上下限總和與 MAJOR_COUNT_MIN/MAX 不自洽';
    }
    return null;
  }

  /**
   * W1：檢查所有節點是否同屬一個連通圖
   */
  function isMapConnected(map) {
    var nodes = map && Array.isArray(map.nodes) ? map.nodes : [];
    var edges = map && Array.isArray(map.edges) ? map.edges : [];
    if (nodes.length === 0) {
      return false;
    }
    var adj = {};
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      adj[nodes[i].id] = [];
    }
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (adj[e.from] && adj[e.to]) {
        adj[e.from].push(e.to);
        adj[e.to].push(e.from);
      }
    }
    var visited = {};
    var queue = [nodes[0].id];
    visited[nodes[0].id] = true;
    var head = 0;
    var count = 0;
    while (head < queue.length) {
      var cur = queue[head];
      head += 1;
      count += 1;
      var nbrs = adj[cur] || [];
      for (i = 0; i < nbrs.length; i += 1) {
        if (!visited[nbrs[i]]) {
          visited[nbrs[i]] = true;
          queue.push(nbrs[i]);
        }
      }
    }
    return count === nodes.length;
  }

  /**
   * W2：檢查國名、君主名、節點名全世界不重複
   */
  function checkUniqueNames(world) {
    var truthCountries = world.truth && world.truth.countries ? world.truth.countries : {};
    var minorStates = world.truth && world.truth.minorStates ? world.truth.minorStates : {};
    var nodes = world.map && Array.isArray(world.map.nodes) ? world.map.nodes : [];
    var countryNames = {};
    var rulerNames = {};
    var nodeNames = {};
    var i;

    var majorKeys = Object.keys(truthCountries);
    for (i = 0; i < majorKeys.length; i += 1) {
      var c = truthCountries[majorKeys[i]];
      if (!c.name || countryNames[c.name]) {
        return false;
      }
      countryNames[c.name] = true;
      if (!c.rulerName || rulerNames[c.rulerName]) {
        return false;
      }
      rulerNames[c.rulerName] = true;
    }

    var minorKeys = Object.keys(minorStates);
    for (i = 0; i < minorKeys.length; i += 1) {
      var m = minorStates[minorKeys[i]];
      if (!m.name || countryNames[m.name]) {
        return false;
      }
      countryNames[m.name] = true;
      if (m.rulerName) {
        if (rulerNames[m.rulerName]) {
          return false;
        }
        rulerNames[m.rulerName] = true;
      }
    }

    for (i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      if (!n.name || nodeNames[n.name]) {
        return false;
      }
      nodeNames[n.name] = true;
    }

    return true;
  }

  function sortFailedIds(ids) {
    var seen = {};
    var unique = [];
    var i;
    for (i = 0; i < ids.length; i += 1) {
      if (!seen[ids[i]]) {
        seen[ids[i]] = true;
        unique.push(ids[i]);
      }
    }
    return unique.sort(Game.Balance._metrics.compareIds);
  }

  /**
   * 執行完整可玩性檢查（第 8 節規格）
   * @param {Object} world
   * @param {Object} C 常數表，必須由呼叫端明確傳入
   * @returns {Object}
   */
  function check(world, C) {
    var constError = validateConstants(C);
    if (constError !== null) {
      return {
        pass: false,
        constError: constError,
        world: [],
        countries: {},
        failedIds: ['W9']
      };
    }

    var M = Game.Balance._metrics;
    var countryEvaluator = Game.Balance._country;
    var truth = (world && world.truth) ? world.truth : { countries: {}, minorStates: {}, relations: {} };
    var truthCountries = truth.countries || {};
    var minorStates = truth.minorStates || {};
    var majorIds = Object.keys(truthCountries).sort(M.compareIds);
    var minorIds = Object.keys(minorStates).sort(M.compareIds);
    var allCountryIds = majorIds.concat(minorIds);

    var travel = M.buildTravelMatrix(world || {}, C);
    var enemiesMap = {};
    var reachableMap = {};
    var allySetsMap = {};
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      enemiesMap[cid] = M.getEnemies(majorIds, truth, travel, cid, C);
      reachableMap[cid] = M.getReachableIds(allCountryIds, travel, cid, C);
    }

    var countryMetrics = {};
    var tierPopSum = {};
    var tierPopCount = {};
    var wedgeMap = {};
    var wedgeCount = 0;

    for (i = 0; i < majorIds.length; i += 1) {
      var id = majorIds[i];
      var c = truthCountries[id];
      allySetsMap[id] = M.getAllySets(majorIds, truth, travel, enemiesMap, id, C);

      var enemies = enemiesMap[id];
      var fort = M.getFort(travel, enemies, id);
      var capDef = M.getCapitalDefense(travel, id);
      var defense = M.getDefense(c, capDef, fort, C);
      var allySupport = M.getAllySupport(truthCountries, enemiesMap, allySetsMap[id].trueAllies, allySetsMap[id].potential, id, C);
      var totalDef = defense + allySupport;

      var maxEnemyCommit = 0;
      var maxEnemyTroops = 0;
      var sumEnemyCommit = 0;
      var j;
      for (j = 0; j < enemies.length; j += 1) {
        var eid = enemies[j];
        var commit = M.getCommitTroops(truthCountries, enemiesMap, eid, id, C);
        if (commit > maxEnemyCommit) {
          maxEnemyCommit = commit;
        }
        if (truthCountries[eid].troops > maxEnemyTroops) {
          maxEnemyTroops = truthCountries[eid].troops;
        }
        sumEnemyCommit += commit;
      }

      var cOneVal = enemies.length === 0 ? 0 : (totalDef > 0 ? maxEnemyCommit / totalDef : Infinity);
      var cTwoVal = enemies.length === 0 ? 0 : (totalDef > 0 ? (sumEnemyCommit * C.COMBINED_DISCOUNT) / totalDef : Infinity);

      countryMetrics[id] = {
        fort: fort,
        defense: defense,
        allySupport: allySupport,
        maxEnemyCommit: maxEnemyCommit,
        maxEnemyTroops: maxEnemyTroops,
        cOneVal: cOneVal,
        cTwoVal: cTwoVal,
        reachableCount: reachableMap[id].length
      };

      tierPopSum[c.tier] = (tierPopSum[c.tier] || 0) + c.population;
      tierPopCount[c.tier] = (tierPopCount[c.tier] || 0) + 1;

      var strongNeighbors = M.getStrongNeighborCount(majorIds, truthCountries, travel, enemies, id, C);
      var isWedge = c.tier >= C.WEAK_TIER_MIN && strongNeighbors >= C.WEDGE_STRONG_NEIGHBORS_MIN;
      wedgeMap[id] = isWedge;
      if (isWedge) {
        wedgeCount += 1;
      }
    }

    var tierAvgPop = {};
    var tierKeys = Object.keys(tierPopSum);
    for (i = 0; i < tierKeys.length; i += 1) {
      var tk = tierKeys[i];
      tierAvgPop[tk] = tierPopSum[tk] / tierPopCount[tk];
    }

    var ctx = {
      travel: travel,
      enemiesMap: enemiesMap,
      reachableMap: reachableMap,
      allySetsMap: allySetsMap,
      countryMetrics: countryMetrics,
      tierAvgPop: tierAvgPop
    };

    // 世界層級檢查 W0~W8
    var worldChecks = [];
    var majorCount = majorIds.length;
    worldChecks.push({
      id: 'W0',
      value: majorCount,
      threshold: [C.MAJOR_COUNT_MIN, C.MAJOR_COUNT_MAX],
      pass: majorCount >= C.MAJOR_COUNT_MIN && majorCount <= C.MAJOR_COUNT_MAX
    });

    var mapConnected = isMapConnected(world ? world.map : null);
    worldChecks.push({ id: 'W1', value: mapConnected ? 1 : 0, threshold: 1, pass: mapConnected });

    var uniqueNames = checkUniqueNames(world || {});
    worldChecks.push({ id: 'W2', value: uniqueNames ? 1 : 0, threshold: 1, pass: uniqueNames });

    var tierCounts = {};
    var rangeKeys = Object.keys(C.TIER_COUNT_RANGE);
    for (i = 0; i < rangeKeys.length; i += 1) {
      tierCounts[rangeKeys[i]] = 0;
    }
    var totalTroops = 0;
    var maxTroops = 0;
    var expansionistCount = 0;
    for (i = 0; i < majorIds.length; i += 1) {
      var mc = truthCountries[majorIds[i]];
      tierCounts[mc.tier] = (tierCounts[mc.tier] || 0) + 1;
      totalTroops += mc.troops;
      if (mc.troops > maxTroops) {
        maxTroops = mc.troops;
      }
      if (mc.expansionist === true) {
        expansionistCount += 1;
      }
    }
    var tierPass = true;
    for (i = 0; i < rangeKeys.length; i += 1) {
      var rk = rangeKeys[i];
      var r = C.TIER_COUNT_RANGE[rk];
      var cnt = tierCounts[rk] || 0;
      if (cnt < r[0] || cnt > r[1]) {
        tierPass = false;
        break;
      }
    }
    worldChecks.push({ id: 'W3', value: tierCounts, threshold: C.TIER_COUNT_RANGE, pass: tierPass });

    worldChecks.push({
      id: 'W4',
      value: wedgeCount,
      threshold: [C.WEDGE_MIN, C.WEDGE_MAX],
      pass: wedgeCount >= C.WEDGE_MIN && wedgeCount <= C.WEDGE_MAX
    });

    var hegemonShare = totalTroops > 0 ? maxTroops / totalTroops : 0;
    worldChecks.push({
      id: 'W5',
      value: hegemonShare,
      threshold: C.HEGEMON_SHARE_MAX,
      pass: hegemonShare <= C.HEGEMON_SHARE_MAX
    });

    var hostilePairs = 0;
    var idxA;
    var idxB;
    for (idxA = 0; idxA < majorIds.length; idxA += 1) {
      for (idxB = idxA + 1; idxB < majorIds.length; idxB += 1) {
        var idA = majorIds[idxA];
        var idB = majorIds[idxB];
        if (M.isHostileOrFeud(truth, idA, idB) || M.isHostileOrFeud(truth, idB, idA)) {
          hostilePairs += 1;
        }
      }
    }
    worldChecks.push({
      id: 'W6',
      value: hostilePairs,
      threshold: C.MIN_HOSTILE_PAIRS,
      pass: hostilePairs >= C.MIN_HOSTILE_PAIRS
    });

    var enemySum = 0;
    for (i = 0; i < majorIds.length; i += 1) {
      enemySum += enemiesMap[majorIds[i]].length;
    }
    var avgEnemies = majorCount > 0 ? enemySum / majorCount : 0;
    worldChecks.push({
      id: 'W7',
      value: avgEnemies,
      threshold: C.MAX_AVG_ENEMIES,
      pass: avgEnemies <= C.MAX_AVG_ENEMIES
    });

    worldChecks.push({
      id: 'W8',
      value: expansionistCount,
      threshold: [C.EXPANSIONIST_MIN, C.EXPANSIONIST_MAX],
      pass: expansionistCount >= C.EXPANSIONIST_MIN && expansionistCount <= C.EXPANSIONIST_MAX
    });

    worldChecks.push({ id: 'W9', value: 1, threshold: 1, pass: true });

    var failedIds = [];
    for (i = 0; i < worldChecks.length; i += 1) {
      if (!worldChecks[i].pass) {
        failedIds.push(worldChecks[i].id);
      }
    }

    // 單國檢查
    var countriesResult = {};
    for (i = 0; i < majorIds.length; i += 1) {
      var mId = majorIds[i];
      var res = countryEvaluator.evaluateCountry(world, ctx, mId, wedgeMap[mId], C);
      countriesResult[mId] = res;
      for (j = 0; j < res.checks.length; j += 1) {
        if (!res.checks[j].pass) {
          failedIds.push(res.checks[j].id);
        }
      }
    }

    // 世界級公開物件根部也掃描是否外洩真相欄位
    if (world && world.public && Game.Balance._public.scanObjectForTruthLeaks(world.public, [])) {
      failedIds.push('V3');
    }

    var sortedFailed = sortFailedIds(failedIds);
    return {
      pass: sortedFailed.length === 0,
      constError: null,
      world: worldChecks,
      countries: countriesResult,
      failedIds: sortedFailed
    };
  }

  Game.Balance.check = check;
})(window.Game);
