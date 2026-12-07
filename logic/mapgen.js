/**
 * logic/mapgen.js
 * 決定性節點與連線地圖生成器：
 * - 每個主要國自己的所有節點構成連通子圖（無飛地）
 * - 40~80 個背景小邦各自直接連到至少 1 個主要國節點
 * - 最小生成樹與區域道路確保 W1 全圖連通
 * 嚴禁使用系統內建非決定性亂數或時間來源。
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

  function distSq(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    return dx * dx + dy * dy;
  }

  function dist(a, b) {
    return Math.sqrt(distSq(a, b));
  }

  function generateMap(rng, naming, C) {
    var layoutHelper = Game.MapGen._layout;
    var padId = layoutHelper.padId;
    var laid = layoutHelper.layoutMajorCountries(rng, naming, C);
    var MAP_WIDTH = laid.width;
    var MAP_HEIGHT = laid.height;
    var majorCountries = laid.majorCountries;

    var nodes = [];
    var edges = [];
    var edgePairs = {};
    var nodeSeq = 1;
    var edgeSeq = 1;
    var i;

    function addNode(ownerId, type, x, y, defense, ownerName) {
      var nid = padId('N', nodeSeq, 3);
      nodeSeq += 1;
      var node = {
        id: nid,
        name: naming.nextNodeName(type, ownerName),
        owner: ownerId,
        type: type,
        x: Math.round(Math.max(30, Math.min(MAP_WIDTH - 30, x))),
        y: Math.round(Math.max(30, Math.min(MAP_HEIGHT - 30, y))),
        defense: defense
      };
      nodes.push(node);
      return node;
    }

    function addEdge(fromId, toId, distance, terrain, ford) {
      var a = fromId < toId ? fromId : toId;
      var b = fromId < toId ? toId : fromId;
      if (a === b) {
        return null;
      }
      var key = a + '|' + b;
      if (edgePairs[key]) {
        return null;
      }
      edgePairs[key] = true;
      var eid = padId('E', edgeSeq, 3);
      edgeSeq += 1;
      var edge = {
        id: eid,
        from: a,
        to: b,
        distance: Number(distance.toFixed(2)),
        terrain: terrain,
        ford: Boolean(ford)
      };
      edges.push(edge);
      return edge;
    }

    var capitalByCountry = {};
    var nodesByCountry = {};
    for (i = 0; i < majorCountries.length; i += 1) {
      var mc = majorCountries[i];
      var capDef = mc.tier === 1 ? rng.float(1.15, 1.35)
        : mc.tier === 2 ? rng.float(1.1, 1.3)
          : mc.tier === 3 ? rng.float(1.05, 1.25)
            : rng.float(1.15, 1.45);
      var capNode = addNode(mc.id, '都', mc.x, mc.y, Number(capDef.toFixed(2)), mc.name);
      capitalByCountry[mc.id] = capNode;
      nodesByCountry[mc.id] = [capNode];

      var extraCount = mc.tier === 1 ? 3 : (mc.tier === 2 ? 2 : (mc.tier === 3 ? 1 : 0));
      var j;
      for (j = 0; j < extraCount; j += 1) {
        var ang = rng.float(0, Math.PI * 2);
        var rad = rng.float(28, 46);
        var nType = (j === extraCount - 1 && rng.bool(0.45)) ? '關' : '邑';
        var nDef = nType === '關' ? rng.float(1.25, 1.5) : rng.float(0.95, 1.15);
        var subNode = addNode(
          mc.id,
          nType,
          mc.x + Math.cos(ang) * rad,
          mc.y + Math.sin(ang) * rad,
          Number(nDef.toFixed(2)),
          mc.name
        );
        nodesByCountry[mc.id].push(subNode);
        var anchor = j === 0 ? capNode : (rng.bool(0.75) ? capNode : nodesByCountry[mc.id][j]);
        var internalTerrain = nType === '關' ? '關隘' : rng.pick(['平原', '平原', '丘陵']);
        addEdge(anchor.id, subNode.id, rng.float(0.55, 0.9), internalTerrain, false);
      }
    }

    for (i = 0; i < majorCountries.length; i += 1) {
      var wc = majorCountries[i];
      if (!wc.plannedWedge || !wc.anchorStrongs) {
        continue;
      }
      var sIdx;
      for (sIdx = 0; sIdx < wc.anchorStrongs.length; sIdx += 1) {
        var strongPeer = wc.anchorStrongs[sIdx];
        var capW = capitalByCountry[wc.id];
        var capS = capitalByCountry[strongPeer.id];
        var peerNodes = nodesByCountry[strongPeer.id];
        var bestNode = capS;
        var bestD = dist(capW, capS);
        var p;
        for (p = 0; p < peerNodes.length; p += 1) {
          var dVal = dist(capW, peerNodes[p]);
          if (dVal < bestD) {
            bestD = dVal;
            bestNode = peerNodes[p];
          }
        }
        var roadTerrain = rng.bool(0.75) ? rng.pick(['山地', '關隘']) : rng.pick(['丘陵', '平原']);
        var roadDist = roadTerrain === '山地' || roadTerrain === '關隘'
          ? rng.float(0.75, 1.05)
          : rng.float(1.15, 1.65);
        addEdge(capW.id, bestNode.id, roadDist, roadTerrain, false);
      }
    }

    function connectCountryPair(cA, cB, forceLong) {
      var nodesA = nodesByCountry[cA.id];
      var nodesB = nodesByCountry[cB.id];
      var bestA = nodesA[0];
      var bestB = nodesB[0];
      var bestD = Infinity;
      var ia;
      var ib;
      for (ia = 0; ia < nodesA.length; ia += 1) {
        for (ib = 0; ib < nodesB.length; ib += 1) {
          var dd = dist(nodesA[ia], nodesB[ib]);
          if (dd < bestD) {
            bestD = dd;
            bestA = nodesA[ia];
            bestB = nodesB[ib];
          }
        }
      }
      var isOuterWeakPair = (!cA.plannedWedge && cA.tier >= C.WEAK_TIER_MIN) ||
        (!cB.plannedWedge && cB.tier >= C.WEAK_TIER_MIN);
      var touchesStrong = cA.tier <= C.STRONG_TIER_MAX || cB.tier <= C.STRONG_TIER_MAX;

      var terrainPool;
      var roadDist;
      var ford = false;

      if (isOuterWeakPair && touchesStrong) {
        terrainPool = ['丘陵', '河川', '山地'];
        roadDist = rng.float(1.85, 2.55);
      } else if (forceLong) {
        terrainPool = ['丘陵', '河川', '平原'];
        roadDist = rng.float(1.4, 2.2);
      } else {
        terrainPool = ['平原', '平原', '丘陵', '河川', '山地', '關隘'];
        var pickedTerrain = rng.pick(terrainPool);
        if (pickedTerrain === '山地' || pickedTerrain === '關隘') {
          roadDist = rng.float(0.75, 1.25);
        } else if (pickedTerrain === '河川') {
          roadDist = rng.float(1.0, 1.45);
          ford = rng.bool(0.35);
        } else {
          roadDist = rng.float(1.05, 1.85);
        }
        return addEdge(bestA.id, bestB.id, roadDist, pickedTerrain, ford);
      }

      var tPicked = rng.pick(terrainPool);
      if (tPicked === '河川') {
        ford = rng.bool(0.3);
      }
      return addEdge(bestA.id, bestB.id, roadDist, tPicked, ford);
    }

    for (i = 0; i < majorCountries.length; i += 1) {
      var curC = majorCountries[i];
      var candidates = [];
      var k;
      for (k = 0; k < majorCountries.length; k += 1) {
        if (i === k) {
          continue;
        }
        var other = majorCountries[k];
        var penalty = (!curC.plannedWedge && curC.tier >= C.WEAK_TIER_MIN && other.tier <= C.STRONG_TIER_MAX)
          ? 90000
          : 0;
        candidates.push({
          country: other,
          score: distSq(curC, other) + penalty
        });
      }
      candidates.sort(function (x, y) {
        if (x.score !== y.score) {
          return x.score - y.score;
        }
        return compareIds(x.country.id, y.country.id);
      });
      var linkCount = curC.tier <= C.STRONG_TIER_MAX ? 3 : 2;
      for (k = 0; k < linkCount && k < candidates.length; k += 1) {
        connectCountryPair(curC, candidates[k].country, false);
      }
    }

    var parent = {};
    function findRoot(id) {
      while (parent[id] !== id) {
        parent[id] = parent[parent[id]];
        id = parent[id];
      }
      return id;
    }
    function unionRoot(aId, bId) {
      var ra = findRoot(aId);
      var rb = findRoot(bId);
      if (ra !== rb) {
        parent[rb] = ra;
        return true;
      }
      return false;
    }
    for (i = 0; i < nodes.length; i += 1) {
      parent[nodes[i].id] = nodes[i].id;
    }
    for (i = 0; i < edges.length; i += 1) {
      unionRoot(edges[i].from, edges[i].to);
    }
    var majorPairs = [];
    var idx1;
    var idx2;
    for (idx1 = 0; idx1 < majorCountries.length; idx1 += 1) {
      for (idx2 = idx1 + 1; idx2 < majorCountries.length; idx2 += 1) {
        majorPairs.push({
          a: majorCountries[idx1],
          b: majorCountries[idx2],
          d: distSq(majorCountries[idx1], majorCountries[idx2])
        });
      }
    }
    majorPairs.sort(function (x, y) {
      if (x.d !== y.d) {
        return x.d - y.d;
      }
      var cmp = compareIds(x.a.id, y.a.id);
      return cmp !== 0 ? cmp : compareIds(x.b.id, y.b.id);
    });
    for (i = 0; i < majorPairs.length; i += 1) {
      var pair = majorPairs[i];
      var capA = capitalByCountry[pair.a.id];
      var capB = capitalByCountry[pair.b.id];
      if (findRoot(capA.id) !== findRoot(capB.id)) {
        connectCountryPair(pair.a, pair.b, true);
        unionRoot(capA.id, capB.id);
      }
    }

    var minorCount = rng.int(44, 64);
    var minorStates = [];
    for (i = 0; i < minorCount; i += 1) {
      var mId = padId('M', i + 1, 2);
      var mName = naming.nextMinorCountryName();
      var anchorCountry = majorCountries[i % majorCountries.length];
      var anchorNodes = nodesByCountry[anchorCountry.id];
      var anchorNode = rng.pick(anchorNodes);
      var mAng = rng.float(0, Math.PI * 2);
      var mRad = rng.float(34, 68);
      var mNode = addNode(
        mId,
        '邑',
        anchorNode.x + Math.cos(mAng) * mRad,
        anchorNode.y + Math.sin(mAng) * mRad,
        Number(rng.float(0.9, 1.15).toFixed(2)),
        mName
      );
      var mTerrain = rng.pick(['平原', '平原', '丘陵', '河川']);
      var mDist = rng.float(0.8, 1.65);
      addEdge(anchorNode.id, mNode.id, mDist, mTerrain, mTerrain === '河川' && rng.bool(0.25));

      minorStates.push({
        id: mId,
        name: mName,
        rulerName: naming.nextRulerName(),
        anchorCountryId: anchorCountry.id,
        capitalNodeId: mNode.id,
        capitalDefense: mNode.defense
      });
    }

    return {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      nodes: nodes,
      edges: edges,
      majorCountrySeeds: majorCountries,
      minorStateSeeds: minorStates,
      plannedWedgeCount: laid.plannedWedgeCount
    };
  }

  Game.MapGen.generateMap = generateMap;
})(window.Game);
