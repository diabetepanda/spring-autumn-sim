/**
 * logic/balance_paths.js
 * 可玩性檢查第 3 節：活路類型判定純函式（P1~P6）與宗主吞併／庇護判定。
 * 嚴格遵守 S4：除 0、1、-1 外不得出現任何數字字面值，所有常數一律從 C 讀取。
 */
(function (Game) {
  'use strict';

  function hasAnnexAmbition(truth, suzerainId, targetId, M) {
    var relST = M.getRelation(truth, suzerainId, targetId);
    if (relST && relST.annexAmbition === true) {
      return true;
    }
    var expList = (truth.expansionist && truth.expansionist[suzerainId]) ? truth.expansionist[suzerainId] : null;
    if (Array.isArray(expList) && expList.indexOf(targetId) !== -1) {
      return true;
    }
    var c = truth.countries && truth.countries[suzerainId];
    if (c && c.expansionist === true && c.expansionTargetId === targetId) {
      return true;
    }
    return false;
  }

  function hasStrongerSincereProtector(world, truthCountries, targetCountry, actorTroops, M) {
    var truth = world.truth;
    if (targetCountry.isMinor) {
      if (targetCountry.protectorId && targetCountry.protectorSincere === true) {
        var prot = truthCountries[targetCountry.protectorId];
        if (prot && prot.troops > actorTroops) {
          return true;
        }
      }
      return false;
    }
    var majorIds = Object.keys(truthCountries);
    var i;
    for (i = 0; i < majorIds.length; i += 1) {
      var pid = majorIds[i];
      if (pid === targetCountry.id) {
        continue;
      }
      if (M.isSincereSuzerain(truth, pid, targetCountry.id) && truthCountries[pid].troops > actorTroops) {
        return true;
      }
    }
    return false;
  }

  /**
   * 判定國家命中之活路類型 P1~P6（每類至多算一次）
   */
  function evaluatePaths(world, ctx, countryId, C) {
    var M = Game.Balance._metrics;
    var truth = world.truth;
    var truthCountries = truth.countries;
    var minorStates = truth.minorStates || {};
    var c = truthCountries[countryId];
    var enemies = ctx.enemiesMap[countryId] || [];
    var allySets = ctx.allySetsMap[countryId];
    var reachableIds = ctx.reachableMap[countryId] || [];
    var paths = [];
    var i;

    if (allySets.trueAllies.length >= 1) {
      paths.push('P1');
    }
    if (allySets.potential.length >= C.MIN_RECRUITABLE) {
      paths.push('P2');
    }

    var canAnnex = false;
    for (i = 0; i < reachableIds.length; i += 1) {
      var targetId = reachableIds[i];
      var target = truthCountries[targetId] || minorStates[targetId];
      if (!target) {
        continue;
      }
      var isMinorTarget = Boolean(target.isMinor) || target.tier >= C.MINOR_TIER_MIN;
      if (!isMinorTarget) {
        continue;
      }
      var capDef = M.getCapitalDefense(ctx.travel, targetId);
      var targetFort = target.isMinor ? 0 : M.getFort(ctx.travel, ctx.enemiesMap[targetId] || [], targetId);
      var targetDef = M.getDefense(target, capDef, targetFort, C);
      if (c.troops >= targetDef * C.ANNEX_RATIO &&
          !hasStrongerSincereProtector(world, truthCountries, target, c.troops, M)) {
        canAnnex = true;
        break;
      }
    }
    if (canAnnex) {
      paths.push('P3');
    }

    var mData = ctx.countryMetrics[countryId];
    if (mData.fort >= C.FORTRESS_MIN && mData.defense >= mData.maxEnemyCommit * C.FORTRESS_HOLD_RATIO) {
      paths.push('P4');
    }

    if (enemies.length >= 1) {
      var sortedEnemies = enemies.slice().sort(function (a, b) {
        var diff = truthCountries[b].troops - truthCountries[a].troops;
        if (diff !== 0) {
          return diff;
        }
        return M.compareIds(a, b);
      });
      var topFirst = sortedEnemies[0];
      var topSecond = sortedEnemies[1];
      if (topFirst && topSecond) {
        if (M.isHostileOrFeud(truth, topFirst, topSecond) && M.isHostileOrFeud(truth, topSecond, topFirst)) {
          var ratio = truthCountries[topFirst].troops / truthCountries[topSecond].troops;
          if (ratio >= (1 / C.MUTUAL_DETER_RATIO) && ratio <= C.MUTUAL_DETER_RATIO) {
            paths.push('P5');
          }
        }
      }
    }

    var canRely = false;
    for (i = 0; i < reachableIds.length; i += 1) {
      var bigId = reachableIds[i];
      var big = truthCountries[bigId];
      if (!big || big.tier > C.STRONG_TIER_MAX) {
        continue;
      }
      if (M.hasMutualPeace(truth, countryId, bigId) && !hasAnnexAmbition(truth, bigId, countryId, M)) {
        canRely = true;
        break;
      }
    }
    if (canRely) {
      paths.push('P6');
    }

    return paths;
  }

  Game.Balance._paths = {
    hasAnnexAmbition: hasAnnexAmbition,
    evaluatePaths: evaluatePaths
  };
})(window.Game);
