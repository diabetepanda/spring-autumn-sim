/**
 * ui/screen_game.js
 * D-035 一屏主遊戲畫面（最低支援 1280×800，整頁不捲動，各面板內部獨立捲動）：
 * - 上方單行國情列（PanelTopBar）
 * - 左側地圖（大／小／收起三段切換）＋ 點城／點國精簡資訊列
 * - 右側六大操作分頁（朝廷、內政、軍事、外交、城池、關係）
 * - 下方事件列（PanelEvents：Top 3 本月要事置頂，一行標題 ≤ 24 字）
 */
(function (Game) {
  'use strict';

  var _mapSize = 'small';
  var _rightTab = 'court';
  var _inspectedCountryId = null;
  var _inspectedNodeId = null;
  var _mapPopupNodeId = null;
  var _lastActionError = null;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderGameScreen(root, onResetToSelect) {
    root.innerHTML = '';
    var state = Game.Session.getTurnState();
    if (!state) {
      root.appendChild(el('div', 'notice notice-error', '目前尚無進行中的國政進度，請先返回選國。'));
      return;
    }

    var dash = Game.Session.getDashboardView ? Game.Session.getDashboardView() : null;
    var cities = Game.Session.getCityListView ? Game.Session.getCityListView() : [];
    var memView = Game.Session.getMemorialsView ? Game.Session.getMemorialsView() : { active: [], history: [] };
    var pView = Game.Session.getPressureView ? Game.Session.getPressureView() : null;
    var nView = Game.Session.getNegotiationView ? Game.Session.getNegotiationView() : null;
    var sumView = Game.Session.getSummitView ? Game.Session.getSummitView() : null;
    var debView = Game.Session.getCourtDebateView ? Game.Session.getCourtDebateView() : null;
    var highlights = Game.Session.getMonthlyHighlights ? Game.Session.getMonthlyHighlights() : { top3: [], collapsed: [], totalCount: 0 };
    var rerender = function () { renderGameScreen(root, onResetToSelect); };

    var shell = el('div', 'exp-shell');

    // 1. 上方單行國情列
    Game.UI.PanelTopBar.renderTopBar(shell, state, dash, memView, {
      onAdvance: function () {
        var res = Game.Session.advanceOneMonth();
        _lastActionError = res.ok ? null : res.message;
        rerender();
      },
      onFastForward: function () {
        var res = Game.Session.fastForward();
        _lastActionError = res.ok ? null : res.message;
        rerender();
      },
      onReset: function () {
        _lastActionError = null;
        _inspectedCountryId = null;
        _inspectedNodeId = null;
        if (typeof onResetToSelect === 'function') { onResetToSelect(); }
      },
      onOpenTab: function (tab) { _rightTab = tab; rerender(); }
    });

    if (Game.UI.PanelPressure) {
      Game.UI.PanelPressure.renderUrgentPressureBanner(shell, pView, nView, {
        onOpenTab: function (tab) { _rightTab = tab; rerender(); },
        onRerender: rerender
      }, { summitView: sumView, courtDebateView: debView });
    }

    if (_lastActionError) {
      var err = el('div', 'notice notice-error', _lastActionError);
      err.style.margin = '2px 8px';
      err.style.padding = '3px 8px';
      shell.appendChild(err);
    }

    // 2. 中間雙欄工作區（左地圖 ＋ 右 6 分頁）
    var workspace = el('div', 'exp-workspace map-size-' + _mapSize);

    // 左側地圖面板（大／小／收起）
    var mapPane = el('div', 'exp-map-pane size-' + _mapSize);
    if (_mapSize === 'collapsed') {
      var expBtn = el('button', 'exp-vertical-expand', '展開地圖');
      expBtn.type = 'button';
      expBtn.addEventListener('click', function () { _mapSize = 'small'; rerender(); });
      mapPane.appendChild(expBtn);
    } else {
      var mBar = el('div', 'exp-map-toolbar');
      mBar.appendChild(el('strong', '', '天下疆域圖'));
      var mBtns = el('div', 'exp-map-mode-btns');
      [['large', '大'], ['small', '小'], ['collapsed', '收起']].forEach(function (pair) {
        var b = el('button', 'exp-mode-btn' + (_mapSize === pair[0] ? ' active' : ''), pair[1]);
        b.type = 'button';
        b.addEventListener('click', function () { _mapSize = pair[0]; rerender(); });
        mBtns.appendChild(b);
      });
      mBar.appendChild(mBtns);
      mapPane.appendChild(mBar);

      var mBody = el('div', 'exp-map-body');
      var mapWrap = el('div', 'map-container');
      mBody.appendChild(mapWrap);
      var popupHost = el('div', 'exp-map-popup-host');
      mBody.appendChild(popupHost);
      mapPane.appendChild(mBody);

      var inspectBox = el('div', 'exp-map-inspect');
      mapPane.appendChild(inspectBox);

      var renderPopup = function () {
        popupHost.innerHTML = '';
        if (!_mapPopupNodeId || !Game.Session.getNodeAssaultPopup || !Game.UI.PanelAssaultAdvisor) { return; }
        var pData = Game.Session.getNodeAssaultPopup(_mapPopupNodeId);
        if (!pData) { return; }
        Game.UI.PanelAssaultAdvisor.renderMapCityPopup(popupHost, pData, {
          onClose: function () { _mapPopupNodeId = null; popupHost.innerHTML = ''; },
          onAttack: function (pop) {
            _mapPopupNodeId = null;
            if (Game.UI.prepareMilitaryAssault) {
              Game.UI.prepareMilitaryAssault({
                targetNodeId: pop.nodeId,
                targetNodeName: pop.nodeName,
                troops: pop.recommendedCount || pop.fallbackDispatchCount,
                generalMinisterId: pop.topGeneralId,
                openPreview: true
              });
            }
            _rightTab = 'military';
            rerender();
          }
        });
      };

      var mapView = Game.Session.getPerceivedMap();
      var worldMeta = Game.Session.getWorldMeta();
      if (mapView && typeof Game.UI.renderMapSvg === 'function') {
        var drawMap = function () {
          var milHi = (_rightTab === 'military' && Game.UI.getMilitaryHighlight) ? Game.UI.getMilitaryHighlight() : null;
          Game.UI.renderMapSvg(mapWrap, mapView, _inspectedCountryId, function (cid) {
            _inspectedCountryId = cid;
            drawMap();
          }, {
            seed: worldMeta ? worldMeta.actualSeed : '',
            playerCountryId: state.playerCountryId,
            marchTargetNodeId: milHi ? milHi.targetNodeId : null,
            marchRouteNodeIds: milHi ? milHi.routeNodeIds : null,
            fillHeight: _mapSize === 'large',
            showLegend: false,
            onSelectNode: function (nid) {
              _inspectedNodeId = nid;
              _mapPopupNodeId = nid;
              if (Game.UI.CityPanel && Game.Session.getNodeInspectView) {
                Game.UI.CityPanel.renderNodeInspectBox(inspectBox, Game.Session.getNodeInspectView(nid));
              }
              renderPopup();
            }
          });
          if (_inspectedNodeId && Game.UI.CityPanel && Game.Session.getNodeInspectView) {
            Game.UI.CityPanel.renderNodeInspectBox(inspectBox, Game.Session.getNodeInspectView(_inspectedNodeId));
          } else {
            var tId = _inspectedCountryId || state.playerCountryId;
            var prof = Game.Session.getPublicCountryProfile(tId);
            inspectBox.textContent = prof
              ? ((tId === state.playerCountryId ? '【本國】' : '【檢視】') + prof.name + '國（' + prof.tierTitle + '・君主：' + prof.rulerName + '）— ' + prof.oneLiner)
              : '點選地圖城邑或國家檢視詳情。';
          }
          renderPopup();
        };
        drawMap();
      }
    }
    workspace.appendChild(mapPane);

    // 右側 6 分頁面板
    var rightPane = el('div', 'exp-right-pane');
    var tabBar = el('div', 'exp-right-tabs');
    var memCnt = (memView.active ? memView.active.length : 0) + (debView && debView.active ? 1 : 0);
    var memBadge = memCnt > 0 ? ('(' + memCnt + ')') : '';
    var ultCnt = ((pView && pView.ultimatums) ? pView.ultimatums.length : 0) + (sumView && sumView.active ? 1 : 0);
    var dipBadge = ultCnt > 0 ? ('(' + ultCnt + '!)') : '';
    [
      ['court', '朝廷' + memBadge],
      ['domestic', '內政'],
      ['military', '軍事'],
      ['diplomacy', '外交' + dipBadge],
      ['city', '國情・城池'],
      ['relations', '關係']
    ].forEach(function (pair) {
      var tb = el('button', 'exp-tab-btn' + (_rightTab === pair[0] ? ' active' : ''), pair[1]);
      tb.type = 'button';
      tb.setAttribute('data-tab', pair[0]);
      tb.addEventListener('click', function () { _rightTab = pair[0]; rerender(); });
      tabBar.appendChild(tb);
    });
    rightPane.appendChild(tabBar);

    var tabContent = el('div', 'exp-tab-content');
    if (_rightTab === 'court') {
      if (Game.UI.PanelCourtTab) { Game.UI.PanelCourtTab.renderCourtTab(tabContent, rerender); }
      else { Game.UI.renderCourtTab(tabContent, rerender); }
    } else if (_rightTab === 'domestic' || _rightTab === 'military' || _rightTab === 'diplomacy') {
      Game.UI.renderStateOpsTab(tabContent, _rightTab, rerender);
    } else if (_rightTab === 'city') {
      if (Game.UI.CityPanel) {
        Game.UI.CityPanel.renderDashboardPanel(tabContent, dash);
        Game.UI.CityPanel.renderCityListPanel(tabContent, cities);
        Game.UI.CityPanel.renderMonthlySummaryPanel(tabContent, dash);
      }
    } else if (_rightTab === 'relations') {
      if (Game.UI.PanelRelationsCols) { Game.UI.PanelRelationsCols.renderRelationsTab(tabContent, rerender); }
    }
    rightPane.appendChild(tabContent);
    workspace.appendChild(rightPane);
    shell.appendChild(workspace);

    // 3. 下方事件列（本月要事 Top 3 置頂）
    Game.UI.PanelEvents.renderEventsBar(shell, highlights, dash, function (tab) {
      _rightTab = tab;
      rerender();
    }, rerender);

    // 4. D-038 上朝場景覆蓋層（若朝會開啟中則覆蓋於一屏內）
    if (Game.UI.PanelAudience && memView && memView.audience) {
      Game.UI.PanelAudience.renderAudienceOverlay(shell, memView.audience, rerender);
    }
    // 5. 4B-4 通用談判覆蓋層
    if (Game.UI.PanelNegotiation && nView && nView.hasActive) {
      Game.UI.PanelNegotiation.renderNegotiationOverlay(shell, nView, rerender);
    }
    // 6. 4B-5 會盟與廷議覆蓋層
    if (Game.UI.PanelSummit && sumView && sumView.active) {
      Game.UI.PanelSummit.renderSummitOverlay(shell, sumView, rerender);
    }
    if (Game.UI.PanelCourtDebate && debView && debView.active) {
      Game.UI.PanelCourtDebate.renderDebateOverlay(shell, debView, rerender);
    }

    root.appendChild(shell);
  }

  Game.UI.renderGameScreen = renderGameScreen;
  Game.UI.setGameViewOptions = function (opts) {
    if (opts && opts.mapSize) { _mapSize = opts.mapSize; }
    if (opts && opts.rightTab) { _rightTab = opts.rightTab; }
    if (opts && Object.prototype.hasOwnProperty.call(opts, 'popupNodeId')) {
      _mapPopupNodeId = opts.popupNodeId;
      _inspectedNodeId = opts.popupNodeId;
    }
  };
})(window.Game);
