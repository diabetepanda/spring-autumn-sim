/**
 * ui/map_labels.js
 * 地圖地名 SVG 繪製與圖示化圖例元件（D-029）。
 * 僅使用系統毛筆感字體堆疊，不接觸任何非公開資料。
 */
(function (Game) {
  'use strict';

  var FONT_STACK = '&quot;Kaiti TC&quot;, &quot;BiauKai&quot;, &quot;STKaiti&quot;, &quot;DFKai-SB&quot;, &quot;Songti TC&quot;, serif';

  function escXml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildLabelsSvgMarkup(labels, selectedCountryId, playerCountryId, nearOwners) {
    var out = ['<g id="map-labels" pointer-events="none">'];
    var near = nearOwners || {};
    var i;
    for (i = 0; i < labels.length; i += 1) {
      var lb = labels[i];
      if (!lb.visible) { continue; }
      var fill = '#2b2118';
      var weight = 'normal';
      var strokeW = '2.4';
      var strokeCol = '#f3ebd8';
      var letterSpacing = '';
      var cls = 'map-lbl';
      if (lb.kind === 'country') {
        weight = 'bold';
        strokeW = '4.4';
        fill = lb.owner === playerCountryId ? '#7d1b1b'
          : (lb.owner === selectedCountryId ? '#6e4908' : '#20170f');
        letterSpacing = ' letter-spacing="2"';
        cls = 'map-lbl map-lbl-country';
      } else if (lb.kind === 'capital') {
        weight = 'bold';
        strokeW = '2.8';
        fill = lb.owner === playerCountryId ? '#6b1919' : '#2c2218';
        cls = 'map-lbl map-lbl-city ' + (near[lb.owner] ? 'is-near' : 'is-far');
      } else if (lb.kind === 'city') {
        strokeW = '2.2';
        fill = '#3f3428';
        cls = 'map-lbl map-lbl-city ' + (near[lb.owner] ? 'is-near' : 'is-far');
      } else if (lb.kind === 'minor') {
        strokeW = '2.0';
        fill = '#4a4035';
        cls = 'map-lbl map-lbl-city ' + (near[lb.owner] ? 'is-near' : 'is-far');
      } else if (lb.kind === 'fog') {
        strokeW = '2.0';
        fill = '#6b665e';
        cls = 'map-lbl map-lbl-fog';
      }
      out.push(
        '<text x="' + lb.x + '" y="' + lb.y + '"' +
        ' class="' + cls + '"' +
        ' data-label-kind="' + escXml(lb.kind) + '"' +
        ' data-owner="' + escXml(lb.owner || '') + '"' +
        (lb.nodeId ? (' data-node-id="' + escXml(lb.nodeId) + '"') : '') +
        ' text-anchor="middle" dominant-baseline="central"' +
        ' font-family="' + FONT_STACK + '"' +
        ' font-size="' + lb.fontSize + '"' +
        ' font-weight="' + weight + '"' + letterSpacing +
        ' fill="' + fill + '"' +
        ' stroke="' + strokeCol + '" stroke-width="' + strokeW + '"' +
        ' stroke-linejoin="round" paint-order="stroke">' +
        escXml(lb.text) + '</text>'
      );
    }
    out.push('</g>');
    return out.join('');
  }

  var LEGEND_ITEMS = [
    {
      label: '國都',
      svg: '<rect x="5" y="4" width="14" height="8" fill="#8b3a3a" stroke="#241b12" stroke-width="1.2"/><path d="M5,4 L5,2 L8,2 L8,4 M10.5,4 L10.5,2 L13.5,2 L13.5,4 M16,4 L16,2 L19,2 L19,4" fill="#8b3a3a" stroke="#241b12" stroke-width="1"/>'
    },
    {
      label: '一般城邑',
      svg: '<circle cx="12" cy="7" r="4" fill="#4a6b53" stroke="#241b12" stroke-width="1.2"/>'
    },
    {
      label: '關塞',
      svg: '<rect x="8" y="3" width="8" height="8" fill="#7a5c38" stroke="#241b12" stroke-width="1.2"/><line x1="12" y1="7" x2="12" y2="11" stroke="#f5eedc" stroke-width="1.4"/>'
    },
    {
      label: '背景小邦',
      svg: '<defs><pattern id="lg-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#e7e1d4"/><line x1="0" y1="0" x2="0" y2="5" stroke="#9e9585" stroke-width="1.3"/></pattern></defs><rect x="3" y="2" width="18" height="10" fill="url(#lg-hatch)" stroke="#7a7266" stroke-width="1"/>'
    },
    {
      label: '國界',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#2f251b" stroke-width="2.4"/>'
    },
    {
      label: '國內城界',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#6f604e" stroke-width="1.1" stroke-dasharray="3,2.5"/>'
    },
    {
      label: '平原道路',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#5e4c39" stroke-width="1.6"/>'
    },
    {
      label: '丘陵道路',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#5e4c39" stroke-width="1.5"/><path d="M6,10 L9,4 M11,10 L14,4 M16,10 L19,4" stroke="#7a6a58" stroke-width="1"/>'
    },
    {
      label: '山地／關隘',
      svg: '<line x1="1" y1="10" x2="23" y2="10" stroke="#5e4c39" stroke-width="1.3"/><path d="M3,10 L7,3 L11,10 M11,10 L15,4 L19,10" fill="#efe5cf" stroke="#3c3024" stroke-width="1.2"/>'
    },
    {
      label: '河川渡口',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#5e4c39" stroke-width="1.3"/><path d="M10,1 C14,4 8,10 13,13" fill="none" stroke="#487b9c" stroke-width="2.2" stroke-linecap="round"/>'
    },
    {
      label: '玩家國界',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#9e2424" stroke-width="3.2"/>'
    },
    {
      label: '選中國界',
      svg: '<line x1="2" y1="7" x2="22" y2="7" stroke="#c58b1a" stroke-width="2.6" stroke-dasharray="5,3"/>'
    }
  ];

  function renderLegend(container) {
    if (!container) { return; }
    var bar = document.createElement('div');
    bar.className = 'map-legend-bar';
    var i;
    for (i = 0; i < LEGEND_ITEMS.length; i += 1) {
      var it = LEGEND_ITEMS[i];
      var itemEl = document.createElement('span');
      itemEl.className = 'map-legend-item';
      itemEl.innerHTML = '<svg class="map-legend-icon" viewBox="0 0 24 14" aria-hidden="true">' +
        it.svg + '</svg><span>' + escXml(it.label) + '</span>';
      bar.appendChild(itemEl);
    }
    container.appendChild(bar);
  }

  Game.UI.MapLabels = {
    buildLabelsSvgMarkup: buildLabelsSvgMarkup,
    renderLegend: renderLegend
  };
})(window.Game);
