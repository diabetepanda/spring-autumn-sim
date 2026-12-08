/**
 * logic/war_army_recall.js
 * 4B-1.5 A 回合（D-050、D-051）：
 * - 共用單月行軍推進函式（stepArmiesMonth 與真剩餘月數估算共用同一套計算）。
 * - 回師尋路（國都→最近可達己城）、統一回師設定、連續受阻輾轉歸國、讀檔自動修復（零主亂數消耗）。
 * - 在外軍隊中文白話視圖（目的地、真月數、現兵／出發兵、補給白話、純己方攻城戰況）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function R() { return Game.War._routes; }
  function Ec() { return Game.War._economy; }

  function nodeNameOf(world, nodeId) {
    if (!world || !world.map || !nodeId) { return nodeId || ''; }
    var g = R().getGraph(world, Game.Balance.DEFAULT_CONST);
    var nd = g && g.nodeById ? g.nodeById[nodeId] : null;
    return nd ? nd.name : nodeId;
  }

  /**
   * 單月行軍推進核心（stepArmiesMonth 與 estimateArmyRemainingMonths 共用）。
   * onArriveNode(nodeId) 若回傳 'stop' 則於該節點停步（例如抵達敵城準備交戰／攻城）。
   */
  function advanceArmyOneMonthStep(world, cursor, month, B, T, W, onArriveNode) {
    var u = U();
    var r = R();
    if (!cursor.edgePos && (!cursor.route || cursor.route.length === 0)) {
      return { moved: false, brokenEdge: false };
    }
    var mMult = r.monthMult(month, B, T, W);
    var budget = 1 / mMult;
    var steps = 0;
    var moved = false;
    var brokenEdge = false;
    while (budget > 1e-6 && steps < W.MAX_EDGE_STEPS_PER_MONTH) {
      if (!cursor.edgePos) {
        if (!cursor.route || cursor.route.length === 0) { break; }
        var nextId = cursor.route[0];
        var eb = r.edgeBetween(world, cursor.nodeId, nextId, B);
        if (!eb) {
          cursor.route = [];
          brokenEdge = true;
          break;
        }
        cursor.edgePos = {
          edgeId: eb.edge.id, fromNodeId: cursor.nodeId, toNodeId: nextId,
          terrain: eb.edge.terrain, progress: 0, base: eb.base
        };
      }
      var need = cursor.edgePos.base * (1 - cursor.edgePos.progress);
      if (budget >= need - 1e-6) {
        budget -= need;
        cursor.nodeId = cursor.edgePos.toNodeId;
        cursor.lastTerrain = cursor.edgePos.terrain;
        cursor.edgePos = null;
        if (cursor.route && cursor.route.length > 0 && cursor.route[0] === cursor.nodeId) {
          cursor.route.shift();
        }
        steps += 1;
        moved = true;
        if (typeof onArriveNode === 'function' && onArriveNode(cursor.nodeId) === 'stop') {
          break;
        }
      } else {
        cursor.edgePos.progress = u.r2(cursor.edgePos.progress + budget / cursor.edgePos.base);
        budget = 0;
        moved = true;
      }
    }
    return { moved: moved, brokenEdge: brokenEdge };
  }

  /**
   * 估算軍隊依現行路線抵達目的地之真實剩餘月數（與 advanceArmyOneMonthStep 完全共用同一套推進邏輯）。
   * 超過 ARMY_REMAINING_MONTHS_CAP（24）回傳 capped: true 與「24月以上」。
   */
  function estimateArmyRemainingMonths(world, state, army, B, T, W) {
    var cap = W.ARMY_REMAINING_MONTHS_CAP || 24;
    if (!army) { return { months: 0, capped: false, text: '0 月' }; }
    var hasPath = Boolean(army.edgePos || (army.route && army.route.length > 0));
    if (!hasPath) { return { months: 0, capped: false, text: '0 月' }; }
    var cur = {
      nodeId: army.nodeId,
      edgePos: army.edgePos ? {
        edgeId: army.edgePos.edgeId, fromNodeId: army.edgePos.fromNodeId,
        toNodeId: army.edgePos.toNodeId, terrain: army.edgePos.terrain,
        progress: army.edgePos.progress, base: army.edgePos.base
      } : null,
      route: (army.route || []).slice(),
      lastTerrain: army.lastTerrain || null
    };
    var y = state.year;
    var m = state.month;
    var months = 0;
    while (months < cap && (cur.edgePos || cur.route.length > 0)) {
      var res = advanceArmyOneMonthStep(world, cur, m, B, T, W, null);
      months += 1;
      if (res.brokenEdge) { break; }
      var nextYM = Game.Turn._calendar.nextYearMonth(y, m, B);
      y = nextYM.year;
      m = nextYM.month;
    }
    if (cur.edgePos || cur.route.length > 0) {
      return { months: cap, capped: true, text: cap + '月以上' };
    }
    return { months: months, capped: false, text: months + ' 月' };
  }

  /**
   * 尋找回師目的地與路線：已在己城且無道路進度 → alreadyHome；否則先尋國都，無路則尋最近可達己城。
   */
  function findReturnTarget(world, state, cid, fromNodeId, month, B, T, W) {
    var u = U();
    var r = R();
    var own = u.ownedNodes(state, cid);
    if (own.length === 0) {
      return { ok: false, alreadyHome: false, targetNodeId: null, path: [], reason: '本國已無所屬城邑可歸。' };
    }
    if (state.nodeOwners[fromNodeId] === cid) {
      return { ok: true, alreadyHome: true, targetNodeId: fromNodeId, path: [], reason: '' };
    }
    var cap = u.capitalOf(state, cid);
    if (cap) {
      var capOpts = r.routeOptions(world, fromNodeId, cap, month, B, T, W);
      if (capOpts.length > 0 && capOpts[0].path.length >= 2) {
        return { ok: true, alreadyHome: false, targetNodeId: cap, path: capOpts[0].path.slice(1), reason: '' };
      }
    }
    var best = null;
    var i;
    for (i = 0; i < own.length; i += 1) {
      var nid = own[i];
      if (nid === cap) { continue; }
      var opts = r.routeOptions(world, fromNodeId, nid, month, B, T, W);
      if (opts.length > 0 && opts[0].path.length >= 2) {
        if (!best || opts[0].baseMonths < best.baseMonths ||
            (opts[0].baseMonths === best.baseMonths && u.compareIds(nid, best.targetNodeId) < 0)) {
          best = { targetNodeId: nid, path: opts[0].path.slice(1), baseMonths: opts[0].baseMonths };
        }
      }
    }
    if (best) {
      return { ok: true, alreadyHome: false, targetNodeId: best.targetNodeId, path: best.path, reason: '' };
    }
    return {
      ok: false, alreadyHome: false, targetNodeId: cap || own[0], path: [],
      reason: '目前各路阻絕，找不到返回國都或任一己城之路線。'
    };
  }

  /** 找距離最近之己城（即使斷路仍可依名稱歸建，優先國都） */
  function nearestOwnNodeId(world, state, cid, fromNodeId, B) {
    var u = U();
    var own = u.ownedNodes(state, cid);
    if (own.length === 0) { return null; }
    var cap = u.capitalOf(state, cid);
    var best = cap || own[0];
    var bestD = R().baseDistance(world, fromNodeId, best, B);
    var i;
    for (i = 0; i < own.length; i += 1) {
      var d = R().baseDistance(world, fromNodeId, own[i], B);
      if (d < bestD) { bestD = d; best = own[i]; }
    }
    return best;
  }

  /** 統一將軍隊切入回師（清 edgePos、更新 destinationNodeId 與 route） */
  function setArmyReturning(world, state, army, month, B, T, W) {
    var found = findReturnTarget(world, state, army.ownerCountryId, army.nodeId, month, B, T, W);
    army.status = 'returning';
    army.edgePos = null;
    army.destinationNodeId = found.targetNodeId;
    army.route = found.ok ? found.path.slice() : [];
    if (found.ok) {
      army.returnBlockedMonths = 0;
    } else if (typeof army.returnBlockedMonths !== 'number') {
      army.returnBlockedMonths = 0;
    }
    return found;
  }

  /** 寫入玩家專屬軍報至 memorials.recentNotices（不寫入 truthEvents，避免影響測試 16） */
  function pushMilitaryNotice(state, year, month, absMonth, kind, title, detail) {
    if (!Game.Exp4ap || !Game.Exp4ap._memEngine || !Game.Exp4ap.DEFAULT_CONST) { return; }
    var mem = Game.Exp4ap._memEngine.ensureMemorialsState(state);
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var nid = 'MN_' + String(mem.nextSeq);
    mem.nextSeq += 1;
    var shortTitle = title.length > EC.HEADLINE_MAX_CHARS ? (title.slice(0, EC.HEADLINE_MAX_CHARS - 1) + '…') : title;
    mem.recentNotices.push({
      id: nid, kind: kind, year: year, month: month, absMonth: absMonth,
      title: shortTitle, detail: detail
    });
  }

  /**
   * 輾轉歸國（連續受阻滿月自動觸發，或玩家於歸途受阻時手動突圍歸國）：
   * 依 FALLBACK_RETURN_LOSS_RATE 折損，餘兵併入本土留守守軍（維持兵力守恆），釋放將領，對玩家出白話軍報。
   */
  function executeFallbackReturn(world, state, army, playerCountryId, year, month, absMonth, B, W, releaseGeneralFn, isManual) {
    var cd = state.countries[army.ownerCountryId];
    var loss = Math.min(army.troops, Math.round(army.troops * W.FALLBACK_RETURN_LOSS_RATE));
    var survivors = Math.max(0, army.troops - loss);
    army.troops = survivors;
    if (cd && loss > 0) {
      cd.troops = Math.max(0, cd.troops - loss);
      Ec().recordLedger(state, army.ownerCountryId, playerCountryId, 'troops', -loss, isManual ? '突圍歸國折損' : '輾轉歸國折損');
    }
    var nearId = nearestOwnNodeId(world, state, army.ownerCountryId, army.nodeId, B);
    var nearName = nearId ? nodeNameOf(world, nearId) : '本土';
    releaseGeneralFn(state, army, 'return', W);
    if (army.ownerCountryId === playerCountryId) {
      var title = army.generalName + '部' + (isManual ? '突圍歸國' : '輾轉歸國') + '併入' + nearName;
      var detail = army.generalName + '部因歸途受阻，' + (isManual ? '奉命強行突圍撤回' : '連月改道輾轉歸國') +
        '，途中折損 ' + loss + ' 人，殘部 ' + survivors + ' 人已併入' + nearName + '守軍。';
      pushMilitaryNotice(state, year, month, absMonth, 'ARMY_FALLBACK_RETURN', title, detail);
    }
    return { loss: loss, survivors: survivors, targetNodeId: nearId, targetNodeName: nearName };
  }

  /** 判斷軍隊是否處於「歸途受阻」（無有效回師路線且找不到任何可達己城） */
  function isArmyReturnBlocked(world, state, army, B, T, W) {
    if (!army || army.status !== 'returning') { return false; }
    if (army.edgePos || (army.route && army.route.length > 0)) { return false; }
    if (state.nodeOwners[army.nodeId] === army.ownerCountryId) { return false; }
    var probe = findReturnTarget(world, state, army.ownerCountryId, army.nodeId, state.month, B, T, W);
    return !probe.ok;
  }

  /** 讀檔自動修復（冪等、零主亂數消耗；由 ensure4apState 呼叫） */
  function repairStuckArmiesOnLoad(world, state, playerCountryId, B, T, W) {
    if (!world || !state || !state.war || !Array.isArray(state.war.armies)) { return 0; }
    var fixed = 0;
    var kept = [];
    var i;
    for (i = 0; i < state.war.armies.length; i += 1) {
      var a = state.war.armies[i];
      if (!a) { continue; }
      if (typeof a.initialTroops !== 'number' || a.initialTroops <= 0) { a.initialTroops = a.troops; }
      if (typeof a.returnBlockedMonths !== 'number') { a.returnBlockedMonths = 0; }
      if (a.siegeHalfLossAlertedNode === undefined) { a.siegeHalfLossAlertedNode = null; }

      var ownNode = state.nodeOwners[a.nodeId] === a.ownerCountryId;
      if (a.status === 'returning') {
        if (!a.edgePos && ownNode && (!a.route || a.route.length === 0)) {
          Game.War._armies.releaseGeneral(state, a, 'return', W);
          fixed += 1;
          continue;
        }
        var badDst = !a.destinationNodeId || state.nodeOwners[a.destinationNodeId] !== a.ownerCountryId;
        var brokenFirst = !a.edgePos && a.route && a.route.length > 0 && !R().edgeBetween(world, a.nodeId, a.route[0], B);
        var stuckEmpty = !a.edgePos && (!a.route || a.route.length === 0) && !ownNode;
        if (stuckEmpty || badDst || brokenFirst) {
          setArmyReturning(world, state, a, state.month, B, T, W);
          fixed += 1;
        }
      } else if (a.status === 'marching' && !a.edgePos && a.route && a.route.length > 0) {
        if (!R().edgeBetween(world, a.nodeId, a.route[0], B)) {
          var ro = a.destinationNodeId ? R().routeOptions(world, a.nodeId, a.destinationNodeId, state.month, B, T, W)[0] : null;
          a.route = ro && ro.path.length >= 2 ? ro.path.slice(1) : [];
          fixed += 1;
        }
      }
      kept.push(a);
    }
    state.war.armies = kept;
    return fixed;
  }

  /** 在外軍隊白話資訊視圖（A-2；嚴格只讀己方資訊，絕不洩漏敵方真相） */
  function describeArmyView(world, state, army, playerCountryId, B, T, W) {
    var labels = W.ARMY_STATUS_LABELS;
    var routeLost = army.status === 'returning' && !army.edgePos &&
      (!army.route || army.route.length === 0) && state.nodeOwners[army.nodeId] !== army.ownerCountryId;
    var blocked = isArmyReturnBlocked(world, state, army, B, T, W);
    var statusLabel = (blocked || routeLost) ? labels.blocked : (labels[army.status] || '待機中');
    var rem = estimateArmyRemainingMonths(world, state, army, B, T, W);
    var initT = (typeof army.initialTroops === 'number' && army.initialTroops > 0) ? army.initialTroops : army.troops;
    var dstId = army.destinationNodeId || army.nodeId;
    var dstName = nodeNameOf(world, dstId);
    var curName = nodeNameOf(world, army.nodeId);

    // 補給白話（僅依己方軍隊補給月數與是否斷糧）
    var supplyText;
    if (army.monthsOutOfSupply > 0 || army.supplyMonths <= 0) {
      supplyText = '已斷糧（每月減員，宜速回師）';
    } else if (army.supplyMonths < W.SUPPLY_LOW_BELOW) {
      supplyText = '糧草吃緊（僅敷約 ' + Math.max(1, Math.ceil(army.supplyMonths)) + ' 月）';
    } else {
      supplyText = '補給無虞（可支約 ' + Math.round(army.supplyMonths * 10) / 10 + ' 月）';
    }

    // 歸途受阻說明
    var blockedText = '';
    if (blocked) {
      var waitLeft = Math.max(1, W.RETURN_BLOCKED_FALLBACK_MONTHS - (army.returnBlockedMonths || 0));
      blockedText = '歸途受阻：各路暫時不通，每月自動重尋回國之路；若再受阻 ' + waitLeft +
        ' 月將輾轉歸國（預計折損約 ' + Math.round(W.FALLBACK_RETURN_LOSS_RATE * 100) + '%）。';
    } else if (routeLost) {
      blockedText = '歸途受阻：原定路線已斷，將於下月自動重尋回國之路，亦可立即點擊重尋歸途。';
    }

    // 攻城已圍月數與白話戰況（只用己方資訊：已圍月數、己方兵損比、己方圍城進度分級）
    var siegeMonths = 0;
    var siegeStatusText = '';
    if (army.status === 'sieging') {
      var sg = state.war && state.war.sieges ? state.war.sieges[army.nodeId] : null;
      siegeMonths = (sg && typeof sg.startAbsMonth === 'number')
        ? Math.max(1, state.absMonth - sg.startAbsMonth) : 1;
      var lossPct = initT > 0 ? (initT - army.troops) / initT : 0;
      var prog = sg && typeof sg.progress === 'number' ? sg.progress : 0;
      var progTxt = prog >= 70 ? '城垣將破' : (prog >= 35 ? '攻勢漸進' : '相持未下');
      var lossTxt = lossPct >= W.SIEGE_HEAVY_LOSS_ALERT_RATIO ? '我軍折損已過半，宜審慎決斷撤留'
        : (lossPct >= 0.25 ? '我軍傷亡漸重' : '我軍尚稱齊整');
      siegeStatusText = '已圍 ' + siegeMonths + ' 月｜' + progTxt + '，' + lossTxt;
    }

    var onOwnNode = !army.edgePos && state.nodeOwners[army.nodeId] === playerCountryId;
    return {
      id: army.id,
      generalName: army.generalName,
      ledgerTroops: army.troops,
      initialTroops: initT,
      status: army.status,
      statusLabel: statusLabel,
      isReturnBlocked: blocked,
      blockedText: blockedText,
      nodeId: army.nodeId,
      nodeName: curName,
      destinationNodeId: dstId,
      destinationName: dstName,
      remainingMonths: rem.months,
      remainingCapped: rem.capped,
      remainingText: rem.text,
      supplyText: supplyText,
      siegeMonths: siegeMonths,
      siegeStatusText: siegeStatusText,
      canRecall: army.status !== 'returning',
      canReroute: army.status === 'returning',
      canForceReturn: blocked,
      canGarrison: onOwnNode
    };
  }

  Game.War._armyRecall = {
    nodeNameOf: nodeNameOf,
    advanceArmyOneMonthStep: advanceArmyOneMonthStep,
    estimateArmyRemainingMonths: estimateArmyRemainingMonths,
    findReturnTarget: findReturnTarget,
    nearestOwnNodeId: nearestOwnNodeId,
    setArmyReturning: setArmyReturning,
    pushMilitaryNotice: pushMilitaryNotice,
    executeFallbackReturn: executeFallbackReturn,
    isArmyReturnBlocked: isArmyReturnBlocked,
    repairStuckArmiesOnLoad: repairStuckArmiesOnLoad,
    describeArmyView: describeArmyView
  };
})(window.Game);
