/**
 * ui/map_svg_layers.js
 * 從 ui/map_svg.js 拆出（4A+++b 拆檔）：道路、城邑節點、軍隊與行軍預覽 SVG 圖層建構（零真相鍵、單檔 ≤ 340 行）。
 */
(function (Game) {
  'use strict';

  function escXml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function polylineToPath(pts) {
    if (!pts || pts.length < 2) { return ''; }
    var d = ['M' + pts[0].x.toFixed(1) + ',' + pts[0].y.toFixed(1)];
    var i;
    for (i = 1; i < pts.length; i += 1) {
      d.push('L' + pts[i].x.toFixed(1) + ',' + pts[i].y.toFixed(1));
    }
    return d.join(' ');
  }

  function buildRoadMarkup(roads) {
    var out = ['<g id="map-roads">'];
    var i;
    for (i = 0; i < roads.length; i += 1) {
      var r = roads[i];
      var x1 = r.from.x.toFixed(1);
      var y1 = r.from.y.toFixed(1);
      var x2 = r.to.x.toFixed(1);
      var y2 = r.to.y.toFixed(1);
      out.push('<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="#8c7a65" stroke-width="1.0" stroke-opacity="0.42" stroke-linecap="round"/>');

      var px = -r.uy;
      var py = r.ux;
      if (r.terrain === '丘陵') {
        var ticks = [0.32, 0.5, 0.68];
        var tIdx;
        for (tIdx = 0; tIdx < ticks.length; tIdx += 1) {
          var tx = r.from.x + (r.to.x - r.from.x) * ticks[tIdx];
          var ty = r.from.y + (r.to.y - r.from.y) * ticks[tIdx];
          var hx1 = (tx - px * 3.5 - r.ux * 2.2).toFixed(1);
          var hy1 = (ty - py * 3.5 - r.uy * 2.2).toFixed(1);
          var hx2 = (tx + px * 3.5 + r.ux * 2.2).toFixed(1);
          var hy2 = (ty + py * 3.5 + r.uy * 2.2).toFixed(1);
          out.push('<line x1="' + hx1 + '" y1="' + hy1 + '" x2="' + hx2 + '" y2="' + hy2 + '" stroke="#8c7b67" stroke-width="0.85" stroke-opacity="0.45"/>');
        }
      } else if (r.terrain === '山地' || r.terrain === '關隘') {
        var mx = r.mx;
        var my = r.my;
        var mPath = 'M' + (mx - 9).toFixed(1) + ',' + (my + 3).toFixed(1) +
          ' L' + (mx - 4).toFixed(1) + ',' + (my - 5).toFixed(1) +
          ' L' + (mx + 1).toFixed(1) + ',' + (my + 3).toFixed(1) +
          ' M' + (mx - 1).toFixed(1) + ',' + (my + 3).toFixed(1) +
          ' L' + (mx + 4.5).toFixed(1) + ',' + (my - 4).toFixed(1) +
          ' L' + (mx + 9.5).toFixed(1) + ',' + (my + 3).toFixed(1);
        out.push('<path d="' + mPath + '" fill="#f2ead6" fill-opacity="0.72" stroke="#5a4b3c" stroke-width="1.05" stroke-opacity="0.62" stroke-linejoin="round"/>');
        if (r.terrain === '關隘') {
          var gx = (mx - 4.5).toFixed(1);
          var gy = (my - 4).toFixed(1);
          out.push('<rect x="' + gx + '" y="' + gy + '" width="9" height="7" fill="#efe4cb" fill-opacity="0.78" stroke="#4a3b2d" stroke-width="1.0" stroke-opacity="0.68"/>');
          out.push('<line x1="' + mx.toFixed(1) + '" y1="' + (my - 0.5).toFixed(1) + '" x2="' + mx.toFixed(1) + '" y2="' + (my + 3).toFixed(1) + '" stroke="#4a3b2d" stroke-width="1.35" stroke-opacity="0.68"/>');
        }
      } else if (r.terrain === '河川' || r.ford) {
        var span = 18;
        var amp = 5 * r.waveSign;
        var sx = r.mx - px * span;
        var sy = r.my - py * span;
        var ex = r.mx + px * span;
        var ey = r.my + py * span;
        var c1x = r.mx - px * (span * 0.45) + r.ux * amp;
        var c1y = r.my - py * (span * 0.45) + r.uy * amp;
        var c2x = r.mx + px * (span * 0.45) - r.ux * amp;
        var c2y = r.my + py * (span * 0.45) - r.uy * amp;
        var wPath = 'M' + sx.toFixed(1) + ',' + sy.toFixed(1) +
          ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) +
          ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) +
          ' ' + ex.toFixed(1) + ',' + ey.toFixed(1);
        out.push('<path d="' + wPath + '" fill="none" stroke="#487b9c" stroke-width="2.1" stroke-opacity="0.58" stroke-linecap="round"/>');
        out.push('<path d="' + wPath + '" fill="none" stroke="#9cc3d9" stroke-width="0.8" stroke-opacity="0.55" stroke-linecap="round"/>');
        if (r.ford) {
          var f1x = (r.mx - r.ux * 4 - px * 3).toFixed(1);
          var f1y = (r.my - r.uy * 4 - py * 3).toFixed(1);
          var f2x = (r.mx + r.ux * 4 - px * 3).toFixed(1);
          var f2y = (r.my + r.uy * 4 - py * 3).toFixed(1);
          out.push('<line x1="' + f1x + '" y1="' + f1y + '" x2="' + f2x + '" y2="' + f2y + '" stroke="#f5eedc" stroke-width="1.3"/>');
        }
      }
    }
    out.push('</g>');
    return out.join('');
  }

  function buildNodesMarkup(nodes) {
    var out = ['<g id="map-nodes">'];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      if (n.intelKnown === false) { continue; }
      var isMaj = Boolean(n.isMajor);
      var titleTxt = isMaj
        ? (n.ownerName + '國 · ' + n.name + '（' + n.type + '）')
        : (n.ownerName + '（背景小邦：' + n.name + '）');
      out.push(
        '<g class="map-node-hit" style="cursor:' + (isMaj ? 'pointer' : 'default') + ';"' +
        ' data-node-id="' + escXml(n.id) + '"' +
        ' data-node-name="' + escXml(n.name) + '"' +
        ' data-owner="' + escXml(n.owner) + '"' +
        ' data-owner-name="' + escXml(n.ownerName) + '"' +
        ' data-is-major="' + (isMaj ? '1' : '0') + '"' +
        ' data-node-type="' + escXml(n.type) + '">' +
        '<title>' + escXml(titleTxt) + '</title>'
      );
      if (!isMaj) {
        out.push('<circle cx="' + n.x + '" cy="' + n.y + '" r="2.7" fill="#c7bfb0" stroke="#7d7466" stroke-width="0.9"/>');
      } else if (n.type === '都') {
        var bx = (n.x - 6.5).toFixed(1);
        var by = (n.y - 3.5).toFixed(1);
        out.push('<rect x="' + bx + '" y="' + by + '" width="13" height="8" fill="' + escXml(n.color) + '" stroke="#221911" stroke-width="1.3"/>');
        var cr = 'M' + (n.x - 6.5).toFixed(1) + ',' + (n.y - 3.5).toFixed(1) +
          ' V' + (n.y - 6.5).toFixed(1) + ' H' + (n.x - 3.5).toFixed(1) + ' V' + (n.y - 3.5).toFixed(1) +
          ' M' + (n.x - 1.5).toFixed(1) + ',' + (n.y - 3.5).toFixed(1) +
          ' V' + (n.y - 6.5).toFixed(1) + ' H' + (n.x + 1.5).toFixed(1) + ' V' + (n.y - 3.5).toFixed(1) +
          ' M' + (n.x + 3.5).toFixed(1) + ',' + (n.y - 3.5).toFixed(1) +
          ' V' + (n.y - 6.5).toFixed(1) + ' H' + (n.x + 6.5).toFixed(1) + ' V' + (n.y - 3.5).toFixed(1);
        out.push('<path d="' + cr + '" fill="' + escXml(n.color) + '" stroke="#221911" stroke-width="1.1"/>');
        out.push('<rect x="' + (n.x - 1.6).toFixed(1) + '" y="' + (n.y + 0.5).toFixed(1) + '" width="3.2" height="4" fill="#f5eedc"/>');
      } else if (n.type === '關') {
        out.push('<rect x="' + (n.x - 4.2).toFixed(1) + '" y="' + (n.y - 4.2).toFixed(1) + '" width="8.4" height="8.4" fill="' + escXml(n.color) + '" stroke="#241b12" stroke-width="1.2"/>');
        out.push('<line x1="' + n.x + '" y1="' + (n.y - 0.5).toFixed(1) + '" x2="' + n.x + '" y2="' + (n.y + 4.2).toFixed(1) + '" stroke="#f5eedc" stroke-width="1.5"/>');
      } else {
        out.push('<circle cx="' + n.x + '" cy="' + n.y + '" r="4.1" fill="' + escXml(n.color) + '" stroke="#241b12" stroke-width="1.2"/>');
        out.push('<circle cx="' + n.x + '" cy="' + n.y + '" r="1.4" fill="#f7f1e3"/>');
      }
      out.push('</g>');
    }
    out.push('</g>');
    return out.join('');
  }

  function buildArmiesMarkup(armies, scoutedEnemies, coalitionArmies, massingWarnings) {
    var listA = Array.isArray(armies) ? armies : [];
    var listS = Array.isArray(scoutedEnemies) ? scoutedEnemies : [];
    var listC = Array.isArray(coalitionArmies) ? coalitionArmies : [];
    var listM = Array.isArray(massingWarnings) ? massingWarnings : [];
    if (listA.length === 0 && listS.length === 0 && listC.length === 0 && listM.length === 0) { return ''; }
    var scoutKeySet = {};
    var i;
    for (i = 0; i < listS.length; i += 1) {
      scoutKeySet[listS[i].ownerId + '|' + Math.round(listS[i].x) + '|' + Math.round(listS[i].y)] = true;
    }
    var out = ['<g id="map-armies" pointer-events="none">'];
    for (i = 0; i < listA.length; i += 1) {
      var a = listA[i];
      if (!a.isMine && scoutKeySet[a.ownerId + '|' + Math.round(a.x) + '|' + Math.round(a.y)]) {
        continue;
      }
      if (typeof a.toX === 'number' && typeof a.toY === 'number') {
        out.push('<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + a.toX.toFixed(1) + '" y2="' + a.toY.toFixed(1) + '" stroke="' + escXml(a.color) + '" stroke-width="2.4" stroke-dasharray="4,2"/>');
      }
      var mx = a.x;
      var my = a.y - 9;
      out.push('<polygon points="' + (mx - 5).toFixed(1) + ',' + (my + 4).toFixed(1) + ' ' + mx.toFixed(1) + ',' + (my - 5).toFixed(1) + ' ' + (mx + 5).toFixed(1) + ',' + (my + 4).toFixed(1) + '" fill="' + escXml(a.color) + '" stroke="#1e160f" stroke-width="1.1"/>');
      if (a.isMine && a.mapBadgeText) {
        var txt = String(a.mapBadgeText);
        var bw = Math.max(30, txt.length * 7.2 + 8);
        var bx = mx + 7;
        var by = my - 8;
        out.push('<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="13" rx="2.5" fill="#fffdf6" fill-opacity="0.92" stroke="' + escXml(a.color) + '" stroke-width="0.9"/>');
        out.push('<text x="' + (bx + 4).toFixed(1) + '" y="' + (by + 9.8).toFixed(1) + '" font-size="9" font-weight="bold" fill="#231910">' + escXml(txt) + '</text>');
      }
    }
    if (listS.length > 0) {
      out.push('<g id="map-scouted-enemies" pointer-events="none">');
      for (i = 0; i < listS.length; i += 1) {
        var s = listS[i];
        if (typeof s.targetX === 'number' && typeof s.targetY === 'number') {
          out.push('<line x1="' + s.x.toFixed(1) + '" y1="' + s.y.toFixed(1) + '" x2="' + s.targetX.toFixed(1) + '" y2="' + s.targetY.toFixed(1) + '" stroke="#a81c1c" stroke-width="2.3" stroke-dasharray="5,3"/>');
          var sAng = Math.atan2(s.targetY - s.y, s.targetX - s.x);
          var ax1 = (s.targetX - Math.cos(sAng - 0.5) * 9).toFixed(1);
          var ay1 = (s.targetY - Math.sin(sAng - 0.5) * 9).toFixed(1);
          var ax2 = (s.targetX - Math.cos(sAng + 0.5) * 9).toFixed(1);
          var ay2 = (s.targetY - Math.sin(sAng + 0.5) * 9).toFixed(1);
          out.push('<polygon points="' + s.targetX.toFixed(1) + ',' + s.targetY.toFixed(1) + ' ' + ax1 + ',' + ay1 + ' ' + ax2 + ',' + ay2 + '" fill="#a81c1c" stroke="#fff7e2" stroke-width="0.8"/>');
        }
        var sx = s.x;
        var sy = s.y - 10;
        out.push('<polygon data-scout-warning="1" points="' + sx.toFixed(1) + ',' + (sy - 6).toFixed(1) + ' ' + (sx + 6).toFixed(1) + ',' + sy.toFixed(1) + ' ' + sx.toFixed(1) + ',' + (sy + 6).toFixed(1) + ' ' + (sx - 6).toFixed(1) + ',' + sy.toFixed(1) + '" fill="' + escXml(s.color) + '" stroke="#a81c1c" stroke-width="1.5"/>');
        if (s.mapBadgeText) {
          var sTxt = String(s.mapBadgeText);
          var sBw = Math.max(46, sTxt.length * 7.4 + 10);
          var sBx = sx + 8;
          var sBy = sy - 7;
          out.push('<rect x="' + sBx.toFixed(1) + '" y="' + sBy.toFixed(1) + '" width="' + sBw.toFixed(1) + '" height="14" rx="2.5" fill="#fdecea" fill-opacity="0.95" stroke="#a81c1c" stroke-width="1.0"/>');
          out.push('<text x="' + (sBx + 4).toFixed(1) + '" y="' + (sBy + 10.2).toFixed(1) + '" font-size="9" font-weight="bold" fill="#7f1010">' + escXml(sTxt) + '</text>');
        }
      }
      out.push('</g>');
    }
    if (listC.length > 0) {
      out.push('<g id="map-coalition-armies" pointer-events="none">');
      for (i = 0; i < listC.length; i += 1) {
        var ca = listC[i];
        var cCol = escXml(ca.color || '#2b5f8a');
        if (typeof ca.targetX === 'number' && typeof ca.targetY === 'number') {
          out.push('<line x1="' + ca.x.toFixed(1) + '" y1="' + ca.y.toFixed(1) + '" x2="' + ca.targetX.toFixed(1) + '" y2="' + ca.targetY.toFixed(1) + '" stroke="' + cCol + '" stroke-width="2.2" stroke-dasharray="6,3"/>');
        }
        var cx = ca.x;
        var cy = ca.y - 10;
        out.push('<polygon data-coalition-ally="1" points="' + (cx - 5.5).toFixed(1) + ',' + (cy + 4.5).toFixed(1) + ' ' + cx.toFixed(1) + ',' + (cy - 5.5).toFixed(1) + ' ' + (cx + 5.5).toFixed(1) + ',' + (cy + 4.5).toFixed(1) + '" fill="' + cCol + '" stroke="#fffdf6" stroke-width="1.3"/>');
        if (ca.badgeText) {
          var cTxt = String(ca.badgeText);
          var cBw = Math.max(42, cTxt.length * 7.2 + 8);
          var cBx = cx + 7;
          var cBy = cy - 7;
          out.push('<rect x="' + cBx.toFixed(1) + '" y="' + cBy.toFixed(1) + '" width="' + cBw.toFixed(1) + '" height="13" rx="2.5" fill="#f2f7fc" fill-opacity="0.93" stroke="' + cCol + '" stroke-width="1.0"/>');
          out.push('<text x="' + (cBx + 4).toFixed(1) + '" y="' + (cBy + 9.8).toFixed(1) + '" font-size="9" font-weight="bold" fill="#1c3550">' + escXml(cTxt) + '</text>');
        }
      }
      out.push('</g>');
    }
    if (listM.length > 0) {
      out.push('<g id="map-massing-warnings" pointer-events="none">');
      for (i = 0; i < listM.length; i += 1) {
        var mw = listM[i];
        if (typeof mw.targetX === 'number' && typeof mw.targetY === 'number') {
          out.push('<line x1="' + mw.x.toFixed(1) + '" y1="' + mw.y.toFixed(1) + '" x2="' + mw.targetX.toFixed(1) + '" y2="' + mw.targetY.toFixed(1) + '" stroke="#b45309" stroke-width="2.1" stroke-dasharray="4,3"/>');
        }
        out.push('<circle data-massing-warning="1" cx="' + mw.x.toFixed(1) + '" cy="' + mw.y.toFixed(1) + '" r="10.5" fill="none" stroke="#d97706" stroke-width="2.0" stroke-dasharray="3,2"/>');
        if (mw.mapBadgeText) {
          var mTxt = String(mw.mapBadgeText);
          var mBw = Math.max(48, mTxt.length * 7.2 + 10);
          var mBx = mw.x + 8;
          var mBy = mw.y + 5;
          out.push('<rect x="' + mBx.toFixed(1) + '" y="' + mBy.toFixed(1) + '" width="' + mBw.toFixed(1) + '" height="14" rx="2.5" fill="#fef3c7" fill-opacity="0.95" stroke="#b45309" stroke-width="1.0"/>');
          out.push('<text x="' + (mBx + 4).toFixed(1) + '" y="' + (mBy + 10.2).toFixed(1) + '" font-size="9" font-weight="bold" fill="#78350f">' + escXml(mTxt) + '</text>');
        }
      }
      out.push('</g>');
    }
    out.push('</g>');
    return out.join('');
  }

  function buildMarchPreviewMarkup(nodes, targetNodeId, routeNodeIds) {
    if (!Game.MapPlates || !Game.MapPlates.buildMarchPreviewGeom) { return ''; }
    var g = Game.MapPlates.buildMarchPreviewGeom(nodes || [], targetNodeId, routeNodeIds);
    if (!g || (!g.targetNode && g.points.length < 2)) { return ''; }
    var out = ['<g id="map-march-preview" pointer-events="none">'];
    if (g.points.length >= 2) {
      var dStr = polylineToPath(g.points);
      out.push('<path d="' + dStr + '" fill="none" stroke="#fff7e2" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.85"/>');
      out.push('<path d="' + dStr + '" fill="none" stroke="#b51c1c" stroke-width="2.8" stroke-dasharray="7,4" stroke-linecap="round" stroke-linejoin="round"/>');
      var pA = g.points[g.points.length - 2];
      var pB = g.points[g.points.length - 1];
      var ang = Math.atan2(pB.y - pA.y, pB.x - pA.x);
      var ax1 = (pB.x - Math.cos(ang - 0.5) * 11).toFixed(1);
      var ay1 = (pB.y - Math.sin(ang - 0.5) * 11).toFixed(1);
      var ax2 = (pB.x - Math.cos(ang + 0.5) * 11).toFixed(1);
      var ay2 = (pB.y - Math.sin(ang + 0.5) * 11).toFixed(1);
      out.push('<polygon points="' + pB.x.toFixed(1) + ',' + pB.y.toFixed(1) + ' ' + ax1 + ',' + ay1 + ' ' + ax2 + ',' + ay2 + '" fill="#b51c1c" stroke="#fff7e2" stroke-width="0.9"/>');
    }
    if (g.targetNode) {
      var tn = g.targetNode;
      out.push('<circle cx="' + tn.x.toFixed(1) + '" cy="' + tn.y.toFixed(1) + '" r="13" fill="none" stroke="#fff7e2" stroke-width="4.2"/>');
      out.push('<circle cx="' + tn.x.toFixed(1) + '" cy="' + tn.y.toFixed(1) + '" r="13" fill="none" stroke="#b51c1c" stroke-width="2.6"/>');
      out.push('<circle cx="' + tn.x.toFixed(1) + '" cy="' + tn.y.toFixed(1) + '" r="5" fill="#b51c1c" fill-opacity="0.35"/>');
    }
    out.push('</g>');
    return out.join('');
  }

  Game.UI.MapSvgLayers = {
    escXml: escXml,
    buildRoadMarkup: buildRoadMarkup,
    buildNodesMarkup: buildNodesMarkup,
    buildArmiesMarkup: buildArmiesMarkup,
    buildMarchPreviewMarkup: buildMarchPreviewMarkup
  };
})(window.Game);
