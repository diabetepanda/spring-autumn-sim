/**
 * logic/assault_estimate.js
 * D-042 出兵勝算估計純函式模組（零 DOM、零狀態副作用、零主亂數消耗、零真相讀取）：
 * - estimateAssault：委派 assault_sim.js 沿用實際戰鬥／攻城公式模擬 ESTIMATE_RUNS = 200 次，
 *   輸出以一成為單位之勝算區間與依據（單檔 ≤ 340 行）。
 */
(function (Game) {
  'use strict';

  var CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function formatComma(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** 安全投影單一在職大臣之公開欄位（完全不觸碰隱藏欄位） */
  function projectPublicMinister(state, playerCid, ministerId) {
    var cc = state && state.court && state.court.countries ? state.court.countries[playerCid] : null;
    if (!cc || !Array.isArray(cc.ministers)) { return null; }
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) {
      var m = cc.ministers[i];
      if (m.id !== ministerId) { continue; }
      var signs = (state.court.signs || []).filter(function (s) {
        return s.countryId === playerCid && s.ministerId === m.id && s.arriveAbsMonth <= settledAbs;
      });
      return {
        id: m.id,
        name: m.name,
        title: m.title,
        age: m.age,
        status: m.status,
        publicImage: m.publicImage,
        assignedTroopPct: m.troopShare,
        isCommanding: Boolean(m.commandingArmyId),
        reportStats: {
          correct: m.reportStats ? (m.reportStats.correct || 0) : 0,
          wrong: m.reportStats ? (m.reportStats.wrong || 0) : 0,
          unverified: m.reportStats ? (m.reportStats.unverified || 0) : 0
        },
        arrivedSignCount: signs.length
      };
    }
    return null;
  }

  function listAvailablePublicGenerals(state, playerCid) {
    var cc = state && state.court && state.court.countries ? state.court.countries[playerCid] : null;
    if (!cc || !Array.isArray(cc.ministers)) { return []; }
    var out = [];
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) {
      var m = cc.ministers[i];
      if (m.status === 'active' && !m.commandingArmyId) {
        out.push(projectPublicMinister(state, playerCid, m.id));
      }
    }
    return out;
  }

  function ageExtraHalfWidth(ageMonths, c2) {
    var rules = c2.ESTIMATE_AGE_WIDEN_RULES || [];
    var i;
    for (i = 0; i < rules.length; i += 1) {
      if (ageMonths <= rules[i].maxAgeMonths) { return rules[i].extraHalfWidth; }
    }
    return 0.22;
  }

  function formatWinRange(winLow, winHigh, c2) {
    var cfg = c2 || Game.Exp4app.DEFAULT_CONST;
    var minC = typeof cfg.ESTIMATE_DISPLAY_MIN_CHENG === 'number' ? cfg.ESTIMATE_DISPLAY_MIN_CHENG : 1;
    var maxC = typeof cfg.ESTIMATE_DISPLAY_MAX_CHENG === 'number' ? cfg.ESTIMATE_DISPLAY_MAX_CHENG : 9;
    var lo = Math.floor(clamp(winLow, 0, 1) * 10 + 1e-9);
    var hi = Math.ceil(clamp(winHigh, 0, 1) * 10 - 1e-9);
    if (lo > hi) { lo = hi; }
    if (hi <= minC) { return '不足一成'; }
    if (lo >= maxC) { return '約九成以上'; }
    if (hi > maxC) {
      if (lo < minC) { return '不足一至九成以上'; }
      return '約' + CN_DIGITS[lo] + '至九成以上';
    }
    if (lo < minC) { return '不足一至' + CN_DIGITS[hi] + '成'; }
    if (lo === hi) { return '約' + CN_DIGITS[lo] + '成'; }
    return '約' + CN_DIGITS[lo] + '至' + CN_DIGITS[hi] + '成';
  }

  /** D-042 核心純函式：估計出兵勝算（不改狀態、不耗主亂數、不讀真相） */
  function estimateAssault(world, state, playerCid, params, opts) {
    var B = (opts && opts.B) || Game.Balance.DEFAULT_CONST;
    var T = (opts && opts.T) || Game.Turn.DEFAULT_CONST;
    var W = (opts && opts.W) || Game.War.DEFAULT_CONST;
    var c2 = (opts && opts.EC2) || Game.Exp4app.DEFAULT_CONST;
    var Sim = Game.Exp4app._assaultSim;
    var p = params || {};
    var targetNodeId = p.targetNodeId;
    var dispatchCount = Math.max(0, Math.round(Number(p.dispatchCount !== undefined ? p.dispatchCount : (p.troops || 0))));
    var routeIdx = Number(p.routeIndex || 0);

    var pMap = (opts && opts.perceivedMap) || Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var targetNode = null;
    var ownNodeIds = [];
    var originNodeId = null;
    var i;
    for (i = 0; i < (pMap.nodes || []).length; i += 1) {
      var nd = pMap.nodes[i];
      if (nd.id === targetNodeId) { targetNode = nd; }
      if (nd.owner === playerCid) {
        ownNodeIds.push(nd.id);
        if (nd.type === '都' || !originNodeId) { originNodeId = nd.id; }
      }
    }
    ownNodeIds.sort(cmpId);
    if (p.originNodeId && ownNodeIds.indexOf(p.originNodeId) !== -1) { originNodeId = p.originNodeId; }

    var routes = (originNodeId && targetNodeId)
      ? Game.War._routes.routeOptions(world, originNodeId, targetNodeId, state.month, B, T, W)
      : [];
    var chosenRoute = routes[routeIdx] || routes[0] || null;
    var pubMin = p.generalMinisterId ? projectPublicMinister(state, playerCid, p.generalMinisterId) : null;
    var intelMap = (state.perception && state.perception.nodeIntel) ? state.perception.nodeIntel : {};
    var intel = targetNodeId ? (intelMap[targetNodeId] || null) : null;

    if (!targetNode || !chosenRoute || !intel || typeof intel.gEst !== 'number') {
      return {
        hasIntel: false,
        targetNodeId: targetNodeId || null,
        targetNodeName: targetNode ? targetNode.name : '',
        ownerId: targetNode ? targetNode.owner : null,
        ownerName: targetNode ? targetNode.ownerName : '',
        dispatchCount: dispatchCount,
        generalMinisterId: pubMin ? pubMin.id : null,
        generalName: pubMin ? pubMin.name : '',
        winProb: null, winLow: null, winHigh: null, winRangeText: '不詳',
        intelAgeMonths: null, intelYear: null, intelMonth: null,
        garrisonEst: null, fortGrade: '不詳',
        estimatedMonths: chosenRoute ? chosenRoute.estimatedMonths : null,
        terrains: chosenRoute ? chosenRoute.terrains.slice() : [],
        hasFord: chosenRoute ? Boolean(chosenRoute.hasFord) : false,
        routePath: chosenRoute ? chosenRoute.path.slice() : [],
        basisText: '尚無此城守軍與城防情報，勝算不詳。'
      };
    }

    var ageMonths = Math.max(0, state.absMonth - (typeof intel.absMonth === 'number' ? intel.absMonth : state.absMonth));
    var abilityRange = Sim.estimateGeneralAbilityRangeFromPublic(pubMin, c2);
    var estAbility = abilityRange.mean;
    var pCd = state.countries[playerCid];
    var playerFoodBook = pCd ? Math.max(0, pCd.foodStock) : 0;
    var attackerMorale = (state.perception && typeof state.perception.playerMoraleEst === 'number')
      ? state.perception.playerMoraleEst
      : W.INIT_MORALE;

    var pNodeById = {};
    for (i = 0; i < (pMap.nodes || []).length; i += 1) { pNodeById[pMap.nodes[i].id] = pMap.nodes[i]; }
    var hasIntermediateHostile = false;
    var U = Game.War._util;
    for (i = 1; i + 1 < chosenRoute.path.length; i += 1) {
      var midNd = pNodeById[chosenRoute.path[i]];
      if (midNd && midNd.owner !== playerCid) {
        if (!midNd.isMajor || midNd.owner === targetNode.owner || (U && U.activeWar(state, playerCid, midNd.owner))) {
          hasIntermediateHostile = true;
          break;
        }
      }
    }

    var knownEnemyArmyCount = 0;
    (pMap.knownArmies || []).forEach(function (ka) {
      if (!ka.isMine && ka.ownerId === targetNode.owner &&
          Math.abs(ka.x - targetNode.x) < 1 && Math.abs(ka.y - targetNode.y) < 1) {
        knownEnemyArmyCount += 1;
      }
    });
    var simInput = {
      world: world, originNodeId: originNodeId, targetNodeId: targetNodeId,
      routePath: chosenRoute.path, ownNodeIds: ownNodeIds,
      dispatchCount: dispatchCount, attackerMorale: attackerMorale, playerFoodBook: playerFoodBook,
      abilityRange: abilityRange, estAbility: estAbility, garrisonEst: intel.gEst, fortEst: intel.fortEst || 1.0,
      weightShare: Sim.perceivedNodeWeightShare(pMap, targetNode, W),
      ageMonths: ageMonths, startYear: state.year, startMonth: state.month,
      knownEnemyArmyEst: knownEnemyArmyCount > 0 ? Math.round(intel.gEst * 0.75) : 0,
      hasIntermediateHostile: hasIntermediateHostile
    };

    var seedTag = 'estimate:' + state.year + ':' + state.month + ':' + targetNodeId + ':' +
      (pubMin ? pubMin.id : 'none') + ':' + routeIdx;
    var estRng = Game.RNG.createRng(world.meta.actualSeed).fork(seedTag);
    var runs = c2.ESTIMATE_RUNS || 200;
    var wins = 0;
    if (dispatchCount >= W.MIN_DISPATCH_TROOPS) {
      for (i = 0; i < runs; i += 1) {
        if (Sim.simulateOneRun(simInput, estRng.fork('r:' + i), B, T, W, c2)) { wins += 1; }
      }
    }

    var pWin = r2(wins / runs);
    var halfW = (c2.ESTIMATE_BASE_HALF_WIDTH || 0.05) + ageExtraHalfWidth(ageMonths, c2);
    var winLow = r2(clamp(pWin - halfW, 0, 1));
    var winHigh = r2(clamp(pWin + halfW, 0, 1));
    var basis = '依第 ' + intel.year + ' 年 ' + intel.month + ' 月情報，守軍約 ' + formatComma(intel.gEst) +
      '（' + (intel.fortGrade || '城垣尚完') + '），行軍約 ' + chosenRoute.estimatedMonths + ' 月（' +
      chosenRoute.terrains.join('/') + (chosenRoute.hasFord ? '，含渡口' : '') + '）' +
      (hasIntermediateHostile ? '；路線途經敵對城邑，須先攻克前站或改道' : '');

    return {
      hasIntel: true, targetNodeId: targetNodeId, targetNodeName: targetNode.name,
      ownerId: targetNode.owner, ownerName: targetNode.ownerName,
      dispatchCount: dispatchCount, generalMinisterId: pubMin ? pubMin.id : null,
      generalName: pubMin ? pubMin.name : '', estimatedAbility: estAbility,
      winProb: pWin, winLow: winLow, winHigh: winHigh,
      winRangeText: formatWinRange(winLow, winHigh, c2),
      intelAgeMonths: ageMonths, intelYear: intel.year, intelMonth: intel.month,
      garrisonEst: intel.gEst, fortGrade: intel.fortGrade || '城垣尚完',
      estimatedMonths: chosenRoute.estimatedMonths, terrains: chosenRoute.terrains.slice(),
      hasFord: Boolean(chosenRoute.hasFord), routePath: chosenRoute.path.slice(),
      hasIntermediateHostile: hasIntermediateHostile, basisText: basis
    };
  }

  Game.Exp4app._assaultCore = {
    formatComma: formatComma,
    estimateGeneralAbilityFromPublic: function (pm, c2) { return Game.Exp4app._assaultSim.estimateGeneralAbilityFromPublic(pm, c2); },
    projectPublicMinister: projectPublicMinister,
    listAvailablePublicGenerals: listAvailablePublicGenerals,
    formatWinRange: formatWinRange,
    estimateAssault: estimateAssault
  };
  Game.Exp4app.estimateAssault = estimateAssault;
})(window.Game);
