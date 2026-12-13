/**
 * ui/screen_state_ops.js
 * 4A 與 D-034 政務／軍務／外交三分頁選單（零動畫、零真相鍵；軍事分頁拆至 panel_military_tab.js 以保單檔 ≤ 340 行）。
 */
(function (Game) {
  'use strict';

  var _tab = 'domestic';
  var _selectedCmd = null;
  var _selectedLabel = '';
  var _lastReceipt = null;
  var _lastError = null;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderReceipt(parent) {
    if (_lastError) { parent.appendChild(el('div', 'notice notice-error', _lastError)); }
    if (!_lastReceipt) { return; }
    var box = el('div', 'receipt-box');
    box.appendChild(el('strong', '', '【命令回執】' + _lastReceipt.summary));
    box.appendChild(el('div', 'dash-sub', '已扣代價：' + _lastReceipt.costPaid));
    if (_lastReceipt.changes && _lastReceipt.changes.length > 0) {
      var ul = el('ul', 'profile-list');
      _lastReceipt.changes.forEach(function (ch) {
        ul.appendChild(el('li', '', ch.label + '：' + ch.before + ' → ' + ch.after));
      });
      box.appendChild(ul);
    }
    if (_lastReceipt.reaction) {
      box.appendChild(el('div', 'receipt-quote', _lastReceipt.reaction.ministerName + '：「' + _lastReceipt.reaction.quote + '」'));
    }
    parent.appendChild(box);
  }

  function renderPreviewCol(col, root, onBack) {
    var box = el('div', 'preview-box');
    box.appendChild(el('h3', 'section-heading', '下令前預覽'));
    if (!_selectedCmd) {
      box.appendChild(el('p', 'dash-sub', '請先於左側點選欲下達之命令，系統將預估數值變動、風險與見效月數。'));
      col.appendChild(box);
      return;
    }
    var pr = Game.Session.previewCommand('state', _selectedCmd);
    box.appendChild(el('div', 'dash-val', _selectedLabel || _selectedCmd.type));
    box.appendChild(el('p', '', pr.message));
    if (pr.changes && pr.changes.length > 0) {
      var ul = el('ul', 'profile-list');
      pr.changes.forEach(function (ch) {
        var cls = ch.direction === 'up' ? 'delta-up' : (ch.direction === 'down' ? 'delta-down' : '');
        ul.appendChild(el('li', cls, ch.label + '：' + ch.before + ' → ' + ch.after));
      });
      box.appendChild(ul);
    }
    if (pr.effectMonths > 0) {
      box.appendChild(el('div', 'dash-sub', '預估見效時間：約 ' + pr.effectMonths + ' 個月'));
    } else if (pr.ok) {
      box.appendChild(el('div', 'dash-sub', '預估見效時間：即刻生效'));
    }
    (pr.risks || []).forEach(function (rk) { box.appendChild(el('div', 'risk-note', '風險提示：' + rk)); });

    var btn = el('button', 'btn btn-primary', '確認下令');
    btn.type = 'button';
    btn.disabled = !pr.ok;
    if (!pr.ok) { btn.className += ' btn-disabled-row'; }
    btn.addEventListener('click', function () {
      var res = Game.Session.executeStateCommand(_selectedCmd);
      if (!res.ok) { _lastError = res.message; _lastReceipt = null; }
      else { _lastError = null; _lastReceipt = res.receipt; _selectedCmd = null; }
      renderStateOpsScreen(root, onBack);
    });
    box.appendChild(btn);
    col.appendChild(box);
  }

  function renderDomesticTab(col, ops, root, onBack) {
    col.appendChild(el('h3', 'section-heading', '內政政令'));
    ops.domesticOptions.forEach(function (opt) {
      var row = el('div', 'intel-item');
      var b = el('button', 'btn ' + (opt.ok ? 'btn-secondary' : 'btn-disabled-row'), opt.label);
      b.type = 'button';
      b.disabled = !opt.ok;
      b.addEventListener('click', function () {
        _selectedCmd = opt.cmd; _selectedLabel = opt.label;
        renderStateOpsScreen(root, onBack);
      });
      row.appendChild(b);
      row.appendChild(el('div', opt.ok ? 'dash-sub' : 'disabled-reason', opt.reason));
      col.appendChild(row);
    });

    col.appendChild(el('h3', 'section-heading', '修築城防（需數月完工）'));
    ops.fortifyOptions.forEach(function (fo) {
      var row = el('div', 'intel-item');
      var b = el('button', 'btn ' + (fo.ok ? 'btn-secondary' : 'btn-disabled-row'), '修築 ' + fo.nodeName + '（現況：' + fo.fortGrade + '）');
      b.type = 'button';
      b.disabled = !fo.ok;
      b.addEventListener('click', function () {
        _selectedCmd = { type: 'FORTIFY', nodeId: fo.nodeId }; _selectedLabel = '修築 ' + fo.nodeName;
        renderStateOpsScreen(root, onBack);
      });
      row.appendChild(b);
      row.appendChild(el('div', fo.ok ? 'dash-sub' : 'disabled-reason', fo.reason));
      col.appendChild(row);
    });
  }

  function renderMilitaryTab(col, ops, root, onBack) {
    if (Game.UI.PanelMilitaryTab) {
      Game.UI.PanelMilitaryTab.renderMilitaryTab(col, ops, function (cmd, label) {
        _selectedCmd = cmd;
        _selectedLabel = label;
        renderStateOpsScreen(root, onBack);
      }, function () {
        renderStateOpsScreen(root, onBack);
      });
    }
  }

  function renderDiplomacyTab(col, ops, root, onBack) {
    if (Game.UI.PanelCoalition && ops.coalitionView) {
      Game.UI.PanelCoalition.renderCoalitionPanel(col, ops.coalitionView, function (cmd, label) {
        _selectedCmd = cmd;
        _selectedLabel = label;
        renderStateOpsScreen(root, onBack);
      }, function () {
        renderStateOpsScreen(root, onBack);
      });
    }
    if (Game.UI.PanelDiplomacyCards && ops.diplomacyCards) {
      Game.UI.PanelDiplomacyCards.renderDiplomacyCards(col, ops.diplomacyCards, function (cmd, label) {
        _selectedCmd = cmd;
        _selectedLabel = label;
        renderStateOpsScreen(root, onBack);
      }, function () {
        renderStateOpsScreen(root, onBack);
      }, ops.pressureView);
      return;
    }
    col.appendChild(el('div', 'seed-meta', '尚無外交資訊卡資料。'));
  }

  function renderStateOpsScreen(root, onBack, initialTab) {
    if (initialTab) { _tab = initialTab; }
    root.innerHTML = '';
    var ops = Game.Session.getStateOpsView();
    if (!ops) { root.appendChild(el('div', 'notice notice-error', '尚無國政資料。')); return; }

    var top = el('div', 'panel game-header-bar');
    top.appendChild(el('h2', 'game-country-title', '國政、軍務與外交'));
    var backBtn = el('button', 'btn btn-secondary', '返回國政主畫面');
    backBtn.type = 'button';
    backBtn.addEventListener('click', function () { _selectedCmd = null; _lastReceipt = null; _lastError = null; if (onBack) { onBack(); } });
    top.appendChild(backBtn);
    root.appendChild(top);

    renderReceipt(root);

    if (ops.councilAdvice && ops.councilAdvice.length > 0) {
      var advP = el('div', 'panel');
      advP.appendChild(el('h3', 'section-heading', '群臣建議戰略方針（僅供參考，臣下各有私心）'));
      var ul = el('ul', 'profile-list');
      ops.councilAdvice.forEach(function (a) {
        ul.appendChild(el('li', '', a.ministerName + '（' + a.publicImage + '）建議【' + a.recommendedDirective + '】：' + a.summary));
      });
      advP.appendChild(ul);
      root.appendChild(advP);
    }

    var mainP = el('div', 'panel');
    var tabs = el('div', 'ops-tabs');
    [['domestic', '內政'], ['military', '軍事'], ['diplomacy', '外交']].forEach(function (pair) {
      var tb = el('button', 'ops-tab-btn' + (_tab === pair[0] ? ' active' : ''), pair[1]);
      tb.type = 'button';
      tb.addEventListener('click', function () { _tab = pair[0]; _selectedCmd = null; renderStateOpsScreen(root, onBack); });
      tabs.appendChild(tb);
    });
    mainP.appendChild(tabs);

    var layout = el('div', 'ops-layout');
    var left = el('div');
    var right = el('div');
    if (_tab === 'domestic') { renderDomesticTab(left, ops, root, onBack); }
    else if (_tab === 'military') { renderMilitaryTab(left, ops, root, onBack); }
    else { renderDiplomacyTab(left, ops, root, onBack); }
    renderPreviewCol(right, root, onBack);
    layout.appendChild(left);
    layout.appendChild(right);
    mainP.appendChild(layout);
    root.appendChild(mainP);
  }

  function renderStateOpsTab(container, tabName, onRerender) {
    if (tabName && tabName !== _tab) {
      _tab = tabName;
      _selectedCmd = null;
    }
    var ops = Game.Session.getStateOpsView();
    if (!ops) { container.appendChild(el('div', 'notice notice-error', '尚無國政資料。')); return; }
    var rerenderWrapper = function () { if (typeof onRerender === 'function') { onRerender(); } };
    renderReceipt(container);
    var layout = el('div', 'ops-layout');
    var left = el('div');
    var right = el('div');
    var dummyRoot = { innerHTML: '' };
    var bindRender = function () { rerenderWrapper(); };
    if (_tab === 'domestic') { renderDomesticTab(left, ops, dummyRoot, bindRender); }
    else if (_tab === 'military') { renderMilitaryTab(left, ops, dummyRoot, bindRender); }
    else { renderDiplomacyTab(left, ops, dummyRoot, bindRender); }
    renderPreviewCol(right, dummyRoot, bindRender);
    layout.appendChild(left);
    layout.appendChild(right);
    container.appendChild(layout);
  }

  var _origRenderStateOps = renderStateOpsScreen;
  renderStateOpsScreen = function (root, onBack, initialTab) {
    if (root && root.nodeType === 1) {
      _origRenderStateOps(root, onBack, initialTab);
    } else if (typeof onBack === 'function') {
      onBack();
    }
  };

  function setMilitaryTargetNode(nodeId) {
    return Game.UI.PanelMilitaryTab ? Game.UI.PanelMilitaryTab.setMilitaryTargetNode(nodeId) : false;
  }

  function getMilitaryHighlight() {
    return Game.UI.PanelMilitaryTab ? Game.UI.PanelMilitaryTab.getMilitaryHighlight() : null;
  }

  function prepareMilitaryAssault(opts) {
    if (!opts || !opts.targetNodeId || !Game.UI.PanelMilitaryTab) { return false; }
    _tab = 'military';
    var cmd = Game.UI.PanelMilitaryTab.applyAssaultPreset(opts);
    if (opts.openPreview && cmd) {
      _selectedCmd = cmd;
      _selectedLabel = '出兵征討' + (opts.targetNodeName ? ('（' + opts.targetNodeName + '）') : '');
      _lastError = null;
    }
    return Boolean(cmd);
  }

  function selectStatePreviewCmd(tabName, cmd, label) {
    if (tabName) { _tab = tabName; }
    _selectedCmd = cmd || null;
    _selectedLabel = label || '';
  }

  Game.UI.renderStateOpsScreen = renderStateOpsScreen;
  Game.UI.renderStateOpsTab = renderStateOpsTab;
  Game.UI.setMilitaryTargetNode = setMilitaryTargetNode;
  Game.UI.getMilitaryHighlight = getMilitaryHighlight;
  Game.UI.prepareMilitaryAssault = prepareMilitaryAssault;
  Game.UI.selectStatePreviewCmd = selectStatePreviewCmd;
})(window.Game);
