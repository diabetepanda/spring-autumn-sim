/**
 * ui/panel_military_tab.js
 * 從 screen_state_ops.js 拆出（4A+++b 拆檔）：軍事分頁表單、出兵勝算建議整合與地圖高亮聯動（單檔 ≤ 340 行）。
 */
(function (Game) {
  'use strict';

  var _milGenId = '';
  var _milTargetId = '';
  var _milTroops = 1000;
  var _milRouteIdx = 0;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderMilitaryTab(col, ops, onSelectCmd, onRerender) {
    if (Game.UI.PanelWarSettlement) {
      Game.UI.PanelWarSettlement.renderPendingLootCards(col, ops.pendingLootCards || [], onSelectCmd);
    }
    col.appendChild(el('h3', 'section-heading', '出兵征討（含討伐叛變新國）'));
    if (ops.generals.length === 0 || ops.targetNodes.length === 0) {
      col.appendChild(el('p', 'disabled-reason', ops.generals.length === 0 ? '目前無空閒在職大臣可領兵。' : '目前無交戰國或可討伐目標（攻打主要國須先於外交分頁宣戰）。'));
    } else {
      if (!_milGenId || !ops.generals.some(function (g) { return g.id === _milGenId; })) { _milGenId = ops.generals[0].id; }
      if (!_milTargetId || !ops.targetNodes.some(function (t) { return t.nodeId === _milTargetId; })) { _milTargetId = ops.targetNodes[0].nodeId; }
      var form = el('div', 'intel-item');
      var gSel = el('select');
      ops.generals.forEach(function (g) {
        var o = el('option', '', g.title + ' ' + g.name + '（兵權 ' + g.assignedTroopPct + '%）');
        o.value = g.id;
        if (g.id === _milGenId) { o.selected = true; }
        gSel.appendChild(o);
      });
      gSel.addEventListener('change', function () { _milGenId = gSel.value; onRerender(); });
      form.appendChild(el('div', 'dash-label', '主將：'));
      form.appendChild(gSel);

      var tSel = el('select');
      ops.targetNodes.forEach(function (t) {
        var o = el('option', '', t.ownerName + (t.isMinor ? '（小邦）' : '國') + ' · ' + t.nodeName);
        o.value = t.nodeId;
        if (t.nodeId === _milTargetId) { o.selected = true; }
        tSel.appendChild(o);
      });
      tSel.addEventListener('change', function () { _milTargetId = tSel.value; _milRouteIdx = 0; onRerender(); });
      form.appendChild(el('div', 'dash-label', '目標城邑：'));
      form.appendChild(tSel);

      var tInp = el('input');
      tInp.type = 'number'; tInp.min = '300'; tInp.step = '100'; tInp.value = String(_milTroops);
      tInp.id = 'input-mil-troops';
      tInp.addEventListener('change', function () { _milTroops = Math.max(300, Number(tInp.value) || 300); onRerender(); });
      form.appendChild(el('div', 'dash-label', '出兵人數：'));
      form.appendChild(tInp);

      var routes = Game.Session.getMarchRoutes(_milTargetId);
      if (routes.length > 0) {
        var rSel = el('select');
        routes.forEach(function (rt, idx) {
          var o = el('option', '', '路線 ' + (idx + 1) + '：預估 ' + rt.estimatedMonths + ' 月（' + rt.terrains.join('/') + (rt.hasFord ? '，含渡口' : '') + '）');
          o.value = String(idx);
          if (idx === _milRouteIdx) { o.selected = true; }
          rSel.appendChild(o);
        });
        rSel.addEventListener('change', function () { _milRouteIdx = Number(rSel.value) || 0; onRerender(); });
        form.appendChild(el('div', 'dash-label', '可行路線：'));
        form.appendChild(rSel);
      }

      if (Game.Session.getAssaultAdvice && Game.UI.PanelAssaultAdvisor) {
        var advice = Game.Session.getAssaultAdvice(_milTargetId, _milTroops, _milGenId, _milRouteIdx);
        Game.UI.PanelAssaultAdvisor.renderMilitaryAdvisor(form, advice, _milTroops, _milGenId, {
          onApplyTroops: function (cnt) {
            _milTroops = cnt;
            onRerender();
          },
          onApplyGeneral: function (gid) {
            _milGenId = gid;
            onRerender();
          }
        });
      }

      var prevBtn = el('button', 'btn btn-secondary', '預覽出兵方案');
      prevBtn.type = 'button';
      prevBtn.addEventListener('click', function () {
        onSelectCmd({
          type: 'DISPATCH_ARMY', generalMinisterId: _milGenId,
          targetNodeId: _milTargetId, troops: _milTroops, routeIndex: _milRouteIdx
        }, '出兵征討');
      });
      form.appendChild(prevBtn);
      col.appendChild(form);
    }

    col.appendChild(el('h3', 'section-heading', '在外軍隊（回師／駐守）'));
    if (ops.armies.length === 0) { col.appendChild(el('p', 'dash-sub', '目前無出征在外之軍隊。')); }
    ops.armies.forEach(function (a) {
      var row = el('div', 'intel-item');
      var stLabel = a.statusLabel || a.status;
      row.appendChild(el('div', 'intel-summary', a.generalName + '部｜' + stLabel + '｜位置：' + a.nodeName));
      var remPart = (a.remainingMonths > 0 && a.remainingText)
        ? ('（預計餘 ' + a.remainingText + '）') : '';
      var dstPart = a.destinationName ? ('目的地：' + a.destinationName + remPart + '｜') : '';
      var initPart = typeof a.initialTroops === 'number' ? ('／出發 ' + a.initialTroops) : '';
      row.appendChild(el('div', 'dash-sub', dstPart + '兵力：現 ' + a.ledgerTroops + initPart));
      if (a.supplyText) {
        row.appendChild(el('div', 'dash-sub', '補給：' + a.supplyText));
      }
      if (a.siegeStatusText) {
        row.appendChild(el('div', 'dash-sub', '攻城：' + a.siegeStatusText));
      }
      if (a.blockedText) {
        row.appendChild(el('div', 'risk-note', a.blockedText));
      }
      var btnBar = el('div');
      btnBar.style.marginTop = '4px';
      if (a.canRecall) {
        var b1 = el('button', 'btn btn-secondary', '命回師');
        b1.type = 'button';
        b1.addEventListener('click', function () { onSelectCmd({ type: 'RECALL_ARMY', armyId: a.id }, '命 ' + a.generalName + ' 回師'); });
        btnBar.appendChild(b1);
      } else if (a.canReroute) {
        var bRe = el('button', 'btn btn-secondary', a.isReturnBlocked ? '重新尋路' : '重尋歸途');
        bRe.type = 'button';
        bRe.addEventListener('click', function () { onSelectCmd({ type: 'RECALL_ARMY', armyId: a.id }, '命 ' + a.generalName + ' 重尋歸途'); });
        btnBar.appendChild(bRe);
      }
      if (a.canForceReturn) {
        var bForce = el('button', 'btn btn-secondary', '突圍歸國');
        bForce.type = 'button';
        bForce.addEventListener('click', function () { onSelectCmd({ type: 'FORCE_RETURN_ARMY', armyId: a.id }, '命 ' + a.generalName + ' 突圍歸國'); });
        btnBar.appendChild(bForce);
      }
      var b2 = el('button', 'btn btn-secondary', '就地駐守');
      b2.type = 'button'; b2.disabled = !a.canGarrison;
      b2.addEventListener('click', function () { onSelectCmd({ type: 'GARRISON_ARMY', armyId: a.id }, '命 ' + a.generalName + ' 駐守'); });
      btnBar.appendChild(b2);
      row.appendChild(btnBar);
      col.appendChild(row);
    });
    if (Game.UI.PanelWarSettlement) {
      Game.UI.PanelWarSettlement.renderWarSummaries(col, ops.warSummaries || []);
    }
  }

  function setMilitaryTargetNode(nodeId) {
    if (!nodeId) { return false; }
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    if (!ops || !Array.isArray(ops.targetNodes)) { return false; }
    if (!ops.targetNodes.some(function (t) { return t.nodeId === nodeId; })) { return false; }
    _milTargetId = nodeId;
    _milRouteIdx = 0;
    return true;
  }

  function getMilitaryHighlight() {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    if (!ops || !Array.isArray(ops.targetNodes) || ops.targetNodes.length === 0) { return null; }
    var tid = (_milTargetId && ops.targetNodes.some(function (t) { return t.nodeId === _milTargetId; }))
      ? _milTargetId
      : ops.targetNodes[0].nodeId;
    var routes = Game.Session.getMarchRoutes ? Game.Session.getMarchRoutes(tid) : [];
    var rt = routes[_milRouteIdx] || routes[0] || null;
    return { targetNodeId: tid, routeNodeIds: rt ? rt.path : [] };
  }

  function applyAssaultPreset(opts) {
    if (!opts || !opts.targetNodeId) { return null; }
    _milTargetId = opts.targetNodeId;
    if (opts.troops && opts.troops >= 300) { _milTroops = Math.round(opts.troops); }
    if (opts.generalMinisterId) { _milGenId = opts.generalMinisterId; }
    _milRouteIdx = 0;
    return {
      type: 'DISPATCH_ARMY',
      generalMinisterId: _milGenId,
      targetNodeId: _milTargetId,
      troops: _milTroops,
      routeIndex: _milRouteIdx
    };
  }

  Game.UI.PanelMilitaryTab = {
    renderMilitaryTab: renderMilitaryTab,
    setMilitaryTargetNode: setMilitaryTargetNode,
    getMilitaryHighlight: getMilitaryHighlight,
    applyAssaultPreset: applyAssaultPreset
  };
})(window.Game);
