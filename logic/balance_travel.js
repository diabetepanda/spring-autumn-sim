/**
 * logic/balance_travel.js
 * 可玩性檢查第 1 節圖論衍生量：行軍月數矩陣 T(a->b) 與最短路徑險要度比例。
 * 嚴格遵守 S4：除 0、1、-1 外不得出現任何數字字面值。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    if (a < b) {
      return -1;
    }
    if (a > b) {
      return 1;
    }
    return 0;
  }

  function isFortTerrain(terrain) {
    return terrain === '山地' || terrain === '關隘';
  }

  function edgeTravelMonths(edge, seasonCoef, C) {
    var tCoef = C.TERRAIN_COEF[edge.terrain];
    return edge.distance * tCoef * seasonCoef + (edge.ford ? C.FORD_PENALTY : 0);
  }

  function buildAdjacency(map) {
    var adj = {};
    var i;
    var nodes = map.nodes || [];
    var edges = map.edges || [];

    for (i = 0; i < nodes.length; i += 1) {
      adj[nodes[i].id] = [];
    }
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (adj[e.from] && adj[e.to]) {
        adj[e.from].push({ to: e.to, edge: e });
        adj[e.to].push({ to: e.from, edge: e });
      }
    }
    var adjKeys = Object.keys(adj);
    for (i = 0; i < adjKeys.length; i += 1) {
      adj[adjKeys[i]].sort(function (x, y) {
        return compareIds(x.to, y.to);
      });
    }
    return adj;
  }

  /**
   * 計算各主要國任一節點到各國（含背景小邦）國都之最短行軍月數與險要比例
   * 只針對主要國做為起點，大幅節省背景小邦之無用尋路計算。
   */
  function buildTravelMatrix(world, C) {
    var map = world.map || { nodes: [], edges: [] };
    var nodes = map.nodes || [];
    var adj = buildAdjacency(map);
    var seasonCoef = C.SEASON_COEF[C.REF_SEASON];
    var majorCountries = (world.truth && world.truth.countries) ? world.truth.countries : null;

    var countryNodes = {};
    var capitalNodeByCountry = {};
    var nodeById = {};
    var i;

    for (i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      nodeById[n.id] = n;
      if (!countryNodes[n.owner]) {
        countryNodes[n.owner] = [];
      }
      countryNodes[n.owner].push(n.id);
      if (n.type === '都' || !capitalNodeByCountry[n.owner]) {
        capitalNodeByCountry[n.owner] = n.id;
      }
    }

    var allOwners = Object.keys(countryNodes).sort(compareIds);
    var srcOwners = majorCountries
      ? allOwners.filter(function (id) { return Boolean(majorCountries[id]); })
      : allOwners;
    var matrix = {};

    for (i = 0; i < srcOwners.length; i += 1) {
      var srcOwner = srcOwners[i];
      var starts = countryNodes[srcOwner].slice().sort(compareIds);
      var dist = {};
      var totalDist = {};
      var fortDist = {};
      var visited = {};
      var j;

      for (j = 0; j < nodes.length; j += 1) {
        dist[nodes[j].id] = Infinity;
        totalDist[nodes[j].id] = 0;
        fortDist[nodes[j].id] = 0;
      }
      for (j = 0; j < starts.length; j += 1) {
        dist[starts[j]] = 0;
      }

      while (true) {
        var bestId = null;
        var bestTime = Infinity;
        for (j = 0; j < nodes.length; j += 1) {
          var nid = nodes[j].id;
          if (!visited[nid] && dist[nid] < bestTime) {
            bestTime = dist[nid];
            bestId = nid;
          } else if (!visited[nid] && dist[nid] === bestTime && bestId !== null && compareIds(nid, bestId) < 0) {
            bestId = nid;
          }
        }
        if (bestId === null || !isFinite(bestTime)) {
          break;
        }
        visited[bestId] = true;

        var neighbors = adj[bestId] || [];
        for (j = 0; j < neighbors.length; j += 1) {
          var step = neighbors[j];
          var edge = step.edge;
          var stepMonths = edgeTravelMonths(edge, seasonCoef, C);
          var candTime = bestTime + stepMonths;
          var candTotal = totalDist[bestId] + edge.distance;
          var candFort = fortDist[bestId] + (isFortTerrain(edge.terrain) ? edge.distance : 0);

          if (candTime < dist[step.to]) {
            dist[step.to] = candTime;
            totalDist[step.to] = candTotal;
            fortDist[step.to] = candFort;
          } else if (candTime === dist[step.to] && candTotal > 0) {
            var curRatio = totalDist[step.to] > 0 ? fortDist[step.to] / totalDist[step.to] : 0;
            var newRatio = candFort / candTotal;
            if (newRatio < curRatio) {
              totalDist[step.to] = candTotal;
              fortDist[step.to] = candFort;
            }
          }
        }
      }

      matrix[srcOwner] = {};
      for (j = 0; j < allOwners.length; j += 1) {
        var dstOwner = allOwners[j];
        var capId = capitalNodeByCountry[dstOwner];
        var time = capId ? dist[capId] : Infinity;
        var tDist = capId ? totalDist[capId] : 0;
        var fDist = capId ? fortDist[capId] : 0;
        matrix[srcOwner][dstOwner] = {
          time: time,
          fortRatio: tDist > 0 ? fDist / tDist : 0
        };
      }
    }

    return {
      matrix: matrix,
      capitalNodeByCountry: capitalNodeByCountry,
      nodeById: nodeById
    };
  }

  /**
   * 由單一起點節點（例如玩家國都）計算至全圖各節點之最短行軍月數（採用 REF_SEASON）
   */
  function computeNodeTravelFrom(map, startNodeId, C) {
    var safeMap = map || { nodes: [], edges: [] };
    var nodes = safeMap.nodes || [];
    var adj = buildAdjacency(safeMap);
    var seasonCoef = C.SEASON_COEF[C.REF_SEASON];
    var dist = {};
    var visited = {};
    var capitalNodeByCountry = {};
    var nodeById = {};
    var i;
    var j;

    for (i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      nodeById[n.id] = n;
      dist[n.id] = Infinity;
      if (n.type === '都' || !capitalNodeByCountry[n.owner]) {
        capitalNodeByCountry[n.owner] = n.id;
      }
    }

    if (startNodeId && Object.prototype.hasOwnProperty.call(dist, startNodeId)) {
      dist[startNodeId] = 0;
    }

    while (true) {
      var bestId = null;
      var bestTime = Infinity;
      for (j = 0; j < nodes.length; j += 1) {
        var nid = nodes[j].id;
        if (!visited[nid] && dist[nid] < bestTime) {
          bestTime = dist[nid];
          bestId = nid;
        } else if (!visited[nid] && dist[nid] === bestTime && bestId !== null && compareIds(nid, bestId) < 0) {
          bestId = nid;
        }
      }
      if (bestId === null || !isFinite(bestTime)) {
        break;
      }
      visited[bestId] = true;

      var neighbors = adj[bestId] || [];
      for (j = 0; j < neighbors.length; j += 1) {
        var step = neighbors[j];
        var candTime = bestTime + edgeTravelMonths(step.edge, seasonCoef, C);
        if (candTime < dist[step.to]) {
          dist[step.to] = candTime;
        }
      }
    }

    return {
      startNodeId: startNodeId || null,
      distByNodeId: dist,
      capitalNodeByCountry: capitalNodeByCountry,
      nodeById: nodeById
    };
  }

  Game.Balance._travel = {
    compareIds: compareIds,
    edgeTravelMonths: edgeTravelMonths,
    buildTravelMatrix: buildTravelMatrix,
    computeNodeTravelFrom: computeNodeTravelFrom
  };
})(window.Game);
