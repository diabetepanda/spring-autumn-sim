/**
 * logic/worldgen_diplomacy.js
 * 負責生成隱藏真相關係網、擴張野心、內部隱憂與政治地位。
 * 所有關係與數值僅存在於 truth；公開檔案由 stateprofile.js 依此推導且不可說謊。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  var RISK_TEMPLATES = [
    { clueTag: 'risk_regent', desc: '卿大夫掌兵權日久，朝堂政令漸出私門' },
    { clueTag: 'risk_succession', desc: '儲君未定而諸公子各結黨羽，宮廷暗流湧動' },
    { clueTag: 'risk_clan', desc: '公室旁支封邑坐大，常託病不赴朝會' },
    { clueTag: 'risk_unrest', desc: '連年築城徵發甚急，國人私語怨望' }
  ];

  function compareIds(a, b) {
    if (a < b) {
      return -1;
    }
    if (a > b) {
      return 1;
    }
    return 0;
  }

  function ensureRel(relations, fromId, toId) {
    if (!relations[fromId]) {
      relations[fromId] = {};
    }
    if (!relations[fromId][toId]) {
      relations[fromId][toId] = {};
    }
    return relations[fromId][toId];
  }

  function setHostilePair(relations, aId, bId, isFeud, feuds, directedOnly) {
    var rAB = ensureRel(relations, aId, bId);
    rAB.hostile = true;
    if (isFeud) {
      rAB.feud = true;
      if (feuds[aId].indexOf(bId) === -1) {
        feuds[aId].push(bId);
      }
    }
    if (!directedOnly) {
      var rBA = ensureRel(relations, bId, aId);
      rBA.hostile = true;
      if (isFeud) {
        rBA.feud = true;
        if (feuds[bId].indexOf(aId) === -1) {
          feuds[bId].push(aId);
        }
      }
    }
  }

  function isHostile(relations, aId, bId) {
    var relAB = relations[aId] && relations[aId][bId];
    var relBA = relations[bId] && relations[bId][aId];
    return Boolean((relAB && (relAB.hostile || relAB.feud)) || (relBA && (relBA.hostile || relBA.feud)));
  }

  function generateDiplomacy(rng, mapData, truthCountries, minorStates, C) {
    var M = Game.Balance._metrics;
    var tempWorld = { map: mapData, truth: { countries: truthCountries, minorStates: minorStates } };
    var travel = M.buildTravelMatrix(tempWorld, C);

    var majorIds = Object.keys(truthCountries).sort(compareIds);
    var relations = {};
    var feuds = {};
    var expansionist = {};
    var i;
    var j;

    for (i = 0; i < majorIds.length; i += 1) {
      relations[majorIds[i]] = {};
      feuds[majorIds[i]] = [];
    }

    var threatReach = {};
    var allyReach = {};
    for (i = 0; i < majorIds.length; i += 1) {
      var idA = majorIds[i];
      threatReach[idA] = [];
      allyReach[idA] = [];
      for (j = 0; j < majorIds.length; j += 1) {
        var idB = majorIds[j];
        if (idA === idB) {
          continue;
        }
        var tBA = M.getTravelTime(travel, idB, idA);
        if (tBA <= C.THREAT_REACH_MONTHS) {
          threatReach[idA].push(idB);
        }
        if (tBA <= C.ALLY_REACH_MONTHS) {
          allyReach[idA].push(idB);
        }
      }
    }

    // 1. 決定 2~5 個擴張野心國
    var expCount = rng.int(C.EXPANSIONIST_MIN, C.EXPANSIONIST_MAX);
    var expCandidates = majorIds.filter(function (id) {
      return truthCountries[id].tier <= 3;
    });
    expCandidates = rng.shuffle(expCandidates);
    for (i = 0; i < expCount && i < expCandidates.length; i += 1) {
      var eid = expCandidates[i];
      truthCountries[eid].expansionist = true;
      var targets = threatReach[eid].filter(function (tid) {
        return truthCountries[tid].tier > truthCountries[eid].tier;
      });
      if (targets.length > 0) {
        var pickedTarget = rng.pick(targets);
        truthCountries[eid].expansionTargetId = pickedTarget;
        expansionist[eid] = [pickedTarget];
      }
    }

    // 2. 強國之間建立世仇與互相牽制（保證 W6 與 P5）
    var strongIds = majorIds.filter(function (id) {
      return truthCountries[id].tier <= C.STRONG_TIER_MAX;
    });
    var hostilePairsCount = 0;

    for (i = 0; i < strongIds.length; i += 1) {
      for (j = i + 1; j < strongIds.length; j += 1) {
        var sA = strongIds[i];
        var sB = strongIds[j];
        if (M.getTravelTime(travel, sA, sB) <= C.THREAT_REACH_MONTHS &&
            M.getTravelTime(travel, sB, sA) <= C.THREAT_REACH_MONTHS) {
          if (rng.bool(0.85)) {
            setHostilePair(relations, sA, sB, rng.bool(0.85), feuds, false);
            hostilePairsCount += 1;
          }
        }
      }
    }

    // 確保每個強國至少有 1 個鄰近世仇（D7），使強國必然滿足 MIN_DISADV_STRONG >= 2（D4 + D7）
    for (i = 0; i < strongIds.length; i += 1) {
      var sid = strongIds[i];
      if (feuds[sid].length === 0 && threatReach[sid].length > 0) {
        var nonWeakPeers = threatReach[sid].filter(function (oid) {
          return truthCountries[oid].tier <= 3;
        });
        var foePick = nonWeakPeers.length > 0 ? rng.pick(nonWeakPeers) : rng.pick(threatReach[sid]);
        if (foePick) {
          setHostilePair(relations, sid, foePick, true, feuds, false);
          hostilePairsCount += 1;
        }
      }
    }

    // 3. 識別夾縫小邦：安排兩強互相牽制（P5），並維持生存平衡
    var weakIds = majorIds.filter(function (id) {
      return truthCountries[id].tier >= C.WEAK_TIER_MIN;
    });
    var isWedgeMap = {};

    for (i = 0; i < weakIds.length; i += 1) {
      var wid = weakIds[i];
      var nearStrongs = threatReach[wid].filter(function (oid) {
        return truthCountries[oid].tier <= C.STRONG_TIER_MAX;
      });
      if (nearStrongs.length >= C.WEDGE_STRONG_NEIGHBORS_MIN) {
        isWedgeMap[wid] = true;
        var aggressor = nearStrongs[0];
        var counter = nearStrongs[1];
        setHostilePair(relations, aggressor, wid, true, feuds, true);
        hostilePairsCount += 1;

        var ratio = truthCountries[aggressor].troops / truthCountries[counter].troops;
        if (ratio >= (1 / C.MUTUAL_DETER_RATIO) && ratio <= C.MUTUAL_DETER_RATIO &&
            M.getTravelTime(travel, counter, aggressor) <= C.THREAT_REACH_MONTHS) {
          setHostilePair(relations, counter, wid, false, feuds, true);
          setHostilePair(relations, aggressor, counter, true, feuds, false);
          hostilePairsCount += 2;
        }
      }
    }

    // 4. 在非夾縫國家間建立適量敵對與世仇，同時控制平均敵國數（W7）
    var enemyBudget = {};
    for (i = 0; i < majorIds.length; i += 1) {
      enemyBudget[majorIds[i]] = 0;
    }

    var allPairs = [];
    for (i = 0; i < majorIds.length; i += 1) {
      for (j = i + 1; j < majorIds.length; j += 1) {
        var u = majorIds[i];
        var v = majorIds[j];
        if (isHostile(relations, u, v)) {
          continue;
        }
        if (M.getTravelTime(travel, u, v) <= C.THREAT_REACH_MONTHS &&
            M.getTravelTime(travel, v, u) <= C.THREAT_REACH_MONTHS) {
          allPairs.push([u, v]);
        }
      }
    }
    allPairs = rng.shuffle(allPairs);

    for (i = 0; i < allPairs.length; i += 1) {
      var p = allPairs[i];
      var aId = p[0];
      var bId = p[1];
      if (isWedgeMap[aId] || isWedgeMap[bId]) {
        continue;
      }
      var weakVsStrong = (truthCountries[aId].tier >= C.WEAK_TIER_MIN && truthCountries[bId].tier <= C.STRONG_TIER_MAX) ||
        (truthCountries[bId].tier >= C.WEAK_TIER_MIN && truthCountries[aId].tier <= C.STRONG_TIER_MAX);
      if (weakVsStrong) {
        continue;
      }
      var needMorePairs = hostilePairsCount < C.MIN_HOSTILE_PAIRS + 3;
      // 避開讓已經吃緊的弱國背上過度敵視
      if ((needMorePairs || rng.bool(0.25)) && enemyBudget[aId] < 1 && enemyBudget[bId] < 1) {
        var oneWay = rng.bool(0.35);
        setHostilePair(relations, aId, bId, rng.bool(0.65), feuds, oneWay);
        enemyBudget[bId] += 1;
        if (!oneWay) {
          enemyBudget[aId] += 1;
        }
        hostilePairsCount += 1;
      }
    }

    // 5. 外交聯姻／質子（Potential -> P2）與真實盟約（TrueAllies -> P1, A3=+2）
    var allyPairs = [];
    for (i = 0; i < majorIds.length; i += 1) {
      for (j = i + 1; j < majorIds.length; j += 1) {
        var c1 = majorIds[i];
        var c2 = majorIds[j];
        if (isHostile(relations, c1, c2)) {
          continue;
        }
        if (M.getTravelTime(travel, c1, c2) <= C.ALLY_REACH_MONTHS &&
            M.getTravelTime(travel, c2, c1) <= C.ALLY_REACH_MONTHS) {
          allyPairs.push([c1, c2]);
        }
      }
    }
    allyPairs = rng.shuffle(allyPairs);

    var trueAllyCount = {};
    var potentialLinkCount = {};
    for (i = 0; i < majorIds.length; i += 1) {
      trueAllyCount[majorIds[i]] = 0;
      potentialLinkCount[majorIds[i]] = 0;
    }

    allyPairs.sort(function (pa, pb) {
      var aWedge = (isWedgeMap[pa[0]] || isWedgeMap[pa[1]]) ? 0 : 1;
      var bWedge = (isWedgeMap[pb[0]] || isWedgeMap[pb[1]]) ? 0 : 1;
      return aWedge - bWedge;
    });

    function hasSurplusFood(mc) {
      return (mc.foodYield / (mc.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR)) >= C.FOOD_SURPLUS_MIN;
    }

    function isTightFood(mc) {
      return (mc.foodYield / (mc.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR)) < C.FOOD_TIGHT_MAX;
    }

    for (i = 0; i < allyPairs.length; i += 1) {
      var pairA = allyPairs[i][0];
      var pairB = allyPairs[i][1];
      var aW = isWedgeMap[pairA];
      var bW = isWedgeMap[pairB];
      var aWeak = truthCountries[pairA].tier >= C.WEAK_TIER_MIN;
      var bWeak = truthCountries[pairB].tier >= C.WEAK_TIER_MIN;

      // 夾縫小邦優先獲得 1 位真實盟友（提供 A(c) 防禦力與 P1）
      if ((aW || bW) && trueAllyCount[pairA] === 0 && trueAllyCount[pairB] < 2) {
        var r1 = ensureRel(relations, pairA, pairB);
        var r2 = ensureRel(relations, pairB, pairA);
        r1.alliance = true;
        r2.alliance = true;
        r1.effective = true;
        r2.effective = true;
        trueAllyCount[pairA] += 1;
        trueAllyCount[pairB] += 1;
        continue;
      }

      // 沒有餘糧（缺少 A1）的中小國優先給予真實盟約（補上 A3），避免 C6 零優勢
      var aNeedsAdv = truthCountries[pairA].tier >= 3 && !hasSurplusFood(truthCountries[pairA]) && trueAllyCount[pairA] === 0;
      var bNeedsAdv = truthCountries[pairB].tier >= 3 && !hasSurplusFood(truthCountries[pairB]) && trueAllyCount[pairB] === 0;

      if ((aNeedsAdv || bNeedsAdv) && trueAllyCount[pairA] < 2 && trueAllyCount[pairB] < 2) {
        var ar1 = ensureRel(relations, pairA, pairB);
        var ar2 = ensureRel(relations, pairB, pairA);
        ar1.alliance = true;
        ar2.alliance = true;
        ar1.effective = true;
        ar2.effective = true;
        trueAllyCount[pairA] += 1;
        trueAllyCount[pairB] += 1;
        continue;
      }

      if (potentialLinkCount[pairA] === 0 || potentialLinkCount[pairB] === 0) {
        if (rng.bool(aWeak || bWeak ? 0.85 : 0.45)) {
          var m1 = ensureRel(relations, pairA, pairB);
          var m2 = ensureRel(relations, pairB, pairA);
          if (rng.bool(0.65)) {
            m1.marriage = true;
            m2.marriage = true;
          } else {
            m1.hostage = true;
            m2.hostage = true;
          }
          potentialLinkCount[pairA] += 1;
          potentialLinkCount[pairB] += 1;
          continue;
        }
      }

      if (!aWeak && !bWeak && trueAllyCount[pairA] === 0 && trueAllyCount[pairB] === 0 && rng.bool(0.18)) {
        var al1 = ensureRel(relations, pairA, pairB);
        var al2 = ensureRel(relations, pairB, pairA);
        al1.alliance = true;
        al2.alliance = true;
        al1.effective = true;
        al2.effective = true;
        trueAllyCount[pairA] += 1;
        trueAllyCount[pairB] += 1;
      }
    }

    // 兜底：若仍有中小國既無盟約亦無聯姻，或夾縫國仍缺結盟，替它補齊聯姻／盟約
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var peerList = allyReach[cid].filter(function (pid) {
        return !isHostile(relations, cid, pid);
      });
      if (peerList.length === 0) {
        continue;
      }
      if (truthCountries[cid].tier >= 3 && !hasSurplusFood(truthCountries[cid]) && trueAllyCount[cid] === 0) {
        var allyPeer = peerList[0];
        var existing = ensureRel(relations, cid, allyPeer);
        var existingRev = ensureRel(relations, allyPeer, cid);
        existing.alliance = true;
        existingRev.alliance = true;
        existing.effective = true;
        existingRev.effective = true;
        trueAllyCount[cid] += 1;
        trueAllyCount[allyPeer] += 1;
      } else if (trueAllyCount[cid] === 0 && potentialLinkCount[cid] === 0) {
        var partner = peerList[0];
        var pm1 = ensureRel(relations, cid, partner);
        var pm2 = ensureRel(relations, partner, cid);
        pm1.marriage = true;
        pm2.marriage = true;
        potentialLinkCount[cid] += 1;
        potentialLinkCount[partner] += 1;
      }
      if (isWedgeMap[cid] && potentialLinkCount[cid] === 0) {
        var wPartner = peerList.filter(function (pid) {
          var r = ensureRel(relations, cid, pid);
          return !r.alliance;
        })[0];
        if (wPartner) {
          var wp1 = ensureRel(relations, cid, wPartner);
          var wp2 = ensureRel(relations, wPartner, cid);
          wp1.marriage = true;
          wp2.marriage = true;
          potentialLinkCount[cid] += 1;
          potentialLinkCount[wPartner] += 1;
        }
      }
    }

    // 6~7. 配置背景小邦庇護與各國內部隱憂
    Game.WorldGen._internal.assignMinorsAndRisks(
      rng,
      truthCountries,
      minorStates,
      feuds,
      isWedgeMap,
      trueAllyCount,
      C
    );

    return {
      relations: relations,
      feuds: feuds,
      expansionist: expansionist
    };
  }

  Game.WorldGen._diplomacy = {
    generateDiplomacy: generateDiplomacy
  };
})(window.Game);
