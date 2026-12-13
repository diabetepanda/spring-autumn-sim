/**
 * logic/pressure_covet.js
 * 4B-4 A1 鄰國覬覦分數計算、邊境鄰接查詢與同時對玩家開戰／威脅上限檢查。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function PC() { return Game.Pressure.DEFAULT_CONST; }

  function getDifficulty(state) {
    var pc = PC();
    var d = state && state.difficulty ? state.difficulty : pc.DEFAULT_DIFFICULTY;
    return pc.DIFFICULTY_PROFILES[d] ? d : pc.DEFAULT_DIFFICULTY;
  }

  function getProfile(state) {
    return PC().DIFFICULTY_PROFILES[getDifficulty(state)];
  }

  function findBorderPair(world, state, aiCid, targetCid, B) {
    var u = U();
    var aiNodes = u.ownedNodes(state, aiCid);
    var tgtNodes = u.ownedNodes(state, targetCid);
    if (!aiNodes.length || !tgtNodes.length) {
      return { bordering: false, aiBorderNodeId: null, targetBorderNodeId: null, distMonths: 99 };
    }
    var tgtSet = {};
    var i;
    for (i = 0; i < tgtNodes.length; i += 1) { tgtSet[tgtNodes[i]] = true; }
    var g = Game.War._routes.getGraph(world, B);
    var bestBorder = null;
    for (i = 0; i < aiNodes.length; i += 1) {
      var an = aiNodes[i];
      var edges = g.adj[an] || [];
      var j;
      for (j = 0; j < edges.length; j += 1) {
        var ed = edges[j];
        if (!tgtSet[ed.to]) { continue; }
        var isCap = state.nodeTypes[ed.to] === '都' ? 1 : 0;
        if (!bestBorder || ed.baseMonths < bestBorder.distMonths ||
            (Math.abs(ed.baseMonths - bestBorder.distMonths) < 1e-6 && isCap < bestBorder.isCap)) {
          bestBorder = {
            bordering: true,
            aiBorderNodeId: an,
            targetBorderNodeId: ed.to,
            distMonths: ed.baseMonths,
            isCap: isCap
          };
        }
      }
    }
    if (bestBorder) { return bestBorder; }
    var bestTarget = tgtNodes[0];
    var bestDist = Game.War._routes.minBaseDistance(world, bestTarget, aiNodes, B);
    for (i = 1; i < tgtNodes.length; i += 1) {
      var d = Game.War._routes.minBaseDistance(world, tgtNodes[i], aiNodes, B);
      if (d < bestDist) { bestDist = d; bestTarget = tgtNodes[i]; }
    }
    return {
      bordering: false,
      aiBorderNodeId: u.capitalOf(state, aiCid),
      targetBorderNodeId: bestTarget,
      distMonths: bestDist
    };
  }

  function hasTruthFeud(world, state, a, b) {
    var wr = (world && world.truth && world.truth.relations) ? world.truth.relations : {};
    var rAB = wr[a] && wr[a][b];
    var rBA = wr[b] && wr[b][a];
    if ((rAB && (rAB.feud || rAB.hostile)) || (rBA && (rBA.feud || rBA.hostile))) { return true; }
    var dr = state.dynamicRelations || {};
    return Boolean((dr[a] && dr[a][b] && dr[a][b].hostile) || (dr[b] && dr[b][a] && dr[b][a].hostile));
  }

  function hasRecentWar(state, a, b, lookbackMonths) {
    var wars = (state.war && Array.isArray(state.war.wars)) ? state.war.wars : [];
    var cur = state.absMonth || 1;
    var i;
    for (i = 0; i < wars.length; i += 1) {
      var w = wars[i];
      if ((w.sideA === a && w.sideB === b) || (w.sideA === b && w.sideB === a)) {
        if (w.active || (cur - (w.endAbsMonth || w.startAbsMonth || 0)) <= lookbackMonths) {
          return true;
        }
      }
    }
    return false;
  }

  function getGrudgeInfo(state, aiCid, targetCid) {
    var g = state && state.war && state.war.pressure && state.war.pressure.grudges
      ? (state.war.pressure.grudges[aiCid] && state.war.pressure.grudges[aiCid][targetCid]) : null;
    if (!g) { return { score: 0, betrayalCount: 0 }; }
    var age = Math.max(0, (state.absMonth || 1) - (g.lastAbsMonth || 0));
    if (age > PC().COVET_GRUDGE_LOOKBACK_MONTHS) { return { score: 0, betrayalCount: 0 }; }
    return g;
  }

  function recordGrudge(state, aiCid, targetCid, absMonth, delta, isBetrayal) {
    if (!state || !state.war || !state.war.pressure || !aiCid || !targetCid || aiCid === targetCid) { return; }
    var grudges = state.war.pressure.grudges;
    if (!grudges[aiCid]) { grudges[aiCid] = {}; }
    var cur = grudges[aiCid][targetCid] || { score: 0, lastAbsMonth: absMonth, betrayalCount: 0 };
    cur.score = Math.min(40, (cur.score || 0) + (delta || 10));
    cur.lastAbsMonth = absMonth;
    if (isBetrayal) { cur.betrayalCount = (cur.betrayalCount || 0) + 1; }
    grudges[aiCid][targetCid] = cur;
  }

  /** 計算 aiCid 對 targetCid 之覬覦分數（純函式，含六大因子） */
  function computeCovetScore(world, state, aiCid, targetCid, B, W, pcOpt) {
    var u = U();
    var pc = pcOpt || PC();
    var aiCd = state.countries[aiCid];
    var tCd = state.countries[targetCid];
    if (!aiCd || aiCd.eliminated || !tCd || tCd.eliminated || aiCid === targetCid) {
      return { targetCountryId: targetCid, score: 0, bordering: false, aiBorderNodeId: null, targetBorderNodeId: null, factors: {} };
    }

    var bp = findBorderPair(world, state, aiCid, targetCid, B);
    if (!bp.targetBorderNodeId || bp.distMonths > pc.COVET_REACH_MAX_MONTHS) {
      return { targetCountryId: targetCid, score: 0, bordering: false, aiBorderNodeId: bp.aiBorderNodeId, targetBorderNodeId: bp.targetBorderNodeId, factors: {} };
    }

    var adjScore = bp.bordering ? pc.COVET_ADJACENT_DIRECT : pc.COVET_ADJACENT_NEAR;
    var wealthNorm = Math.min(1.5, ((tCd.treasury || 0) / pc.COVET_WEALTH_TREASURY_REF) * 0.5 +
      ((tCd.foodStock || 0) / pc.COVET_WEALTH_FOOD_REF) * 0.5);
    var wealthScore = Math.max(0, wealthNorm) * pc.COVET_WEIGHT_WEALTH;

    var ratio = (aiCd.troops || 1) / Math.max(1, tCd.troops || 1);
    var weakNorm = u.clamp((ratio - 0.8) / 1.4, 0, 1.5);
    var weakScore = weakNorm * pc.COVET_WEIGHT_TROOP_WEAK;

    var gar = u.garrisonAt(world, state, bp.targetBorderNodeId, W);
    var def = (state.war && state.war.nodeDefenses && typeof state.war.nodeDefenses[bp.targetBorderNodeId] === 'number')
      ? state.war.nodeDefenses[bp.targetBorderNodeId] : 1.0;
    var emptyNorm = u.clamp(1 - (gar * def) / pc.COVET_BORDER_GARRISON_REF, 0, 1);
    var emptyScore = emptyNorm * pc.COVET_WEIGHT_BORDER_EMPTY;

    var grudgeScore = 0;
    if (hasTruthFeud(world, state, aiCid, targetCid)) { grudgeScore += pc.COVET_FEUD_BONUS; }
    if (hasRecentWar(state, aiCid, targetCid, pc.COVET_GRUDGE_LOOKBACK_MONTHS)) { grudgeScore += pc.COVET_RECENT_WAR_BONUS; }
    var gr = getGrudgeInfo(state, aiCid, targetCid);
    if (gr.betrayalCount > 0) { grudgeScore += pc.COVET_BETRAYAL_BONUS; }
    grudgeScore += Math.min(16, gr.score || 0);

    var tCredit = typeof tCd.credit === 'number' ? tCd.credit : 75;
    var creditNorm = u.clamp((pc.COVET_CREDIT_REF - tCredit) / pc.COVET_CREDIT_REF, 0, 1);
    var lowCreditScore = creditNorm * pc.COVET_WEIGHT_LOW_CREDIT;

    var pers = u.personalityOf(world, state, aiCid);
    var persScore = pc.COVET_PERSONALITY_MOD[pers] || 0;
    var expBonus = (world.truth.countries[aiCid] && world.truth.countries[aiCid].expansionist) ? pc.COVET_EXPANSIONIST_BONUS : 0;

    var total = Math.max(0, Math.round(adjScore + wealthScore + weakScore + emptyScore + grudgeScore + lowCreditScore + persScore + expBonus));
    return {
      targetCountryId: targetCid,
      score: total,
      bordering: bp.bordering,
      distMonths: bp.distMonths,
      aiBorderNodeId: bp.aiBorderNodeId,
      targetBorderNodeId: bp.targetBorderNodeId,
      factors: {
        adjacency: Math.round(adjScore),
        wealth: Math.round(wealthScore),
        troopWeakness: Math.round(weakScore),
        borderEmpty: Math.round(emptyScore),
        grudge: Math.round(grudgeScore),
        lowCredit: Math.round(lowCreditScore),
        personality: Math.round(persScore + expBonus)
      }
    };
  }

  function listActivePlayerThreatIds(state, playerCid) {
    var set = {};
    var u = U();
    u.warsOf(state, playerCid).forEach(function (w) {
      var foe = w.sideA === playerCid ? w.sideB : w.sideA;
      if (foe && state.countries[foe] && !state.countries[foe].eliminated) { set[foe] = true; }
    });
    var pr = state.war && state.war.pressure ? state.war.pressure : null;
    if (pr) {
      (pr.massings || []).forEach(function (m) {
        if (m.status === 'massing' && m.targetCid === playerCid) { set[m.aggressorCid] = true; }
      });
      (pr.ultimatums || []).forEach(function (ul) {
        if ((ul.status === 'pending' || ul.status === 'negotiating') && ul.toCountryId === playerCid) {
          set[ul.fromCountryId] = true;
        }
      });
    }
    return Object.keys(set).sort(u.compareIds);
  }

  function countActivePlayerThreats(state, playerCid) {
    return listActivePlayerThreatIds(state, playerCid).length;
  }

  function canThreatenPlayer(state, aiCid, playerCid) {
    if (!state || !aiCid || !playerCid || aiCid === playerCid) { return false; }
    var active = listActivePlayerThreatIds(state, playerCid);
    if (active.indexOf(aiCid) !== -1) { return true; }
    return active.length < getProfile(state).maxConcurrentPlayerWars;
  }

  /** 從分數達標之鄰國中依權重抽選攻伐目標（受同時對玩家開戰上限約束） */
  function pickCovetTarget(world, state, aiCid, playerCid, rng, B, W, pcOpt) {
    var u = U();
    var pc = pcOpt || PC();
    var prof = getProfile(state);
    var ids = u.activeIds(world, state);
    var cands = [];
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var tid = ids[i];
      if (tid === aiCid) { continue; }
      if (u.allianceBetween(state, aiCid, tid) || u.activeTruce(state, aiCid, tid) || u.activeWar(state, aiCid, tid)) { continue; }
      if (tid === playerCid && !canThreatenPlayer(state, aiCid, playerCid)) { continue; }
      var res = computeCovetScore(world, state, aiCid, tid, B, W, pc);
      if (res.score >= prof.covetThreshold && res.targetBorderNodeId) {
        cands.push(res);
      }
    }
    if (!cands.length) { return null; }
    return rng.weightedPick(cands, function (x) { return Math.pow(Math.max(1, x.score), pc.COVET_PICK_EXP); });
  }

  Game.Pressure._covet = {
    getDifficulty: getDifficulty,
    getProfile: getProfile,
    findBorderPair: findBorderPair,
    computeCovetScore: computeCovetScore,
    recordGrudge: recordGrudge,
    listActivePlayerThreatIds: listActivePlayerThreatIds,
    countActivePlayerThreats: countActivePlayerThreats,
    canThreatenPlayer: canThreatenPlayer,
    pickCovetTarget: pickCovetTarget
  };
})(window.Game);
