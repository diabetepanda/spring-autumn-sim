/**
 * logic/balance_metrics.js
 * 可玩性檢查第 1 節外交與兵力衍生量純函式：
 * 方向性 Enemies(x)、可投入兵力 C(a|c)、險要度 Fort(c)、
 * 本國防禦力 D(c)、盟友分類 TrueAllies / Potential 與支援力 A(c)。
 * 嚴格遵守 S4：除 0、1、-1 外不得出現任何數字字面值。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return Game.Balance._travel.compareIds(a, b);
  }

  function buildTravelMatrix(world, C) {
    return Game.Balance._travel.buildTravelMatrix(world, C);
  }

  /**
   * 單方向檢查 fromId 是否在真相中敵視或把 toId 列為世仇（D-005）
   */
  function isHostileOrFeud(truth, fromId, toId) {
    var rels = (truth.relations && truth.relations[fromId]) ? truth.relations[fromId] : {};
    var rel = rels[toId];
    if (rel && (rel.hostile === true || rel.feud === true)) {
      return true;
    }
    var feuds = (truth.feuds && truth.feuds[fromId]) ? truth.feuds[fromId] : [];
    return feuds.indexOf(toId) !== -1;
  }

  function hasFeudDirected(truth, fromId, toId) {
    var rels = (truth.relations && truth.relations[fromId]) ? truth.relations[fromId] : {};
    var rel = rels[toId];
    if (rel && rel.feud === true) {
      return true;
    }
    var feuds = (truth.feuds && truth.feuds[fromId]) ? truth.feuds[fromId] : [];
    return feuds.indexOf(toId) !== -1;
  }

  function hasMutualPeace(truth, aId, bId) {
    return !isHostileOrFeud(truth, aId, bId) && !isHostileOrFeud(truth, bId, aId);
  }

  function getRelation(truth, fromId, toId) {
    var rels = (truth.relations && truth.relations[fromId]) ? truth.relations[fromId] : {};
    return rels[toId] || null;
  }

  function hasFormalAlliance(truth, aId, bId) {
    var relAB = getRelation(truth, aId, bId);
    var relBA = getRelation(truth, bId, aId);
    return Boolean((relAB && relAB.alliance === true) || (relBA && relBA.alliance === true));
  }

  function hasEffectiveAlliance(truth, aId, bId) {
    var relAB = getRelation(truth, aId, bId);
    var relBA = getRelation(truth, bId, aId);
    var hasAlly = Boolean((relAB && relAB.alliance === true) || (relBA && relBA.alliance === true));
    if (!hasAlly) {
      return false;
    }
    if ((relAB && relAB.effective === false) || (relBA && relBA.effective === false)) {
      return false;
    }
    if ((relAB && relAB.secretCollusion === true) || (relBA && relBA.secretCollusion === true)) {
      return false;
    }
    return hasMutualPeace(truth, aId, bId);
  }

  function isSincereSuzerain(truth, suzerainId, vassalId) {
    var relVS = getRelation(truth, vassalId, suzerainId);
    var relSV = getRelation(truth, suzerainId, vassalId);
    var isSuz = Boolean((relVS && relVS.suzerain === true) || (relSV && relSV.vassal === true));
    if (!isSuz) {
      return false;
    }
    if (relSV && (relSV.annexAmbition === true || relSV.sincere === false)) {
      return false;
    }
    if (relVS && relVS.sincereSuzerain === false) {
      return false;
    }
    return hasMutualPeace(truth, suzerainId, vassalId);
  }

  function hasMarriageOrHostage(truth, aId, bId) {
    var relAB = getRelation(truth, aId, bId);
    var relBA = getRelation(truth, bId, aId);
    return Boolean(
      (relAB && (relAB.marriage === true || relAB.hostage === true)) ||
      (relBA && (relBA.marriage === true || relBA.hostage === true))
    );
  }

  function getTravelTime(travel, fromId, toId) {
    if (!travel.matrix[fromId] || !travel.matrix[fromId][toId]) {
      return Infinity;
    }
    return travel.matrix[fromId][toId].time;
  }

  function getEnemies(majorIds, truth, travel, targetId, C) {
    var list = [];
    var i;
    for (i = 0; i < majorIds.length; i += 1) {
      var aId = majorIds[i];
      if (aId === targetId) {
        continue;
      }
      if (isHostileOrFeud(truth, aId, targetId) && getTravelTime(travel, aId, targetId) <= C.THREAT_REACH_MONTHS) {
        list.push(aId);
      }
    }
    return list;
  }

  /**
   * 計算 actorId 對 targetId 的可投入兵力 C(a|c)
   * 注意：預留兵力計算必須排除 targetId 本身（f !== targetId），
   * 因為 targetId 正是 actorId 攻打（或馳援）的對象，不會再額外留兵防範該戰線。
   */
  function getCommitTroops(truthCountries, enemiesMap, actorId, targetId, C) {
    var actor = truthCountries[actorId];
    if (!actor) {
      return 0;
    }
    var actorEnemies = enemiesMap[actorId] || [];
    var reserve = 0;
    var i;
    for (i = 0; i < actorEnemies.length; i += 1) {
      var fId = actorEnemies[i];
      if (fId === targetId) {
        continue;
      }
      var foe = truthCountries[fId];
      if (foe) {
        reserve += C.RESERVE_RATE * foe.troops;
      }
    }
    var minCommit = actor.troops * C.MIN_COMMIT_RATE;
    var netCommit = actor.troops - reserve;
    return netCommit > minCommit ? netCommit : minCommit;
  }

  function getFort(travel, enemiesOfC, countryId) {
    if (!enemiesOfC || enemiesOfC.length === 0) {
      return 0;
    }
    var sum = 0;
    var i;
    for (i = 0; i < enemiesOfC.length; i += 1) {
      var eId = enemiesOfC[i];
      var cell = travel.matrix[eId] && travel.matrix[eId][countryId];
      sum += cell ? cell.fortRatio : 0;
    }
    return sum / enemiesOfC.length;
  }

  function getCapitalDefense(travel, countryId) {
    var capId = travel.capitalNodeByCountry[countryId];
    var node = capId ? travel.nodeById[capId] : null;
    if (node && typeof node.defense === 'number') {
      return node.defense;
    }
    return 1;
  }

  function getDefense(country, capitalDefense, fort, C) {
    return country.troops * capitalDefense * (1 + C.TERRAIN_DEFENSE_BONUS * fort);
  }

  function shareAnyEnemy(enemiesMap, aId, bId) {
    var listA = enemiesMap[aId] || [];
    var listB = enemiesMap[bId] || [];
    var i;
    for (i = 0; i < listA.length; i += 1) {
      if (listB.indexOf(listA[i]) !== -1) {
        return true;
      }
    }
    return false;
  }

  function getAllySets(majorIds, truth, travel, enemiesMap, countryId, C) {
    var trueAllies = [];
    var potential = [];
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var otherId = majorIds[i];
      if (otherId === countryId) {
        continue;
      }
      if (getTravelTime(travel, otherId, countryId) > C.ALLY_REACH_MONTHS) {
        continue;
      }
      if (hasEffectiveAlliance(truth, countryId, otherId) || isSincereSuzerain(truth, otherId, countryId)) {
        trueAllies.push(otherId);
        continue;
      }
      if (hasFormalAlliance(truth, countryId, otherId)) {
        continue;
      }
      if (!hasMutualPeace(truth, countryId, otherId)) {
        continue;
      }
      if (shareAnyEnemy(enemiesMap, countryId, otherId) || hasMarriageOrHostage(truth, countryId, otherId)) {
        potential.push(otherId);
      }
    }

    return {
      trueAllies: trueAllies,
      potential: potential
    };
  }

  function getAllySupport(truthCountries, enemiesMap, trueAllies, potential, countryId, C) {
    var total = 0;
    var i;
    for (i = 0; i < trueAllies.length; i += 1) {
      total += getCommitTroops(truthCountries, enemiesMap, trueAllies[i], countryId, C) * C.ALLY_CONTRIB_RATE;
    }
    for (i = 0; i < potential.length; i += 1) {
      total += getCommitTroops(truthCountries, enemiesMap, potential[i], countryId, C) * C.ALLY_CONTRIB_RATE * C.POTENTIAL_ALLY_RATE;
    }
    return total;
  }

  function getReachableIds(allCountryIds, travel, fromId, C) {
    var list = [];
    var i;
    for (i = 0; i < allCountryIds.length; i += 1) {
      var id = allCountryIds[i];
      if (id === fromId) {
        continue;
      }
      if (getTravelTime(travel, fromId, id) <= C.THREAT_REACH_MONTHS) {
        list.push(id);
      }
    }
    return list;
  }

  function getStrongNeighborCount(majorIds, truthCountries, travel, enemiesOfC, countryId, C) {
    var seen = {};
    var i;
    for (i = 0; i < enemiesOfC.length; i += 1) {
      seen[enemiesOfC[i]] = true;
    }
    for (i = 0; i < majorIds.length; i += 1) {
      var mId = majorIds[i];
      if (mId === countryId) {
        continue;
      }
      if (getTravelTime(travel, countryId, mId) <= C.THREAT_REACH_MONTHS ||
          getTravelTime(travel, mId, countryId) <= C.THREAT_REACH_MONTHS) {
        seen[mId] = true;
      }
    }
    var count = 0;
    var keys = Object.keys(seen);
    for (i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (truthCountries[k] && truthCountries[k].tier <= C.STRONG_TIER_MAX) {
        count += 1;
      }
    }
    return count;
  }

  Game.Balance._metrics = {
    compareIds: compareIds,
    buildTravelMatrix: buildTravelMatrix,
    isHostileOrFeud: isHostileOrFeud,
    hasFeudDirected: hasFeudDirected,
    hasMutualPeace: hasMutualPeace,
    getRelation: getRelation,
    hasFormalAlliance: hasFormalAlliance,
    hasEffectiveAlliance: hasEffectiveAlliance,
    isSincereSuzerain: isSincereSuzerain,
    getTravelTime: getTravelTime,
    getEnemies: getEnemies,
    getCommitTroops: getCommitTroops,
    getFort: getFort,
    getCapitalDefense: getCapitalDefense,
    getDefense: getDefense,
    getAllySets: getAllySets,
    getAllySupport: getAllySupport,
    getReachableIds: getReachableIds,
    getStrongNeighborCount: getStrongNeighborCount
  };
})(window.Game);
