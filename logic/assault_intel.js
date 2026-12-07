/**
 * logic/assault_intel.js
 * D-042 玩家認知城防與守軍情報維護（零 DOM、零非決定性來源、零真相鍵外洩）：
 * - 於 state.perception.nodeIntel 儲存玩家已知外邦城邑之守軍與城防情報（含情報時間 asOf）。
 * - 開局與每月斥候僅探查鄰近邊境城邑（距離 <= ESTIMATE_INTEL_BORDER_HOPS 跳）與交戰／傳報抵達城邑；
 *   遠方迷霧城邑不建立情報（供 estimateAssault 判定為「不詳」）。
 * - 同步緩存本國上報士氣認知值 playerMoraleEst，確保 estimateAssault 呼叫時不讀任何隱藏屬性。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function fortGradeOf(defVal) {
    if (defVal >= 1.55) { return '銅牆鐵壁'; }
    if (defVal >= 1.30) { return '險要堅固'; }
    if (defVal >= 1.05) { return '城垣尚完'; }
    return '守備薄弱';
  }

  function roundTo50(n) {
    if (n <= 0) { return 0; }
    return Math.max(50, Math.round(n / 50) * 50);
  }

  function buildAdjacency(world) {
    var adj = {};
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var edges = (world && world.map && world.map.edges) ? world.map.edges : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) { adj[nodes[i].id] = []; }
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (adj[e.from]) { adj[e.from].push(e.to); }
      if (adj[e.to]) { adj[e.to].push(e.from); }
    }
    Object.keys(adj).forEach(function (k) { adj[k].sort(compareIds); });
    return adj;
  }

  function computeHopMapFromOwn(world, state, playerCid, maxHops) {
    var adj = buildAdjacency(world);
    var dist = {};
    var queue = [];
    var ownIds = Object.keys(state.nodeOwners || {}).filter(function (nid) {
      return state.nodeOwners[nid] === playerCid;
    }).sort(compareIds);
    var i;
    for (i = 0; i < ownIds.length; i += 1) {
      dist[ownIds[i]] = 0;
      queue.push(ownIds[i]);
    }
    while (queue.length > 0) {
      var cur = queue.shift();
      var d = dist[cur];
      if (d >= maxHops) { continue; }
      var nbs = adj[cur] || [];
      for (i = 0; i < nbs.length; i += 1) {
        if (dist[nbs[i]] === undefined) {
          dist[nbs[i]] = d + 1;
          queue.push(nbs[i]);
        }
      }
    }
    return dist;
  }

  function sampleNodeIntelEntry(world, state, nid, year, month, absMonth, rng, W, c2) {
    var U = Game.War._util;
    var trueGar = U.garrisonAt(world, state, nid, W);
    var trueDef = (state.war && state.war.nodeDefenses && typeof state.war.nodeDefenses[nid] === 'number')
      ? state.war.nodeDefenses[nid]
      : 1.0;
    var noise = c2.ESTIMATE_SCOUT_INIT_NOISE || 0.06;
    var gFactor = 1 + rng.float(-noise, noise);
    var dFactor = 1 + rng.float(-noise * 0.5, noise * 0.5);
    var gEst = roundTo50(trueGar * gFactor);
    var fortEst = Math.max(W.NODE_DEFENSE_MIN, Math.min(W.NODE_DEFENSE_MAX, Math.round(trueDef * dFactor * 20) / 20));
    return {
      gEst: gEst,
      fortEst: fortEst,
      fortGrade: fortGradeOf(fortEst),
      year: year,
      month: month,
      absMonth: absMonth
    };
  }

  function syncPlayerMoraleEst(world, state, playerCid) {
    if (!state || !state.perception || !state.war || !Game.War || !Game.War._reports) { return; }
    var rep = Game.War._reports.buildReportedDomesticMetrics(world, state, playerCid, Game.Court.DEFAULT_CONST);
    state.perception.playerMoraleEst = (rep && rep.moraleReport && typeof rep.moraleReport.reportedValue === 'number')
      ? rep.moraleReport.reportedValue
      : Game.War.DEFAULT_CONST.INIT_MORALE;
  }

  /** 初始化（或為舊存檔補齊）state.perception.nodeIntel */
  function ensureNodeIntel(world, state, playerCid) {
    if (!world || !state || !state.perception || !state.war || !playerCid) { return; }
    if (typeof state.perception.playerMoraleEst !== 'number') {
      syncPlayerMoraleEst(world, state, playerCid);
    }
    if (state.perception.nodeIntel && typeof state.perception.nodeIntel === 'object') { return; }

    var c2 = Game.Exp4app.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var B = Game.Balance.DEFAULT_CONST;
    var Cal = Game.Turn._calendar;
    var maxHops = c2.ESTIMATE_INTEL_BORDER_HOPS || 2;
    var hops = computeHopMapFromOwn(world, state, playerCid, maxHops);
    var baseRng = Game.RNG.createRng(world.meta.actualSeed).fork('scout_init:' + playerCid);
    var nodeIntel = {};

    var nids = Object.keys(hops).sort(compareIds);
    var i;
    for (i = 0; i < nids.length; i += 1) {
      var nid = nids[i];
      var h = hops[nid];
      if (h === 0) { continue; }
      if (state.nodeOwners[nid] === playerCid) { continue; }
      // 1 跳鄰城：最新斥候情報；2 跳次鄰城：約 1~2 月前情報，呈現自然情報新舊差異
      var back = h === 1 ? 0 : 1;
      var asOfAbs = Math.max(1, state.absMonth - back);
      var ym = Cal.fromAbsMonth(asOfAbs, B);
      nodeIntel[nid] = sampleNodeIntelEntry(
        world, state, nid, ym.year, ym.month, asOfAbs, baseRng.fork('n:' + nid), W, c2
      );
    }
    state.perception.nodeIntel = nodeIntel;
  }

  /** 每月隨斥候週期與已抵達戰報刷新玩家認知節點情報（絕不主動洩漏遠方無情報城邑） */
  function refreshNodeIntelMonth(world, state, playerCid, arrivedIntel) {
    if (!world || !state || !state.perception || !state.war || !playerCid) { return; }
    ensureNodeIntel(world, state, playerCid);
    syncPlayerMoraleEst(world, state, playerCid);

    var c2 = Game.Exp4app.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var refreshGap = c2.ESTIMATE_INTEL_REFRESH_MONTHS || 3;
    var settled = state.lastSettled || { year: state.year, month: state.month, absMonth: state.absMonth };
    var curAbs = settled.absMonth;
    var curY = settled.year;
    var curM = settled.month;
    var nodeIntel = state.perception.nodeIntel;
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('scout_m:' + curAbs + ':' + playerCid);

    // 1. 緊鄰本國（1 跳）與我軍所在／相鄰城邑：每 refreshGap 月刷新一次斥候情報
    var hops1 = computeHopMapFromOwn(world, state, playerCid, 1);
    var adj = buildAdjacency(world);
    var nearSet = {};
    Object.keys(hops1).forEach(function (nid) { if (hops1[nid] === 1) { nearSet[nid] = true; } });
    (state.war.armies || []).forEach(function (a) {
      if (a.ownerCountryId !== playerCid) { return; }
      nearSet[a.nodeId] = true;
      (adj[a.nodeId] || []).forEach(function (nb) { nearSet[nb] = true; });
    });

    Object.keys(nearSet).sort(compareIds).forEach(function (nid) {
      if (state.nodeOwners[nid] === playerCid) {
        delete nodeIntel[nid];
        return;
      }
      var cur = nodeIntel[nid];
      if (!cur || (curAbs - cur.absMonth) >= refreshGap) {
        nodeIntel[nid] = sampleNodeIntelEntry(world, state, nid, curY, curM, curAbs, rng.fork('r:' + nid), W, c2);
      }
    });

    // 2. 本月抵達情報若涉及具體城邑（戰役／攻陷／叛變），以該情報之 asOf 時間點更新該城情報
    (arrivedIntel || []).forEach(function (it) {
      if (!it || !it.nodeId) { return; }
      var nid = it.nodeId;
      if (state.nodeOwners[nid] === playerCid) {
        delete nodeIntel[nid];
        return;
      }
      var asY = it.asOf ? it.asOf.year : curY;
      var asM = it.asOf ? it.asOf.month : curM;
      var asAbs = Game.Turn._calendar.toAbsMonth(asY, asM, Game.Balance.DEFAULT_CONST);
      var prev = nodeIntel[nid];
      if (!prev || asAbs >= prev.absMonth) {
        nodeIntel[nid] = sampleNodeIntelEntry(world, state, nid, asY, asM, asAbs, rng.fork('ev:' + nid), W, c2);
      }
    });
  }

  Game.Exp4app._assaultIntel = {
    fortGradeOf: fortGradeOf,
    ensureNodeIntel: ensureNodeIntel,
    refreshNodeIntelMonth: refreshNodeIntelMonth
  };
})(window.Game);
