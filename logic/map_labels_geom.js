/**
 * logic/map_labels_geom.js
 * 從 map_geom.js 拆出（D-029）：文字框估算、方框重疊判斷與四級地名防重疊（placeLabels）。
 * 嚴禁接觸 DOM、嚴禁非決定性來源、嚴禁存取非公開欄位。
 */
(function (Game) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function estimateTextBox(text, fontSize, x, y, padX, padY) {
    var str = String(text || ''), w = 0, i;
    for (i = 0; i < str.length; i += 1) { w += str.charCodeAt(i) > 127 ? fontSize * 1.12 : fontSize * 0.65; }
    var tw = w + (typeof padX === 'number' ? padX : 4), th = fontSize * 1.26 + (typeof padY === 'number' ? padY : 4);
    return { x1: x - tw * 0.5, y1: y - th * 0.5, x2: x + tw * 0.5, y2: y + th * 0.5, w: tw, h: th };
  }

  function boxesOverlap(a, b, gap) {
    var g = typeof gap === 'number' ? gap : 0;
    return !(a.x2 + g <= b.x1 || b.x2 + g <= a.x1 || a.y2 + g <= b.y1 || b.y2 + g <= a.y1);
  }

  function placeLabels(nodes, territories, width, height) {
    var placed = [], mandatory = [], iconBoxes = [], i;
    for (i = 0; i < nodes.length; i += 1) {
      if (nodes[i].isMajor && nodes[i].type === '都') {
        iconBoxes.push({ x1: nodes[i].x - 10, y1: nodes[i].y - 10, x2: nodes[i].x + 10, y2: nodes[i].y + 10 });
      }
    }
    function hits(box, list, gap) {
      for (var k = 0; k < list.length; k += 1) {
        if (boxesOverlap(box, list[k].bbox || list[k], gap)) { return true; }
      }
      return false;
    }
    function searchPos(text, fs, ax, ay, radii, angles, chkIcons, gap) {
      var est = estimateTextBox(text, fs, ax, ay, 4, 4), hw = est.w * 0.5, hh = est.h * 0.5, rI, aI;
      for (rI = 0; rI < radii.length; rI += 1) {
        var r = radii[rI], list = r === 0 ? [0] : angles;
        for (aI = 0; aI < list.length; aI += 1) {
          var cx = clamp(ax + Math.cos(list[aI]) * r, hw + 6, width - hw - 6);
          var cy = clamp(ay + Math.sin(list[aI]) * r, hh + 6, height - hh - 6);
          var box = estimateTextBox(text, fs, cx, cy, 4, 4);
          if (!hits(box, placed, gap) && (!chkIcons || !hits(box, iconBoxes, 1))) {
            return { x: Number(cx.toFixed(1)), y: Number(cy.toFixed(1)), bbox: box, found: true };
          }
        }
      }
      var fx = clamp(ax, hw + 6, width - hw - 6), fy = clamp(ay, hh + 6, height - hh - 6);
      return { x: Number(fx.toFixed(1)), y: Number(fy.toFixed(1)), bbox: estimateTextBox(text, fs, fx, fy, 4, 4), found: false };
    }
    var A12 = [], A8 = [Math.PI * 0.5, -Math.PI * 0.5, 0, Math.PI, Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75];
    for (i = 0; i < 12; i += 1) { A12.push((i * Math.PI) / 6); }

    var majors = territories.filter(function (t) { return t.isMajor; }).sort(function (a, b) { return cmpId(a.owner, b.owner); });
    for (i = 0; i < majors.length; i += 1) {
      var tr = majors[i];
      var isKnownTr = tr.intelKnown !== false;
      var lblTxt = isKnownTr ? tr.ownerName : '不詳';
      var fs = isKnownTr ? (tr.nodeCount >= 2 ? 34 : 28) : 13;
      var ax = tr.centroid.x, ay = tr.centroid.y;
      if (isKnownTr && tr.capitalNode && (ax - tr.capitalNode.x) * (ax - tr.capitalNode.x) + (ay - tr.capitalNode.y) * (ay - tr.capitalNode.y) < 520) {
        ay = tr.capitalNode.y - 30;
      }
      var rc = searchPos(lblTxt, fs, ax, ay, [0, 16, 30, 46, 64, 84], A12, true, 2);
      var cl = { id: 'LBL_C_' + tr.owner, kind: isKnownTr ? 'country' : 'fog', owner: tr.owner, text: lblTxt, fontSize: fs, x: rc.x, y: rc.y, bbox: rc.bbox, visible: true };
      placed.push(cl);
      if (isKnownTr) { mandatory.push(cl); }
    }

    var sNodes = nodes.slice().sort(function (a, b) { return cmpId(a.id, b.id); });
    for (i = 0; i < sNodes.length; i += 1) {
      var cap = sNodes[i];
      if (!cap.isMajor || cap.type !== '都' || cap.intelKnown === false) { continue; }
      var rk = searchPos(cap.name, 11.5, cap.x, cap.y, [18, 25, 34, 45, 58, 72], A8, true, 2);
      var kl = { id: 'LBL_CAP_' + cap.id, kind: 'capital', nodeId: cap.id, owner: cap.owner, text: cap.name, fontSize: 11.5, x: rk.x, y: rk.y, bbox: rk.bbox, visible: true };
      placed.push(kl);
      mandatory.push(kl);
    }

    for (var it = 0; it < 120; it += 1) {
      var moved = false;
      for (var a = 0; a < mandatory.length; a += 1) {
        for (var b = a + 1; b < mandatory.length; b += 1) {
          var la = mandatory[a], lb = mandatory[b];
          if (!boxesOverlap(la.bbox, lb.bbox, 2)) { continue; }
          moved = true;
          var ox = Math.min(la.bbox.x2, lb.bbox.x2) - Math.max(la.bbox.x1, lb.bbox.x1) + 3;
          var oy = Math.min(la.bbox.y2, lb.bbox.y2) - Math.max(la.bbox.y1, lb.bbox.y1) + 3;
          if (ox < oy) {
            var sx = la.x <= lb.x ? -1 : 1;
            la.x = Number(clamp(la.x + sx * ox * 0.52, la.bbox.w * 0.5 + 4, width - la.bbox.w * 0.5 - 4).toFixed(1));
            lb.x = Number(clamp(lb.x - sx * ox * 0.52, lb.bbox.w * 0.5 + 4, width - lb.bbox.w * 0.5 - 4).toFixed(1));
          } else {
            var sy = la.y <= lb.y ? -1 : 1;
            la.y = Number(clamp(la.y + sy * oy * 0.52, la.bbox.h * 0.5 + 4, height - la.bbox.h * 0.5 - 4).toFixed(1));
            lb.y = Number(clamp(lb.y - sy * oy * 0.52, lb.bbox.h * 0.5 + 4, height - lb.bbox.h * 0.5 - 4).toFixed(1));
          }
          la.bbox = estimateTextBox(la.text, la.fontSize, la.x, la.y, 4, 4);
          lb.bbox = estimateTextBox(lb.text, lb.fontSize, lb.x, lb.y, 4, 4);
        }
      }
      if (!moved) { break; }
    }

    for (i = 0; i < sNodes.length; i += 1) {
      var cn = sNodes[i];
      if (!cn.isMajor || cn.type === '都' || cn.intelKnown === false) { continue; }
      var rct = searchPos(cn.name, 10, cn.x, cn.y, [13, 20, 28, 36], A8, false, 1);
      if (rct.found) {
        placed.push({ id: 'LBL_CITY_' + cn.id, kind: 'city', nodeId: cn.id, owner: cn.owner, text: cn.name, fontSize: 10, x: rct.x, y: rct.y, bbox: rct.bbox, visible: true });
      }
    }
    for (i = 0; i < sNodes.length; i += 1) {
      var mn = sNodes[i];
      if (mn.isMajor || mn.intelKnown === false) { continue; }
      var rmn = searchPos(mn.ownerName, 9.5, mn.x, mn.y, [0, 11, 16, 22], A8, false, 1);
      if (rmn.found) {
        placed.push({ id: 'LBL_MIN_' + mn.id, kind: 'minor', nodeId: mn.id, owner: mn.owner, text: mn.ownerName, fontSize: 9.5, x: rmn.x, y: rmn.y, bbox: rmn.bbox, visible: true });
      }
    }
    return placed;
  }

  Game.MapLabelsGeom = {
    estimateTextBox: estimateTextBox,
    boxesOverlap: boxesOverlap,
    placeLabels: placeLabels
  };
})(window.Game);
