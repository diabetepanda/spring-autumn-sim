/**
 * ui/map_interact.js
 * 地圖互動控制器（D-029）：
 * - 滑鼠滾輪縮放、拖曳平移與「＋」「－」「重置」按鈕
 * - 城市游標懸停公開資訊提示框（城名、所屬國、是否為國都）
 * - 點擊國都、城邑或領土切換並高亮國家
 * 僅讀取公開 DOM 資料屬性，不接觸任何非公開鍵。
 */
(function (Game) {
  'use strict';

  var MIN_SCALE = 0.85;
  var MAX_SCALE = 4.2;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function attachInteractions(params) {
    var stage = params.stage;
    var host = params.host;
    var svg = params.svg;
    var tooltip = params.tooltip;
    var width = params.width;
    var height = params.height;
    var seedKey = params.seedKey || '';
    var onSelectCountry = params.onSelectCountry;

    if (!stage || !svg) { return; }

    var state = stage._mapViewState;
    if (!state || state.seedKey !== seedKey || state.baseW !== width || state.baseH !== height) {
      state = { seedKey: seedKey, baseW: width, baseH: height, vx: 0, vy: 0, vw: width, vh: height };
      stage._mapViewState = state;
    }

    function applyViewBox() {
      var minW = width / MAX_SCALE;
      var maxW = width / MIN_SCALE;
      state.vw = clamp(state.vw, minW, maxW);
      state.vh = state.vw * (height / width);
      var padX = width * 0.25;
      var padY = height * 0.25;
      state.vx = clamp(state.vx, -padX, width - state.vw + padX);
      state.vy = clamp(state.vy, -padY, height - state.vh + padY);
      svg.setAttribute(
        'viewBox',
        state.vx.toFixed(1) + ' ' + state.vy.toFixed(1) + ' ' + state.vw.toFixed(1) + ' ' + state.vh.toFixed(1)
      );
      var zoomScale = width / Math.max(1, state.vw);
      svg.classList.toggle('zoom-level-2', zoomScale >= 1.55);
    }

    function zoomBy(factor, focusRatioX, focusRatioY) {
      var rx = typeof focusRatioX === 'number' ? focusRatioX : 0.5;
      var ry = typeof focusRatioY === 'number' ? focusRatioY : 0.5;
      var oldW = state.vw;
      var oldH = state.vh;
      var newW = clamp(oldW / factor, width / MAX_SCALE, width / MIN_SCALE);
      var newH = newW * (height / width);
      state.vx += (oldW - newW) * rx;
      state.vy += (oldH - newH) * ry;
      state.vw = newW;
      state.vh = newH;
      applyViewBox();
    }

    function resetView() {
      state.vx = 0;
      state.vy = 0;
      state.vw = width;
      state.vh = height;
      applyViewBox();
    }

    applyViewBox();

    var bar = document.createElement('div');
    bar.className = 'map-zoom-bar';

    var btnIn = document.createElement('button');
    btnIn.type = 'button';
    btnIn.className = 'map-zoom-btn';
    btnIn.textContent = '＋';
    btnIn.setAttribute('aria-label', '放大地圖');
    btnIn.addEventListener('click', function () { zoomBy(1.28, 0.5, 0.5); });

    var btnOut = document.createElement('button');
    btnOut.type = 'button';
    btnOut.className = 'map-zoom-btn';
    btnOut.textContent = '－';
    btnOut.setAttribute('aria-label', '縮小地圖');
    btnOut.addEventListener('click', function () { zoomBy(1 / 1.28, 0.5, 0.5); });

    var btnReset = document.createElement('button');
    btnReset.type = 'button';
    btnReset.className = 'map-zoom-btn';
    btnReset.textContent = '重置';
    btnReset.addEventListener('click', resetView);

    bar.appendChild(btnIn);
    bar.appendChild(btnOut);
    bar.appendChild(btnReset);
    stage.appendChild(bar);

    host.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var rect = svg.getBoundingClientRect();
      var rx = rect.width > 0 ? clamp((ev.clientX - rect.left) / rect.width, 0, 1) : 0.5;
      var ry = rect.height > 0 ? clamp((ev.clientY - rect.top) / rect.height, 0, 1) : 0.5;
      zoomBy(ev.deltaY < 0 ? 1.18 : 1 / 1.18, rx, ry);
    }, { passive: false });

    var dragging = false;
    var movedDist = 0;
    var startClientX = 0;
    var startClientY = 0;
    var startVx = 0;
    var startVy = 0;

    host.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0) { return; }
      dragging = true;
      movedDist = 0;
      startClientX = ev.clientX;
      startClientY = ev.clientY;
      startVx = state.vx;
      startVy = state.vy;
      host.classList.add('dragging');
    });

    function onMove(ev) {
      if (!dragging) { return; }
      var dx = ev.clientX - startClientX;
      var dy = ev.clientY - startClientY;
      movedDist = Math.max(movedDist, Math.abs(dx) + Math.abs(dy));
      var rect = svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        state.vx = startVx - (dx / rect.width) * state.vw;
        state.vy = startVy - (dy / rect.height) * state.vh;
        applyViewBox();
      }
    }

    function endDrag() {
      if (!dragging) { return; }
      dragging = false;
      host.classList.remove('dragging');
    }

    host.addEventListener('mousemove', onMove);
    host.addEventListener('mouseup', endDrag);
    host.addEventListener('mouseleave', endDrag);

    function positionTooltip(ev) {
      if (!tooltip) { return; }
      var rect = stage.getBoundingClientRect();
      var x = ev.clientX - rect.left + 12;
      var y = ev.clientY - rect.top + 12;
      if (x + 170 > rect.width) { x = Math.max(8, x - 185); }
      if (y + 72 > rect.height) { y = Math.max(8, y - 78); }
      tooltip.style.left = x + 'px';
      tooltip.style.top = y + 'px';
    }

    function setHoveredCityLabel(nodeId, hovered) {
      if (!nodeId) { return; }
      var lbls = svg.querySelectorAll('.map-lbl-city[data-node-id="' + nodeId + '"]');
      var k;
      for (k = 0; k < lbls.length; k += 1) {
        lbls[k].classList.toggle('is-hovered', Boolean(hovered));
      }
    }

    var nodeHits = svg.querySelectorAll('.map-node-hit');
    var i;
    for (i = 0; i < nodeHits.length; i += 1) {
      (function bindNode(el) {
        el.addEventListener('mouseenter', function (ev) {
          setHoveredCityLabel(el.getAttribute('data-node-id'), true);
          if (!tooltip) { return; }
          var nName = el.getAttribute('data-node-name') || '';
          var oName = el.getAttribute('data-owner-name') || '';
          var isMaj = el.getAttribute('data-is-major') === '1';
          var nType = el.getAttribute('data-node-type') || '邑';
          var capTxt = nType === '都' ? '是（國都）' : (nType === '關' ? '否（關塞）' : '否（一般城邑）');
          tooltip.innerHTML = '';
          var tDiv = document.createElement('div');
          tDiv.className = 'map-tooltip-title';
          tDiv.textContent = '城邑：' + nName;
          var oDiv = document.createElement('div');
          oDiv.textContent = '所屬國：' + (isMaj ? (oName + '國') : (oName + '（背景小邦）'));
          var cDiv = document.createElement('div');
          cDiv.textContent = '是否為國都：' + capTxt;
          tooltip.appendChild(tDiv);
          tooltip.appendChild(oDiv);
          tooltip.appendChild(cDiv);
          tooltip.style.display = 'block';
          positionTooltip(ev);
        });
        el.addEventListener('mousemove', positionTooltip);
        el.addEventListener('mouseleave', function () {
          setHoveredCityLabel(el.getAttribute('data-node-id'), false);
          if (tooltip) { tooltip.style.display = 'none'; }
        });
        el.addEventListener('click', function () {
          if (movedDist > 5) { return; }
          if (typeof params.onSelectNode === 'function') {
            params.onSelectNode(el.getAttribute('data-node-id'));
          }
          if (el.getAttribute('data-is-major') === '1' && typeof onSelectCountry === 'function') {
            onSelectCountry(el.getAttribute('data-owner'));
          }
        });
      })(nodeHits[i]);
    }

    var plateHits = svg.querySelectorAll('.map-plate-hit');
    for (i = 0; i < plateHits.length; i += 1) {
      (function bindPlate(el) {
        el.addEventListener('mouseenter', function (ev) {
          if (el.getAttribute('data-intel-known') !== '0') {
            setHoveredCityLabel(el.getAttribute('data-node-id'), true);
            return;
          }
          if (!tooltip) { return; }
          tooltip.innerHTML = '';
          var tDiv = document.createElement('div');
          tDiv.className = 'map-tooltip-title';
          tDiv.textContent = '遠方區域：情報不詳';
          tooltip.appendChild(tDiv);
          tooltip.style.display = 'block';
          positionTooltip(ev);
        });
        el.addEventListener('mousemove', function (ev) {
          if (el.getAttribute('data-intel-known') === '0') { positionTooltip(ev); }
        });
        el.addEventListener('mouseleave', function () {
          setHoveredCityLabel(el.getAttribute('data-node-id'), false);
          if (tooltip && el.getAttribute('data-intel-known') === '0') { tooltip.style.display = 'none'; }
        });
        el.addEventListener('click', function () {
          if (movedDist > 5 || el.getAttribute('data-intel-known') === '0') { return; }
          if (typeof params.onSelectNode === 'function') {
            params.onSelectNode(el.getAttribute('data-node-id'));
          }
          if (el.getAttribute('data-is-major') === '1' && typeof onSelectCountry === 'function') {
            onSelectCountry(el.getAttribute('data-owner'));
          }
        });
      })(plateHits[i]);
    }
  }

  Game.UI.MapInteract = {
    attachInteractions: attachInteractions
  };
})(window.Game);
