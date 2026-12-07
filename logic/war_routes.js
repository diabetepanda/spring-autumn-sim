/**
 * logic/war_routes.js
 * 4A 行軍路網：節點連線圖快取、最短路徑、可行路線（前 K 條）與預估行軍月數、補給距離。
 * 行軍月數 = 距離 × 地形係數 × 季節係數（渡口另加月數，D-032）；基準以春季係數 1.0 計「基礎月數」，
 * 實際每月行進量 = 1 / (季節係數 × 雨季乘數)。
 * 圖快取以 WeakMap 掛在 world 物件上（不改動 world 內容，不影響 worldHash）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  var _graphCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

  function baseOfEdge(edge, B) {
    return edge.distance * B.TERRAIN_COEF[edge.terrain] + (edge.ford ? B.FORD_PENALTY : 0);
  }

  function getGraph(world, B) {
    var cached = _graphCache ? _graphCache.get(world) : null;
    if (cached) { return cached; }
    var nodes = world.map.nodes;
    var adj = {};
    var nodeById = {};
    var i;
    for (i = 0; i < nodes.length; i += 1) { adj[nodes[i].id] = []; nodeById[nodes[i].id] = nodes[i]; }
    var edges = world.map.edges;
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      var b = baseOfEdge(e, B);
      adj[e.from].push({ to: e.to, edge: e, base: b });
      adj[e.to].push({ to: e.from, edge: e, base: b });
    }
    Object.keys(adj).forEach(function (k) {
      adj[k].sort(function (x, y) { return x.to < y.to ? -1 : (x.to > y.to ? 1 : 0); });
    });
    var g = { adj: adj, nodeById: nodeById, nodeIds: nodes.map(function (n) { return n.id; }).sort(), tables: {} };
    if (_graphCache) { _graphCache.set(world, g); }
    return g;
  }

  /** 單源 Dijkstra（O(n²)，結果依來源節點快取） */
  function sourceTable(g, src, penaltyMap) {
    if (!penaltyMap && g.tables[src]) { return g.tables[src]; }
    var dist = {};
    var prev = {};
    var done = {};
    var ids = g.nodeIds;
    var i;
    for (i = 0; i < ids.length; i += 1) { dist[ids[i]] = Infinity; }
    dist[src] = 0;
    while (true) {
      var best = null;
      var bd = Infinity;
      for (i = 0; i < ids.length; i += 1) {
        var id = ids[i];
        if (!done[id] && dist[id] < bd) { bd = dist[id]; best = id; }
      }
      if (best === null) { break; }
      done[best] = true;
      var nb = g.adj[best];
      for (i = 0; i < nb.length; i += 1) {
        var w = nb[i].base * (penaltyMap && penaltyMap[nb[i].edge.id] ? penaltyMap[nb[i].edge.id] : 1);
        var cand = bd + w;
        if (cand < dist[nb[i].to]) { dist[nb[i].to] = cand; prev[nb[i].to] = best; }
      }
    }
    var table = { dist: dist, prev: prev };
    if (!penaltyMap) { g.tables[src] = table; }
    return table;
  }

  function pathFromTable(table, src, dst) {
    if (!isFinite(table.dist[dst])) { return null; }
    var path = [dst];
    var cur = dst;
    while (cur !== src) { cur = table.prev[cur]; path.push(cur); }
    path.reverse();
    return path;
  }

  function edgeBetween(g, a, b) {
    var nb = g.adj[a] || [];
    var i;
    for (i = 0; i < nb.length; i += 1) { if (nb[i].to === b) { return nb[i]; } }
    return null;
  }

  function pathBase(g, path) {
    var s = 0;
    var i;
    for (i = 0; i + 1 < path.length; i += 1) { s += edgeBetween(g, path[i], path[i + 1]).base; }
    return s;
  }

  /** 該月每「基礎月數」所需實際月數（季節係數 × 雨季乘數） */
  function monthMult(month, B, T, W) {
    var f = Game.Turn._calendar.getMonthFlags(month, B, T);
    return B.SEASON_COEF[f.season] * (f.isRainy ? W.RAINY_MARCH_MULT : 1);
  }

  /** 兩節點間基礎最短月數（無路回傳 Infinity） */
  function baseDistance(world, a, b, B) {
    if (a === b) { return 0; }
    return sourceTable(getGraph(world, B), a).dist[b];
  }

  /** 某節點到一組節點之最短基礎月數 */
  function minBaseDistance(world, nodeId, targetIds, B) {
    var t = sourceTable(getGraph(world, B), nodeId).dist;
    var m = Infinity;
    var i;
    for (i = 0; i < targetIds.length; i += 1) { if (t[targetIds[i]] < m) { m = t[targetIds[i]]; } }
    return m;
  }

  /** 前 K 條可行路線（最短＋以懲罰係數避開前一路線的替代路線），去重 */
  function routeOptions(world, from, to, month, B, T, W) {
    var g = getGraph(world, B);
    var mult = monthMult(month, B, T, W);
    var out = [];
    var seen = {};
    var penalty = {};
    var attempt;
    for (attempt = 0; attempt < W.MAX_ROUTE_CANDIDATES + 2 && out.length < W.MAX_ROUTE_CANDIDATES; attempt += 1) {
      var table = sourceTable(g, from, attempt === 0 ? null : penalty);
      var path = pathFromTable(table, from, to);
      if (!path) { break; }
      var key = path.join('>');
      if (!seen[key]) {
        seen[key] = true;
        var hasFord = false;
        var terrains = {};
        var i;
        for (i = 0; i + 1 < path.length; i += 1) {
          var eb = edgeBetween(g, path[i], path[i + 1]);
          if (eb.edge.ford) { hasFord = true; }
          terrains[eb.edge.terrain] = true;
        }
        var base = pathBase(g, path);
        out.push({
          path: path, baseMonths: Number(base.toFixed(2)),
          estimatedMonths: Number((base * mult).toFixed(1)),
          hasFord: hasFord, terrains: Object.keys(terrains).sort()
        });
      }
      var j;
      for (j = 0; j + 1 < path.length; j += 1) {
        var eid = edgeBetween(g, path[j], path[j + 1]).edge.id;
        penalty[eid] = (penalty[eid] || 1) * W.ROUTE_PENALTY_FACTOR;
      }
    }
    return out;
  }

  /** 以節點集合為準的連通區塊（取最大者；同大小取最小節點 ID） */
  function largestBlock(world, nodeIds) {
    return Game.Court._rebelSplit.pickLargestConnectedSubset(nodeIds, world.map.edges);
  }

  Game.War._routes = {
    getGraph: getGraph,
    baseOfEdge: baseOfEdge,
    sourceTable: function (world, src, B) { return sourceTable(getGraph(world, B), src); },
    edgeBetween: function (world, a, b, B) { return edgeBetween(getGraph(world, B), a, b); },
    monthMult: monthMult,
    baseDistance: baseDistance,
    minBaseDistance: minBaseDistance,
    routeOptions: routeOptions,
    largestBlock: largestBlock
  };
})(window.Game);
