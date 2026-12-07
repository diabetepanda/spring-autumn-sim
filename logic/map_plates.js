/**
 * logic/map_plates.js
 * D-041 省份板塊純幾何推導與記憶體快取（零 DOM、零存檔寫入、不影響 worldHash、零真相鍵）：
 * - 以地圖完整外框 [0, width]×[0, height] 裁切 Voronoi，保證 100% 覆蓋無空白、每城恰好一塊。
 * - 小國以確定性色盤著實色；玩家情報未知區域標為灰色「不詳」板塊。
 * - 提供出兵目標城高亮與行軍路線幾何點列。
 */
(function (Game) {
  'use strict';

  var EPS = 1e-6;
  var _cellCache = {};
  var _cellCacheOrder = [];

  function clipHalfPlane(poly, mx, my, nx, ny, nbId) {
    if (!poly || !poly.length) { return []; }
    var out = [];
    var n = poly.length;
    var i;
    for (i = 0; i < n; i += 1) {
      var a = poly[i];
      var b = poly[(i + 1) % n];
      var fa = (a.x - mx) * nx + (a.y - my) * ny;
      var fb = (b.x - mx) * nx + (b.y - my) * ny;
      var aIn = fa >= -1e-9;
      var bIn = fb >= -1e-9;
      if (aIn && bIn) {
        out.push({ x: a.x, y: a.y, nb: a.nb });
      } else if (aIn && !bIn) {
        var t1 = fa / (fa - fb);
        out.push({ x: a.x, y: a.y, nb: a.nb });
        out.push({ x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1, nb: nbId });
      } else if (!aIn && bIn) {
        var t2 = fa / (fa - fb);
        out.push({ x: a.x + (b.x - a.x) * t2, y: a.y + (b.y - a.y) * t2, nb: a.nb });
      }
    }
    return out;
  }

  function makeCacheKey(nodes, width, height, seed) {
    if (!nodes || nodes.length === 0) { return ''; }
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    return String(seed || '') + '|' + nodes.length + '|' + width + 'x' + height + '|' +
      first.id + ':' + first.x + ',' + first.y + '|' + last.id + ':' + last.x + ',' + last.y;
  }

  function buildFullCoverageCells(nodes, width, height, seed) {
    var key = makeCacheKey(nodes, width, height, seed);
    if (key && _cellCache[key]) {
      return _cellCache[key];
    }
    var outerBox = [
      { x: 0, y: 0, nb: -1 },
      { x: width, y: 0, nb: -1 },
      { x: width, y: height, nb: -1 },
      { x: 0, y: height, nb: -1 }
    ];
    var cells = [];
    var n = nodes.length;
    var i, j, k;
    for (i = 0; i < n; i += 1) {
      var si = nodes[i];
      var order = [];
      for (j = 0; j < n; j += 1) {
        if (i === j) { continue; }
        var dx = nodes[j].x - si.x;
        var dy = nodes[j].y - si.y;
        order.push({ idx: j, d2: dx * dx + dy * dy });
      }
      order.sort(function (a, b) { return a.d2 !== b.d2 ? a.d2 - b.d2 : a.idx - b.idx; });
      var poly = outerBox.map(function (p) { return { x: p.x, y: p.y, nb: p.nb }; });
      for (j = 0; j < order.length; j += 1) {
        var nb = order[j];
        var maxR2 = 0;
        for (k = 0; k < poly.length; k += 1) {
          var rx = poly[k].x - si.x;
          var ry = poly[k].y - si.y;
          if (rx * rx + ry * ry > maxR2) { maxR2 = rx * rx + ry * ry; }
        }
        if (nb.d2 > 4 * maxR2 + 1) { break; }
        var sj = nodes[nb.idx];
        var nx, ny;
        if (nb.d2 < EPS) {
          var lo = i < nb.idx ? i : nb.idx;
          var hi = i < nb.idx ? nb.idx : i;
          var ang = ((lo * 73 + hi * 37) % 360) * Math.PI / 180;
          nx = i < nb.idx ? Math.cos(ang) : -Math.cos(ang);
          ny = i < nb.idx ? Math.sin(ang) : -Math.sin(ang);
        } else {
          var inv = 1 / Math.sqrt(nb.d2);
          nx = (si.x - sj.x) * inv;
          ny = (si.y - sj.y) * inv;
        }
        poly = clipHalfPlane(poly, (si.x + sj.x) * 0.5, (si.y + sj.y) * 0.5, nx, ny, nb.idx);
        if (poly.length < 3) { break; }
      }
      cells.push(poly);
    }

    if (key) {
      _cellCache[key] = cells;
      _cellCacheOrder.push(key);
      if (_cellCacheOrder.length > 3) {
        var oldK = _cellCacheOrder.shift();
        delete _cellCache[oldK];
      }
    }
    return cells;
  }

  function hashStr(s) {
    var h = 2166136261;
    var str = String(s || '');
    var i;
    for (i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function minorColorForOwner(ownerId) {
    var pal = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST && Game.Exp4app.DEFAULT_CONST.MAP_MINOR_PALETTE) ||
      ['#c9b89c', '#b7c4a6', '#c8b0a4', '#a8bcc4', '#c5c09e', '#bdaec2'];
    return pal[hashStr(ownerId) % pal.length];
  }

  function buildPlatesList(nodes, cells) {
    var fogFill = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST && Game.Exp4app.DEFAULT_CONST.MAP_FOG_FILL) || '#cbc5ba';
    var plates = [];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      var nd = nodes[i];
      var known = nd.intelKnown !== false;
      var fillColor = !known ? fogFill : (nd.isMajor ? nd.color : minorColorForOwner(nd.owner));
      plates.push({
        nodeId: nd.id,
        nodeName: known ? nd.name : '不詳',
        owner: nd.owner,
        ownerName: known ? nd.ownerName : '不詳',
        isMajor: Boolean(nd.isMajor),
        type: nd.type,
        x: nd.x,
        y: nd.y,
        intelKnown: known,
        fillColor: fillColor,
        poly: cells[i]
      });
    }
    return plates;
  }

  function buildMarchPreviewGeom(nodes, targetNodeId, routeNodeIds) {
    if (!targetNodeId && (!Array.isArray(routeNodeIds) || routeNodeIds.length === 0)) {
      return null;
    }
    var byId = {};
    var i;
    for (i = 0; i < nodes.length; i += 1) { byId[nodes[i].id] = nodes[i]; }
    var targetNode = targetNodeId ? (byId[targetNodeId] || null) : null;
    var pts = [];
    if (Array.isArray(routeNodeIds)) {
      for (i = 0; i < routeNodeIds.length; i += 1) {
        var nd = byId[routeNodeIds[i]];
        if (nd) { pts.push({ x: nd.x, y: nd.y, id: nd.id }); }
      }
    }
    return { targetNode: targetNode, points: pts };
  }

  Game.MapPlates = {
    buildFullCoverageCells: buildFullCoverageCells,
    minorColorForOwner: minorColorForOwner,
    buildPlatesList: buildPlatesList,
    buildMarchPreviewGeom: buildMarchPreviewGeom
  };
})(window.Game);
