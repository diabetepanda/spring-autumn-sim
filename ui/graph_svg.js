/**
 * ui/graph_svg.js
 * D-036 關係圖純繪製層（SVG，零規則計算、零動畫）：
 * - 朝廷關係圖：畫派系色節點、結黨／不和／同宗連線（傳聞以虛線與可信度標示）。
 * - 列國關係圖：畫同盟／交戰／敵對／猜忌／親善連線，點擊連線顯示最近原因，無情報標「不詳」。
 */
(function (Game) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var _subMode = 'court';
  var _selectedInfo = '';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    var ks = Object.keys(attrs || {});
    var i;
    for (i = 0; i < ks.length; i += 1) { node.setAttribute(ks[i], String(attrs[ks[i]])); }
    return node;
  }

  function renderCourtSvg(host, data, onSelect) {
    var svg = svgEl('svg', { class: 'exp-graph-svg', viewBox: '0 0 ' + data.width + ' ' + data.height });
    var nodeById = {};
    data.nodes.forEach(function (n) { nodeById[n.id] = n; });

    data.edges.forEach(function (e) {
      var a = nodeById[e.fromId];
      var b = nodeById[e.toId];
      if (!a || !b) { return; }
      var stroke = e.kind === 'rival' ? '#b02a2a' : (e.kind === 'ally' ? '#2c6b45' : '#8c7a62');
      var dash = e.confidence === 'confirmed' ? '' : (e.confidence === 'rumor_high' ? '6,3' : '2,3');
      var attrs = { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: stroke, 'stroke-width': e.kind === 'clan' ? '1.3' : '2.4', cursor: 'pointer' };
      if (dash) { attrs['stroke-dasharray'] = dash; }
      var line = svgEl('line', attrs);
      line.addEventListener('click', function () {
        onSelect('【朝廷關係】' + a.name + ' ↔ ' + b.name + '：' + e.kindLabel + '（' + e.confidenceLabel + '）｜原因：' + e.reason);
      });
      svg.appendChild(line);
    });

    // 中央國君節點
    var c = data.centerNode;
    svg.appendChild(svgEl('circle', { cx: c.x, cy: c.y, r: 22, fill: '#5b251c', stroke: '#d4af37', 'stroke-width': 2.5 }));
    var ct = svgEl('text', { x: c.x, y: c.y + 4, 'text-anchor': 'middle', fill: '#fff', 'font-size': 12, 'font-weight': 'bold' });
    ct.textContent = '國君';
    svg.appendChild(ct);

    data.nodes.forEach(function (n) {
      var g = svgEl('g', { cursor: 'pointer' });
      g.appendChild(svgEl('rect', { x: n.x - 16, y: n.y - 16, width: 32, height: 32, rx: 3, fill: n.factionColor, stroke: '#2b2219', 'stroke-width': 1.5 }));
      var st = svgEl('text', { x: n.x, y: n.y + 4, 'text-anchor': 'middle', fill: '#fff', 'font-size': 11, 'font-weight': 'bold' });
      st.textContent = n.surname;
      g.appendChild(st);
      var lt = svgEl('text', { x: n.x, y: n.y + 28, 'text-anchor': 'middle', fill: '#26221e', 'font-size': 10 });
      lt.textContent = n.name;
      g.appendChild(lt);
      g.addEventListener('click', function () {
        onSelect('【大臣】' + n.title + ' ' + n.name + '（' + n.factionName + '）｜' + n.tagLine);
      });
      svg.appendChild(g);
    });

    host.appendChild(svg);
  }

  function renderDiplomacySvg(host, data, onSelect) {
    var svg = svgEl('svg', { class: 'exp-graph-svg', viewBox: '0 0 ' + data.width + ' ' + data.height });
    var nodeById = {};
    data.nodes.forEach(function (n) { nodeById[n.id] = n; });
    var colorMap = { war: '#b02020', allied: '#1f5f8b', hostile: '#c85a17', wary: '#9c7a1f', friendly: '#2c7a4b' };

    data.edges.forEach(function (e) {
      var a = nodeById[e.a];
      var b = nodeById[e.b];
      if (!a || !b) { return; }
      var attrs = {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        stroke: colorMap[e.status] || '#888',
        'stroke-width': e.status === 'war' ? '2.8' : '2.0',
        cursor: 'pointer'
      };
      if (e.status === 'wary') { attrs['stroke-dasharray'] = '5,3'; }
      var line = svgEl('line', attrs);
      line.addEventListener('click', function () {
        onSelect('【列國關係】' + e.aName + '國 ↔ ' + e.bName + '國：' + e.statusLabel + '｜最近原因：' + e.recentReason + '（截至第' + e.asOf.year + '年' + e.asOf.month + '月）');
      });
      svg.appendChild(line);
    });

    data.nodes.forEach(function (n) {
      var g = svgEl('g', { cursor: 'pointer' });
      g.appendChild(svgEl('circle', {
        cx: n.x, cy: n.y, r: n.isPlayer ? 20 : 15,
        fill: n.color, stroke: n.isPlayer ? '#ffd700' : '#2b2219', 'stroke-width': n.isPlayer ? 2.5 : 1.5
      }));
      var t = svgEl('text', { x: n.x, y: n.y + 4, 'text-anchor': 'middle', fill: '#fff', 'font-size': n.isPlayer ? 13 : 11, 'font-weight': 'bold' });
      t.textContent = n.name;
      g.appendChild(t);
      g.addEventListener('click', function () {
        var relList = data.edges.filter(function (e) { return e.a === n.id || e.b === n.id; }).map(function (e) {
          var other = e.a === n.id ? e.bName : e.aName;
          return other + '國(' + e.statusLabel + ')';
        });
        onSelect('【' + n.name + '國】已知關係：' + (relList.length ? relList.join('、') : '其餘列國關係皆為「' + data.unknownLabel + '」'));
      });
      svg.appendChild(g);
    });

    host.appendChild(svg);
  }

  function renderRelationsTab(parent, onRerender) {
    var head = el('div', 'exp-mem-head');
    head.style.marginBottom = '6px';
    head.appendChild(el('span', '', _subMode === 'court' ? '朝廷關係圖（實線已證實・虛線傳聞）' : '列國關係圖（點連線查原因・無情報標不詳）'));

    var sw = el('div', 'exp-map-mode-btns');
    [['court', '朝廷關係圖'], ['diplomacy', '列國關係圖']].forEach(function (p) {
      var b = el('button', 'exp-mode-btn' + (_subMode === p[0] ? ' active' : ''), p[1]);
      b.type = 'button';
      b.addEventListener('click', function () { _subMode = p[0]; _selectedInfo = ''; onRerender(); });
      sw.appendChild(b);
    });
    head.appendChild(sw);
    parent.appendChild(head);

    var wrap = el('div', 'exp-graph-wrap');
    var setSel = function (txt) { _selectedInfo = txt; onRerender(); };
    if (_subMode === 'court') {
      var cData = Game.Session.getCourtGraphView();
      if (cData) { renderCourtSvg(wrap, cData, setSel); }
      wrap.appendChild(el('div', 'seed-meta', '圖例：紅線不和｜綠線結黨／親近｜褐線同宗｜虛線為傳聞（點連線查可信度）'));
    } else {
      var dData = Game.Session.getDiplomacyGraphView();
      if (dData) { renderDiplomacySvg(wrap, dData, setSel); }
      wrap.appendChild(el('div', 'seed-meta', '圖例：深紅交戰｜青藍同盟｜橘紅敵對｜琥珀虛線猜忌｜翠綠親善｜未連線表「不詳」'));
    }
    parent.appendChild(wrap);

    parent.appendChild(el('div', 'exp-graph-info', _selectedInfo || '點選圖中任一節點或連線，檢視派系、可信度或最近交惡／締盟原因。'));
  }

  Game.UI.GraphSvg = {
    renderRelationsTab: renderRelationsTab,
    setSubMode: function (m) { _subMode = m; _selectedInfo = ''; }
  };
})(window.Game);
