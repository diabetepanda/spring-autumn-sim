/**
 * logic/map_geom.js
 * 地圖純幾何計算（D-029）：凸包自然收邊、Voronoi 半平面分區、
 * 同國領土合併、邊界分類、道路符號幾何與四級地名防重疊。
 * 嚴禁接觸 DOM、嚴禁非決定性來源、嚴禁存取非公開欄位。
 */
(function (Game) {
  'use strict';

  var PAD_HULL = 44;
  var MARGIN = 14;
  var EPS = 1e-6;
  var estimateTextBox = Game.MapLabelsGeom.estimateTextBox;
  var boxesOverlap = Game.MapLabelsGeom.boxesOverlap;
  var placeLabels = Game.MapLabelsGeom.placeLabels;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function cross2(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
  function qKey(p) { return Math.round(p.x * 20) + ',' + Math.round(p.y * 20); }

  function signedArea(poly) {
    var a = 0, i, n = poly.length;
    for (i = 0; i < n; i += 1) {
      var p = poly[i], q = poly[(i + 1) % n];
      a += p.x * q.y - q.x * p.y;
    }
    return a * 0.5;
  }

  function polyCentroid(poly) {
    var area = signedArea(poly), i, n = poly.length, cx = 0, cy = 0;
    if (Math.abs(area) < EPS) {
      for (i = 0; i < n; i += 1) { cx += poly[i].x; cy += poly[i].y; }
      return { x: cx / (n || 1), y: cy / (n || 1), area: 0 };
    }
    for (i = 0; i < n; i += 1) {
      var p = poly[i], q = poly[(i + 1) % n], f = p.x * q.y - q.x * p.y;
      cx += (p.x + q.x) * f;
      cy += (p.y + q.y) * f;
    }
    return { x: cx / (6 * area), y: cy / (6 * area), area: Math.abs(area) };
  }

  function convexHullCW(points) {
    if (points.length <= 2) { return points.slice(); }
    var pts = points.slice().sort(function (a, b) { return a.x !== b.x ? a.x - b.x : a.y - b.y; });
    var lo = [], up = [], i;
    for (i = 0; i < pts.length; i += 1) {
      while (lo.length >= 2 && cross2(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) { lo.pop(); }
      lo.push(pts[i]);
    }
    for (i = pts.length - 1; i >= 0; i -= 1) {
      while (up.length >= 2 && cross2(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) { up.pop(); }
      up.push(pts[i]);
    }
    lo.pop();
    up.pop();
    var hull = lo.concat(up);
    if (signedArea(hull) < 0) { hull.reverse(); }
    return hull;
  }

  function buildOuterHull(nodes, width, height) {
    var hull = convexHullCW(nodes.map(function (nd) { return { x: nd.x, y: nd.y }; }));
    if (hull.length < 3) {
      return [
        { x: MARGIN, y: MARGIN, nb: -1 }, { x: width - MARGIN, y: MARGIN, nb: -1 },
        { x: width - MARGIN, y: height - MARGIN, nb: -1 }, { x: MARGIN, y: height - MARGIN, nb: -1 }
      ];
    }
    var exp = [], n = hull.length, i, s;
    for (i = 0; i < n; i += 1) {
      var pr = hull[(i - 1 + n) % n], cu = hull[i], nx = hull[(i + 1) % n];
      var dx1 = cu.x - pr.x, dy1 = cu.y - pr.y, l1 = Math.sqrt(dx1 * dx1 + dy1 * dy1) || 1;
      var dx2 = nx.x - cu.x, dy2 = nx.y - cu.y, l2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
      var a1 = Math.atan2(-dx1 / l1, dy1 / l1), a2 = Math.atan2(-dx2 / l2, dy2 / l2), da = a2 - a1;
      while (da < 0) { da += Math.PI * 2; }
      if (da > Math.PI * 1.95) { da = 0; }
      var steps = Math.max(2, Math.min(5, Math.ceil(da / 0.45)));
      for (s = 0; s <= steps; s += 1) {
        var ang = a1 + (da * s) / steps;
        exp.push({
          x: clamp(cu.x + Math.cos(ang) * PAD_HULL, MARGIN, width - MARGIN),
          y: clamp(cu.y + Math.sin(ang) * PAD_HULL, MARGIN, height - MARGIN)
        });
      }
    }
    return convexHullCW(exp).map(function (p) { return { x: p.x, y: p.y, nb: -1 }; });
  }

  function clipHalfPlane(poly, mx, my, nx, ny, nbId) {
    if (!poly || !poly.length) { return []; }
    var out = [], n = poly.length, i;
    for (i = 0; i < n; i += 1) {
      var a = poly[i], b = poly[(i + 1) % n];
      var fa = (a.x - mx) * nx + (a.y - my) * ny;
      var fb = (b.x - mx) * nx + (b.y - my) * ny;
      var aIn = fa >= -1e-9, bIn = fb >= -1e-9;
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

  function computeVoronoiCells(nodes, outerHull) {
    var cells = [], n = nodes.length, i, j, k;
    for (i = 0; i < n; i += 1) {
      var si = nodes[i], order = [];
      for (j = 0; j < n; j += 1) {
        if (i === j) { continue; }
        var dx = nodes[j].x - si.x, dy = nodes[j].y - si.y;
        order.push({ idx: j, d2: dx * dx + dy * dy });
      }
      order.sort(function (a, b) { return a.d2 !== b.d2 ? a.d2 - b.d2 : a.idx - b.idx; });
      var poly = outerHull.map(function (p) { return { x: p.x, y: p.y, nb: p.nb }; });
      for (j = 0; j < order.length; j += 1) {
        var nb = order[j], maxR2 = 0;
        for (k = 0; k < poly.length; k += 1) {
          var rx = poly[k].x - si.x, ry = poly[k].y - si.y;
          if (rx * rx + ry * ry > maxR2) { maxR2 = rx * rx + ry * ry; }
        }
        if (nb.d2 > 4 * maxR2 + 1) { break; }
        var sj = nodes[nb.idx], nx, ny;
        if (nb.d2 < EPS) {
          var lo = i < nb.idx ? i : nb.idx, hi = i < nb.idx ? nb.idx : i;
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
    return cells;
  }

  function pointInPolygon(px, py, poly, eps) {
    if (!poly || poly.length < 3) { return false; }
    var tol = typeof eps === 'number' ? eps : 1e-4, inside = false, n = poly.length, i;
    for (i = 0; i < n; i += 1) {
      var a = poly[i], b = poly[(i + 1) % n], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy;
      if (l2 > EPS) {
        var t = clamp(((px - a.x) * vx + (py - a.y) * vy) / l2, 0, 1);
        var dx = px - (a.x + t * vx), dy = py - (a.y + t * vy);
        if (dx * dx + dy * dy <= tol * tol) { return true; }
      }
      if (((a.y > py) !== (b.y > py)) && (px < (b.x - a.x) * (py - a.y) / (b.y - a.y) + a.x)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function perturbOuterEdge(a, b, site, width, height, decoRng) {
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
    if (len < 22) { return [a, b]; }
    var segs = Math.max(2, Math.min(5, Math.round(len / 28))), nx = dy / len, ny = -dx / len, pts = [a], s;
    for (s = 1; s < segs; s += 1) {
      var t = s / segs, bx = a.x + dx * t, by = a.y + dy * t, wave = decoRng.float(-5.5, 5.5);
      var px = clamp(bx + nx * wave, 6, width - 6), py = clamp(by + ny * wave, 6, height - 6);
      if ((px - site.x) * (px - site.x) + (py - site.y) * (py - site.y) < 225) { px = bx; py = by; }
      pts.push({ x: Number(px.toFixed(2)), y: Number(py.toFixed(2)) });
    }
    pts.push(b);
    return pts;
  }

  function chainSegmentsToLoops(segments) {
    var adj = {}, i, j, m, u;
    for (i = 0; i < segments.length; i += 1) {
      var k0 = qKey(segments[i][0]);
      if (!adj[k0]) { adj[k0] = []; }
      adj[k0].push({ seg: segments[i], used: false });
    }
    var loops = [], keys = Object.keys(adj).sort(), allUsed = true;
    for (i = 0; i < keys.length; i += 1) {
      var list = adj[keys[i]];
      for (j = 0; j < list.length; j += 1) {
        if (list[j].used) { continue; }
        var loop = [], cur = list[j], startKey = qKey(cur.seg[0]), guard = 0, closed = false;
        while (cur && !cur.used && guard < segments.length + 5) {
          guard += 1;
          cur.used = true;
          for (m = 0; m < cur.seg.length - 1; m += 1) { loop.push(cur.seg[m]); }
          var endKey = qKey(cur.seg[cur.seg.length - 1]);
          if (endKey === startKey) { closed = true; break; }
          var nextList = adj[endKey];
          cur = null;
          if (nextList) {
            for (u = 0; u < nextList.length; u += 1) {
              if (!nextList[u].used) { cur = nextList[u]; break; }
            }
          }
        }
        if (closed && loop.length >= 3) { loops.push(loop); } else { allUsed = false; }
      }
    }
    return { loops: loops, complete: allUsed && loops.length > 0 };
  }

  function buildMapScene(mapView, options) {
    var opts = options || {}, width = mapView.width || 1000, height = mapView.height || 700;
    var nodes = mapView.nodes || [], edges = mapView.edges || [];
    var decoRng = Game.RNG.createRng(opts.seed ? String(opts.seed) : (nodes.length + ':' + width + 'x' + height)).fork('map_deco');
    var cells = (Game.MapPlates && Game.MapPlates.buildFullCoverageCells)
      ? Game.MapPlates.buildFullCoverageCells(nodes, width, height, opts.seed)
      : computeVoronoiCells(nodes, buildOuterHull(nodes, width, height));
    var plates = (Game.MapPlates && Game.MapPlates.buildPlatesList)
      ? Game.MapPlates.buildPlatesList(nodes, cells)
      : [];
    var cellByNodeId = {}, buckets = {}, interBorders = [], intraBorders = [], outerBorders = [], i, k;
    for (i = 0; i < nodes.length; i += 1) {
      var nd = nodes[i], cell = cells[i];
      var known = nd.intelKnown !== false;
      cellByNodeId[nd.id] = cell;
      if (!buckets[nd.owner]) {
        buckets[nd.owner] = {
          owner: nd.owner, ownerName: nd.ownerName, isMajor: Boolean(nd.isMajor), color: nd.color,
          intelKnown: known, capitalNode: null, cellPolys: [], boundarySegs: [],
          nodeXSum: 0, nodeYSum: 0, nodeCount: 0
        };
      }
      var bk = buckets[nd.owner];
      if (known) { bk.intelKnown = true; }
      bk.nodeCount += 1;
      bk.nodeXSum += nd.x;
      bk.nodeYSum += nd.y;
      if (nd.type === '都') { bk.capitalNode = nd; }
      bk.cellPolys.push(cell);
      for (k = 0; k < cell.length; k += 1) {
        var a = cell[k], b = cell[(k + 1) % cell.length];
        if ((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y) < 0.04) { continue; }
        var nb = a.nb;
        if (nb === -1) {
          bk.boundarySegs.push([a, b]);
          outerBorders.push({ pts: [a, b], owner: nd.owner, isMajor: Boolean(nd.isMajor) });
        } else if (nodes[nb].owner !== nd.owner) {
          bk.boundarySegs.push([a, b]);
          if (i < nb) {
            interBorders.push({ a: a, b: b, ownerA: nd.owner, ownerB: nodes[nb].owner, majorA: Boolean(nd.isMajor), majorB: Boolean(nodes[nb].isMajor) });
          }
        } else if (i < nb) {
          intraBorders.push({ a: a, b: b, owner: nd.owner, isMajor: Boolean(nd.isMajor) });
        }
      }
    }
    var territories = Object.keys(buckets).sort(cmpId).map(function (own) {
      var bk = buckets[own], ch = chainSegmentsToLoops(bk.boundarySegs);
      return {
        owner: bk.owner, ownerName: bk.ownerName, isMajor: bk.isMajor, color: bk.color,
        intelKnown: bk.intelKnown, nodeCount: bk.nodeCount,
        capitalNode: bk.capitalNode,
        centroid: { x: Number((bk.nodeXSum / (bk.nodeCount || 1)).toFixed(1)), y: Number((bk.nodeYSum / (bk.nodeCount || 1)).toFixed(1)) },
        loops: ch.complete ? ch.loops : [], fallbackPolys: ch.complete ? [] : bk.cellPolys
      };
    });
    var nodeById = {}, roads = [];
    for (i = 0; i < nodes.length; i += 1) { nodeById[nodes[i].id] = nodes[i]; }
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i], fn = nodeById[e.from], tn = nodeById[e.to];
      if (!fn || !tn) { continue; }
      var rdx = tn.x - fn.x, rdy = tn.y - fn.y, rlen = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
      roads.push({
        id: e.id, from: fn, to: tn, terrain: e.terrain, ford: Boolean(e.ford),
        mx: Number(((fn.x + tn.x) * 0.5).toFixed(1)), my: Number(((fn.y + tn.y) * 0.5).toFixed(1)),
        ux: rdx / rlen, uy: rdy / rlen, len: rlen, waveSign: decoRng.bool(0.5) ? 1 : -1
      });
    }
    return {
      width: width, height: height, cells: cells, cellByNodeId: cellByNodeId, plates: plates,
      territories: territories, interBorders: interBorders, intraBorders: intraBorders,
      outerBorders: outerBorders, roads: roads, labels: placeLabels(nodes, territories, width, height)
    };
  }

  Game.MapGeom = {
    buildMapScene: buildMapScene,
    pointInPolygon: pointInPolygon,
    estimateTextBox: estimateTextBox,
    boxesOverlap: boxesOverlap
  };
})(window.Game);
