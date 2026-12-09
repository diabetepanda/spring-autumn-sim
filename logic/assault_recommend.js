/**
 * logic/assault_recommend.js
 * D-042 建議兵力、統一推薦武將排序與點地圖敵城小窗資料（單檔 ≤ 340 行）。
 * 軍事面板與點地圖小窗皆呼叫同一函式 computeUnifiedRecommendation，保證推薦第一名與建議兵力完全一致。
 * 嚴格只讀玩家認知與公開資料，不修改任何狀態、不消耗主亂數、不觸碰 DOM。
 */
(function (Game) {
  'use strict';

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function Core() { return Game.Exp4app._assaultCore; }

  function getMaxDispatchCount(state, playerCid, W) {
    var cd = state && state.countries ? state.countries[playerCid] : null;
    if (!cd || cd.eliminated) { return 0; }
    var home = Game.War._util.homeTroops(state, playerCid);
    var minKeep = Math.round(cd.troops * W.MIN_HOME_GARRISON_RATIO);
    return Math.max(0, home - minKeep);
  }

  /** 以 500 為一級，找出讓勝算下限 >= ESTIMATE_TARGET_WIN (0.7) 之最小兵力 */
  function recommendTroops(world, state, playerCid, params, opts) {
    var W = (opts && opts.W) || Game.War.DEFAULT_CONST;
    var c2 = (opts && opts.EC2) || Game.Exp4app.DEFAULT_CONST;
    var step = c2.ESTIMATE_TROOP_STEP || 500;
    var targetWin = c2.ESTIMATE_TARGET_WIN || 0.7;
    var maxSend = getMaxDispatchCount(state, playerCid, W);
    var pMap = (opts && opts.perceivedMap) || Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var runOpts = { B: (opts && opts.B), T: (opts && opts.T), W: W, EC2: c2, perceivedMap: pMap };

    var baseCheck = Core().estimateAssault(world, state, playerCid, {
      targetNodeId: params.targetNodeId,
      dispatchCount: Math.max(step, Math.min(maxSend, step)),
      generalMinisterId: params.generalMinisterId,
      routeIndex: params.routeIndex || 0
    }, runOpts);
    if (!baseCheck.hasIntel) {
      return {
        hasIntel: false, canReachTarget: false, recommendedCount: null, maxSendCount: maxSend,
        recommendText: '情報不詳，難以估計建議兵力', estimateAtRecommended: baseCheck
      };
    }
    if (maxSend < W.MIN_DISPATCH_TROOPS) {
      return {
        hasIntel: true, canReachTarget: false, recommendedCount: null, maxSendCount: maxSend,
        recommendText: '傾國之兵亦難取', estimateAtRecommended: baseCheck
      };
    }

    var tiers = [];
    var t;
    for (t = step; t <= maxSend; t += step) { tiers.push(t); }
    if (tiers.length === 0) {
      var capOnly = Core().estimateAssault(world, state, playerCid, {
        targetNodeId: params.targetNodeId, dispatchCount: maxSend,
        generalMinisterId: params.generalMinisterId, routeIndex: params.routeIndex || 0
      }, runOpts);
      if (capOnly.winLow >= targetWin) {
        return {
          hasIntel: true, canReachTarget: true, recommendedCount: maxSend, maxSendCount: maxSend,
          recommendText: '建議兵力：' + Core().formatComma(maxSend) + ' 人（勝算下限達七成以上）',
          estimateAtRecommended: capOnly
        };
      }
      return {
        hasIntel: true, canReachTarget: false, recommendedCount: null, maxSendCount: maxSend,
        recommendText: '傾國之兵亦難取', estimateAtRecommended: capOnly
      };
    }

    var maxTier = tiers[tiers.length - 1];
    var topEst = Core().estimateAssault(world, state, playerCid, {
      targetNodeId: params.targetNodeId, dispatchCount: maxTier,
      generalMinisterId: params.generalMinisterId, routeIndex: params.routeIndex || 0
    }, runOpts);
    if (topEst.winLow < targetWin) {
      if (maxSend > maxTier) {
        var fullEst = Core().estimateAssault(world, state, playerCid, {
          targetNodeId: params.targetNodeId, dispatchCount: maxSend,
          generalMinisterId: params.generalMinisterId, routeIndex: params.routeIndex || 0
        }, runOpts);
        if (fullEst.winLow >= targetWin) {
          return {
            hasIntel: true, canReachTarget: true, recommendedCount: maxSend, maxSendCount: maxSend,
            recommendText: '建議兵力：' + Core().formatComma(maxSend) + ' 人（已近傾國可用上限）',
            estimateAtRecommended: fullEst
          };
        }
        topEst = fullEst;
      }
      return {
        hasIntel: true, canReachTarget: false, recommendedCount: null, maxSendCount: maxSend,
        recommendText: '傾國之兵亦難取', estimateAtRecommended: topEst
      };
    }

    var lo = 0;
    var hi = tiers.length - 1;
    var bestIdx = hi;
    var bestEst = topEst;
    while (lo <= hi) {
      var mid = Math.floor((lo + hi) / 2);
      var est = Core().estimateAssault(world, state, playerCid, {
        targetNodeId: params.targetNodeId, dispatchCount: tiers[mid],
        generalMinisterId: params.generalMinisterId, routeIndex: params.routeIndex || 0
      }, runOpts);
      if (est.winLow >= targetWin) {
        bestIdx = mid;
        bestEst = est;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    var rec = tiers[bestIdx];
    return {
      hasIntel: true, canReachTarget: true, recommendedCount: rec, maxSendCount: maxSend,
      recommendText: '建議兵力：' + Core().formatComma(rec) + ' 人（勝算下限達七成以上）',
      estimateAtRecommended: bestEst
    };
  }

  function evalGeneralPublic(world, state, playerCid, pubMin, est, suspMap, c2, W) {
    if (Game.Exp4app && Game.Exp4app._generalEval) {
      return Game.Exp4app._generalEval.evaluateGeneral(pubMin, est, suspMap, c2, W);
    }
    return { hasSuspicionWarning: false, warnings: [], pros: [], cons: [], reasonSummary: '' };
  }

  /** 先比平均勝率；相差 < tol（3%）視為相當，依序比兵權較低、路程較短、ID 破平（傳遞封閉分群排序） */
  function sortGeneralsWithTieRule(list, tol) {
    var rem = list.slice();
    var out = [];
    while (rem.length > 0) {
      var bestP = -1;
      var i;
      for (i = 0; i < rem.length; i += 1) {
        var pv = typeof rem[i].winProb === 'number' ? rem[i].winProb : -1;
        if (pv > bestP) { bestP = pv; }
      }
      var band = [];
      var rest = [];
      for (i = 0; i < rem.length; i += 1) {
        var pi = typeof rem[i].winProb === 'number' ? rem[i].winProb : -1;
        if (bestP < 0 || (bestP - pi) < tol) { band.push(rem[i]); } else { rest.push(rem[i]); }
      }
      band.sort(function (a, b) {
        if (a.assignedTroopPct !== b.assignedTroopPct) { return a.assignedTroopPct - b.assignedTroopPct; }
        var ma = typeof a.estimatedMonths === 'number' ? a.estimatedMonths : 999;
        var mb = typeof b.estimatedMonths === 'number' ? b.estimatedMonths : 999;
        if (ma !== mb) { return ma - mb; }
        var pa = typeof a.winProb === 'number' ? a.winProb : -1;
        var pb = typeof b.winProb === 'number' ? b.winProb : -1;
        if (pb !== pa) { return pb - pa; }
        return cmpId(a.ministerId, b.ministerId);
      });
      out = out.concat(band);
      rem = rest;
    }
    return out;
  }

  /** 依 C-4 出征適任分排序並分區（前三名只放無重大異動且未過老者；其餘不建議另列） */
  function evaluateAllGeneralsForTarget(world, state, playerCid, params, opts) {
    var W = (opts && opts.W) || Game.War.DEFAULT_CONST;
    var c2 = (opts && opts.EC2) || Game.Exp4app.DEFAULT_CONST;
    var pMap = (opts && opts.perceivedMap) || Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var runOpts = { B: (opts && opts.B), T: (opts && opts.T), W: W, EC2: c2, perceivedMap: pMap };
    var avail = Core().listAvailablePublicGenerals(state, playerCid);
    var suspMap = (Game.Exp4app && Game.Exp4app._generalEval)
      ? Game.Exp4app._generalEval.getSuspicionFlagMap(world, state, playerCid, c2)
      : {};
    var list = avail.map(function (pm) {
      var est = Core().estimateAssault(world, state, playerCid, {
        targetNodeId: params.targetNodeId,
        dispatchCount: params.dispatchCount !== undefined ? params.dispatchCount : params.troops,
        generalMinisterId: pm.id,
        routeIndex: params.routeIndex || 0
      }, runOpts);
      var ev = evalGeneralPublic(world, state, playerCid, pm, est, suspMap, c2, W);
      return {
        ministerId: pm.id, name: pm.name, title: pm.title, age: pm.age, publicImage: pm.publicImage,
        assignedTroopPct: pm.assignedTroopPct, estimatedMonths: est.estimatedMonths,
        winProb: est.winProb, winLow: est.winLow, winHigh: est.winHigh,
        winRangeText: est.winRangeText, warnings: ev.warnings,
        hasSuspicionWarning: ev.hasSuspicionWarning,
        pros: ev.pros, cons: ev.cons, reasonSummary: ev.reasonSummary,
        suitabilityScore: ev.suitabilityScore,
        suitabilityUnitLabel: ev.suitabilityUnitLabel,
        suitabilityTerrain: ev.suitabilityTerrain,
        suitabilityFactors: ev.suitabilityFactors || [],
        notRecommended: Boolean(ev.notRecommended),
        notRecommendedReasons: ev.notRecommendedReasons || []
      };
    });
    if (Game.Exp4app && Game.Exp4app._generalEval && Game.Exp4app._generalEval.partitionAndSortGenerals) {
      return Game.Exp4app._generalEval.partitionAndSortGenerals(list, c2.ESTIMATE_TOP_GENERALS_COUNT || 3);
    }
    var tol = typeof c2.ESTIMATE_TIE_TOLERANCE === 'number' ? c2.ESTIMATE_TIE_TOLERANCE : 0.03;
    var sorted = sortGeneralsWithTieRule(list, tol);
    return { recommended: sorted.slice(0, c2.ESTIMATE_TOP_GENERALS_COUNT || 3), notRecommended: [], allSorted: sorted };
  }

  /** 推薦出征適任分最高的前 3 位無重大異動／未過老武將（純公開資訊與提醒） */
  function recommendGenerals(world, state, playerCid, params, opts) {
    return evaluateAllGeneralsForTarget(world, state, playerCid, params, opts).recommended;
  }

  /** 軍事面板與點地圖小窗共用之唯一推薦入口（同目標、同建議兵力、同第一名） */
  function computeUnifiedRecommendation(world, state, playerCid, targetNodeId, routeIndex, opts) {
    var W = (opts && opts.W) || Game.War.DEFAULT_CONST;
    var c2 = (opts && opts.EC2) || Game.Exp4app.DEFAULT_CONST;
    var tol = typeof c2.ESTIMATE_TIE_TOLERANCE === 'number' ? c2.ESTIMATE_TIE_TOLERANCE : 0.03;
    var pMap = (opts && opts.perceivedMap) || Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var runOpts = { B: (opts && opts.B), T: (opts && opts.T), W: W, EC2: c2, perceivedMap: pMap };
    var maxSend = getMaxDispatchCount(state, playerCid, W);
    var rIdx = routeIndex || 0;

    var baseTroopAdvice = recommendTroops(world, state, playerCid, {
      targetNodeId: targetNodeId, generalMinisterId: null, routeIndex: rIdx
    }, runOpts);
    var probeTroops = baseTroopAdvice.recommendedCount || Math.max(W.MIN_DISPATCH_TROOPS, maxSend);
    var firstPassGens = recommendGenerals(world, state, playerCid, {
      targetNodeId: targetNodeId, dispatchCount: probeTroops, routeIndex: rIdx
    }, runOpts);
    var leadGenId = firstPassGens.length > 0 ? firstPassGens[0].ministerId : null;

    var troopAdvice = recommendTroops(world, state, playerCid, {
      targetNodeId: targetNodeId, generalMinisterId: leadGenId, routeIndex: rIdx
    }, runOpts);
    var evalTroops = troopAdvice.recommendedCount || Math.max(W.MIN_DISPATCH_TROOPS, maxSend);
    var partitioned = evaluateAllGeneralsForTarget(world, state, playerCid, {
      targetNodeId: targetNodeId, dispatchCount: evalTroops, routeIndex: rIdx
    }, runOpts);
    var recommendedGenerals = partitioned.recommended;
    var notRecommendedGenerals = partitioned.notRecommended;

    var probs = recommendedGenerals.map(function (g) { return g.winProb; }).filter(function (v) { return typeof v === 'number'; });
    var top3Tied = recommendedGenerals.length >= 2 && probs.length === recommendedGenerals.length &&
      (Math.max.apply(null, probs) - Math.min.apply(null, probs)) < tol &&
      recommendedGenerals[0].assignedTroopPct <= recommendedGenerals[1].assignedTroopPct;
    var generalsTieNote = top3Tied ? '三將勝算相當，優先推薦兵權較低者' : '';

    return {
      troopAdvice: troopAdvice,
      recommendedGenerals: recommendedGenerals,
      notRecommendedGenerals: notRecommendedGenerals,
      evalTroops: evalTroops,
      top3Tied: top3Tied,
      generalsTieNote: generalsTieNote
    };
  }

  /** 軍事面板整合建議：當前參數勝算 ＋ 統一建議兵力與前 3 推薦武將 */
  function buildAssaultAdvice(world, state, playerCid, targetNodeId, dispatchCount, generalMinisterId, routeIndex) {
    if (!world || !state || !playerCid || !targetNodeId) { return null; }
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var opts = {
      B: Game.Balance.DEFAULT_CONST, T: Game.Turn.DEFAULT_CONST,
      W: Game.War.DEFAULT_CONST, EC2: Game.Exp4app.DEFAULT_CONST, perceivedMap: pMap
    };
    var currentEst = Core().estimateAssault(world, state, playerCid, {
      targetNodeId: targetNodeId, dispatchCount: dispatchCount,
      generalMinisterId: generalMinisterId, routeIndex: routeIndex || 0
    }, opts);
    var unified = computeUnifiedRecommendation(world, state, playerCid, targetNodeId, routeIndex || 0, opts);
    return {
      estimate: currentEst,
      troopAdvice: unified.troopAdvice,
      recommendedGenerals: unified.recommendedGenerals,
      notRecommendedGenerals: unified.notRecommendedGenerals || [],
      top3Tied: unified.top3Tied,
      generalsTieNote: unified.generalsTieNote
    };
  }

  /** 點地圖城池小窗資料（與軍事面板共用 computeUnifiedRecommendation 與 perception.nodeIntel） */
  function buildNodeAssaultPopup(world, state, playerCid, nodeId) {
    if (!world || !state || !playerCid || !nodeId) { return null; }
    var W = Game.War.DEFAULT_CONST;
    var U = Game.War._util;
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var nd = (pMap.nodes || []).filter(function (n) { return n.id === nodeId; })[0];
    if (!nd || nd.intelKnown === false) { return null; }

    var isOwn = nd.owner === playerCid;
    var canAttack = false;
    var cannotAttackReason = '';
    if (isOwn) {
      cannotAttackReason = '本國城邑';
    } else if (!nd.isMajor || U.activeWar(state, playerCid, nd.owner)) {
      var avail = Core().listAvailablePublicGenerals(state, playerCid);
      var maxSend = getMaxDispatchCount(state, playerCid, W);
      if (avail.length === 0) { cannotAttackReason = '目前無空閒大臣可領兵'; }
      else if (maxSend < W.MIN_DISPATCH_TROOPS) { cannotAttackReason = '可用出征兵力不足'; }
      else { canAttack = true; }
    } else {
      cannotAttackReason = '尚未與' + nd.ownerName + '國宣戰（須先於外交分頁宣戰）';
    }

    var inspect = Game.War._view.buildNodeInspectView(world, state, playerCid, nodeId, W);
    var intel = (state.perception && state.perception.nodeIntel) ? (state.perception.nodeIntel[nodeId] || null) : null;
    var garrisonText = isOwn
      ? ('守軍約 ' + Core().formatComma(inspect ? inspect.garrisonCount : 0) + '（' + (inspect ? inspect.fortGrade : '') + '）')
      : (intel ? ('守軍約 ' + Core().formatComma(intel.gEst) + '（第 ' + intel.year + ' 年 ' + intel.month + ' 月情報，' + intel.fortGrade + '）') : '不詳');

    var popup = {
      nodeId: nd.id, nodeName: nd.name,
      typeLabel: nd.type === '都' ? '國都' : (nd.type === '關' ? '關隘' : '城邑'),
      ownerId: nd.owner, ownerName: nd.ownerName, isMajor: Boolean(nd.isMajor),
      isOwn: isOwn, canAttack: canAttack, cannotAttackReason: cannotAttackReason,
      garrisonText: garrisonText,
      garrisonEst: (!isOwn && intel) ? intel.gEst : null,
      intelYear: (!isOwn && intel) ? intel.year : null,
      intelMonth: (!isOwn && intel) ? intel.month : null,
      fortGrade: (!isOwn && intel) ? intel.fortGrade : (isOwn && inspect ? inspect.fortGrade : '不詳'),
      winRangeText: '不詳',
      basisText: intel ? ('依第 ' + intel.year + ' 年 ' + intel.month + ' 月情報，守軍約 ' + Core().formatComma(intel.gEst)) : '尚無此城守軍與城防情報',
      recommendedCount: null, recommendText: '',
      topGeneralId: null, topGeneralLabel: '',
      generalsTieNote: '',
      fallbackDispatchCount: Math.max(W.MIN_DISPATCH_TROOPS, Math.min(1000, getMaxDispatchCount(state, playerCid, W)))
    };

    if (!isOwn) {
      var unified = computeUnifiedRecommendation(world, state, playerCid, nodeId, 0, { perceivedMap: pMap });
      var bestGen = unified.recommendedGenerals[0] || null;
      var rec = unified.troopAdvice;
      popup.recommendedCount = rec.recommendedCount;
      popup.recommendText = rec.recommendText;
      popup.topGeneralId = bestGen ? bestGen.ministerId : null;
      popup.topGeneralLabel = bestGen ? (bestGen.title + ' ' + bestGen.name) : '';
      popup.generalsTieNote = unified.generalsTieNote;
      if (rec.estimateAtRecommended) {
        popup.winRangeText = rec.estimateAtRecommended.winRangeText;
        popup.basisText = rec.estimateAtRecommended.basisText;
      }
      var maxSend2 = getMaxDispatchCount(state, playerCid, W);
      if (rec.recommendedCount) { popup.fallbackDispatchCount = rec.recommendedCount; }
      else if (maxSend2 >= W.MIN_DISPATCH_TROOPS) { popup.fallbackDispatchCount = maxSend2; }
    }
    return popup;
  }

  Game.Exp4app._assault = {
    estimateAssault: function (w, s, p, params, opts) { return Core().estimateAssault(w, s, p, params, opts); },
    recommendTroops: recommendTroops,
    recommendGenerals: recommendGenerals,
    evaluateAllGeneralsForTarget: evaluateAllGeneralsForTarget,
    computeUnifiedRecommendation: computeUnifiedRecommendation,
    buildAssaultAdvice: buildAssaultAdvice,
    buildNodeAssaultPopup: buildNodeAssaultPopup,
    estimateGeneralAbilityFromPublic: function (pm, c2) { return Core().estimateGeneralAbilityFromPublic(pm, c2); },
    formatWinRange: function (lo, hi, c2) { return Core().formatWinRange(lo, hi, c2); }
  };
})(window.Game);
