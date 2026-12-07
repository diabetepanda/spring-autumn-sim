/**
 * ui/screen_court.js
 * 第三階段最小朝廷畫面（無動畫）：
 * - 顯示國君、攝政、繼承人、在職大臣（公開形象、描述性兵權、封地、戰績、親疏與已抵達徵兆）。
 * - 顯示大臣奏報、進言、招募／毛遂自薦、調查進度，並提供 7 類朝廷選單命令。
 * - 僅透過 Game.Session 存取公開檢視，絕不接觸任何隱藏真相。
 */
(function (Game) {
  'use strict';

  var _cmdMsg = null;
  var _cmdIsError = false;
  var _pendingCmd = null;
  var _pendingLabel = '';
  var _lastReceipt = null;
  var _highlightMinId = null;

  function makeEl(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) { el.className = cls; }
    if (text !== undefined && text !== null) { el.textContent = text; }
    return el;
  }

  function selectPreview(label, cmd, root, onBack) {
    _pendingCmd = cmd;
    _pendingLabel = label;
    renderCourtScreen(root, onBack);
  }

  function runCmd(cmd, root, onBack) {
    var res = Game.Session.executeCourtCommand(cmd);
    _cmdMsg = res.message;
    _cmdIsError = !res.ok;
    _lastReceipt = res.ok ? (res.receipt || null) : null;
    _highlightMinId = res.ok && res.receipt ? res.receipt.highlightTargetId : null;
    _pendingCmd = null;
    _pendingLabel = '';
    renderCourtScreen(root, onBack);
  }

  function renderCourtScreen(root, onBack) {
    root.innerHTML = '';
    var court = Game.Session.getCourtView();
    if (!court) {
      root.appendChild(makeEl('div', 'notice notice-error', '尚無朝廷資料，請先開局。'));
      return;
    }

    var topBar = makeEl('div', 'panel game-header-bar');
    var titleBox = makeEl('div');
    var r = court.ruler;
    var rulerText = '國君：' + r.name + '（' + r.age + '歲）';
    if (r.isMinor) { rulerText += '［幼主］'; }
    if (r.regentName) { rulerText += '｜攝政：' + r.regentName; }
    titleBox.appendChild(makeEl('h2', 'game-country-title', '朝廷議事與人事'));
    titleBox.appendChild(makeEl('div', 'seed-meta', rulerText));
    topBar.appendChild(titleBox);

    var backBtn = makeEl('button', 'btn btn-secondary', '返回國政主畫面');
    backBtn.type = 'button';
    backBtn.addEventListener('click', function () {
      _cmdMsg = null;
      if (typeof onBack === 'function') { onBack(); }
    });
    topBar.appendChild(backBtn);
    root.appendChild(topBar);

    if (_cmdMsg && _cmdIsError) {
      root.appendChild(makeEl('div', 'notice notice-error', _cmdMsg));
    }
    if (_lastReceipt) {
      var rBox = makeEl('div', 'receipt-box');
      rBox.appendChild(makeEl('strong', '', '【朝廷命令回執】' + _lastReceipt.summary));
      rBox.appendChild(makeEl('div', 'dash-sub', '已扣代價：' + _lastReceipt.costPaid));
      if (_lastReceipt.changes && _lastReceipt.changes.length > 0) {
        var rUl = makeEl('ul', 'profile-list');
        _lastReceipt.changes.forEach(function (ch) {
          rUl.appendChild(makeEl('li', '', ch.label + '：' + ch.before + ' → ' + ch.after));
        });
        rBox.appendChild(rUl);
      }
      if (_lastReceipt.reaction) {
        rBox.appendChild(makeEl('div', 'receipt-quote', _lastReceipt.reaction.ministerName + '：「' + _lastReceipt.reaction.quote + '」'));
      }
      root.appendChild(rBox);
    }
    if (_pendingCmd) {
      var pr = Game.Session.previewCommand('court', _pendingCmd);
      var pBox = makeEl('div', 'preview-box');
      pBox.style.marginBottom = '12px';
      pBox.appendChild(makeEl('strong', '', '【下令前預覽】' + _pendingLabel));
      pBox.appendChild(makeEl('p', '', pr.message));
      if (pr.changes && pr.changes.length > 0) {
        var pUl = makeEl('ul', 'profile-list');
        pr.changes.forEach(function (ch) {
          var cls = ch.direction === 'up' ? 'delta-up' : (ch.direction === 'down' ? 'delta-down' : '');
          pUl.appendChild(makeEl('li', cls, ch.label + '：' + ch.before + ' → ' + ch.after));
        });
        pBox.appendChild(pUl);
      }
      pBox.appendChild(makeEl('div', 'dash-sub', pr.effectMonths > 0 ? ('預估見效：約 ' + pr.effectMonths + ' 個月') : '預估見效：即刻生效'));
      (pr.risks || []).forEach(function (rk) { pBox.appendChild(makeEl('div', 'risk-note', '風險提示：' + rk)); });
      var cRow = makeEl('div', 'game-controls');
      var okB = makeEl('button', 'btn btn-primary', '確認下令');
      okB.type = 'button'; okB.disabled = !pr.ok;
      okB.addEventListener('click', function () { runCmd(_pendingCmd, root, onBack); });
      var caB = makeEl('button', 'btn btn-secondary', '取消');
      caB.type = 'button';
      caB.addEventListener('click', function () { _pendingCmd = null; renderCourtScreen(root, onBack); });
      cRow.appendChild(okB); cRow.appendChild(caB);
      pBox.appendChild(cRow);
      root.appendChild(pBox);
    }

    // 1. 繼承人名單
    var heirPanel = makeEl('div', 'panel');
    heirPanel.appendChild(makeEl('h3', 'section-heading', '王室繼承人名單'));
    var heirUl = makeEl('ul', 'profile-list');
    var relLabel = { eldest_son: '嫡長子', other_son: '公子', brother: '王弟' };
    court.heirs.forEach(function (h) {
      heirUl.appendChild(makeEl('li', '', (relLabel[h.relation] || '宗室') + '：' + h.name + '（' + h.age + '歲）'));
    });
    if (court.heirs.length === 0) {
      heirUl.appendChild(makeEl('li', '', '暫無直系儲君（國君辭世時將由宗室旁支繼立）。'));
    }
    heirPanel.appendChild(heirUl);
    root.appendChild(heirPanel);

    // 2. 在職大臣列表與朝廷命令
    var actives = court.ministers.filter(function (m) { return m.status === 'active'; });
    var minPanel = makeEl('div', 'panel');
    minPanel.appendChild(makeEl('h3', 'section-heading', '在職大臣（共 ' + actives.length + ' 位）'));

    actives.forEach(function (m) {
      var isHi = _highlightMinId && _highlightMinId === m.id;
      var card = makeEl('div', isHi ? 'intel-item card-changed-highlight' : 'intel-item');
      var fiefText = m.fiefNodes.length > 0
        ? m.fiefNodes.map(function (f) { return f.nodeName; }).join('、')
        : '無封地';
      var pctTxt = typeof m.assignedTroopPct === 'number' ? (' ' + m.assignedTroopPct + '%') : '';
      var head = m.title + ' ' + m.name + '（' + m.age + '歲｜' + m.clanName + '｜形象：' + m.publicImage +
        '｜兵權：' + m.troopShareGrade + pctTxt + '｜封地：' + fiefText + '）';
      if (m.isRegent) { head += '［攝政］'; }
      if (m.isCommanding) { head += '［領兵出征中］'; }
      if (m.isCoupLocked) { head += '［逼宮專權中］'; }
      if (isHi) { head += '［甫更新］'; }
      card.appendChild(makeEl('div', 'intel-summary', head));

      var recText = '奏報戰績：對 ' + m.reportStats.correct + ' ／ 錯 ' + m.reportStats.wrong + ' ／ 未驗 ' + m.reportStats.unverified;
      var tiesText = m.closeTies.slice(0, 3).map(function (t) { return t.ministerName + '(' + t.relationGrade + ')'; }).join('、');
      card.appendChild(makeEl('div', 'intel-meta', recText + (tiesText ? ' ｜ 朝中交誼：' + tiesText : '')));

      if (m.arrivedSigns.length > 0) {
        var sText = m.arrivedSigns.map(function (s) { return s.summary; }).join(' ');
        card.appendChild(makeEl('div', 'intel-meta', '已抵達異動徵兆：' + sText));
      }

      var btnRow = makeEl('div', 'game-controls');
      var mkBtn = function (label, cmdObj) {
        var b = makeEl('button', 'btn btn-secondary', label);
        b.type = 'button';
        b.addEventListener('click', function () { selectPreview(label + '（' + m.name + '）', cmdObj, root, onBack); });
        return b;
      };
      btnRow.appendChild(mkBtn('加兵權', { type: 'SET_TROOPS', ministerId: m.id, deltaShare: 10 }));
      btnRow.appendChild(mkBtn('收兵權', { type: 'SET_TROOPS', ministerId: m.id, deltaShare: -10 }));
      btnRow.appendChild(mkBtn('賞賜', { type: 'REWARD', ministerId: m.id, mode: 'gift' }));
      if (court.availableFiefNodes.length > 0) {
        btnRow.appendChild(mkBtn('加封邑', { type: 'REWARD', ministerId: m.id, mode: 'fief', nodeId: court.availableFiefNodes[0].nodeId }));
      }
      btnRow.appendChild(mkBtn('削權', { type: 'STRIP_POWER', ministerId: m.id }));
      btnRow.appendChild(mkBtn('處罰', { type: 'PUNISH', ministerId: m.id, includeClan: false }));
      btnRow.appendChild(mkBtn('連坐宗族', { type: 'PUNISH', ministerId: m.id, includeClan: true }));
      btnRow.appendChild(mkBtn('罷免', { type: 'DISMISS', ministerId: m.id }));
      if (actives.length >= 2) {
        var invPeer = actives.filter(function (x) { return x.id !== m.id; })[0];
        btnRow.appendChild(mkBtn('命' + invPeer.name + '調查', {
          type: 'INVESTIGATE', targetMinisterId: m.id, investigatorMinisterId: invPeer.id
        }));
      }
      card.appendChild(btnRow);
      minPanel.appendChild(card);
    });
    root.appendChild(minPanel);

    // 3. 進言與大臣奏報
    var grid = makeEl('div', 'game-info-grid');
    var advPanel = makeEl('div', 'panel');
    advPanel.appendChild(makeEl('h3', 'section-heading', '近日大臣進言'));
    var advices = Game.Session.getCourtAdvices({ limit: 8 });
    if (advices.length === 0) {
      advPanel.appendChild(makeEl('p', '', '尚無進言。'));
    } else {
      var advUl = makeEl('ul', 'intel-list');
      advices.forEach(function (a) {
        var li = makeEl('li', 'intel-item');
        li.appendChild(makeEl('div', 'intel-summary', a.summary));
        li.appendChild(makeEl('div', 'intel-meta', a.apparentBeneficiaryText + '｜戰績對' + a.ministerRecord.correct + '/錯' + a.ministerRecord.wrong));
        advUl.appendChild(li);
      });
      advPanel.appendChild(advUl);
    }
    grid.appendChild(advPanel);

    var repPanel = makeEl('div', 'panel');
    repPanel.appendChild(makeEl('h3', 'section-heading', '大臣奏報與驗證'));
    var reports = Game.Session.getCourtReports({ limit: 8 });
    if (reports.length === 0) {
      repPanel.appendChild(makeEl('p', '', '尚無大臣奏報。'));
    } else {
      var repUl = makeEl('ul', 'intel-list');
      reports.forEach(function (rp) {
        var li = makeEl('li', 'intel-item');
        li.appendChild(makeEl('div', 'intel-summary', rp.summary));
        li.appendChild(makeEl('div', 'intel-meta', '驗證狀態：' + rp.verifyStatus + (rp.verifyNote ? '（' + rp.verifyNote + '）' : '')));
        repUl.appendChild(li);
      });
      repPanel.appendChild(repUl);
    }
    grid.appendChild(repPanel);
    root.appendChild(grid);

    // 4. 招募與毛遂自薦、調查進度
    var candPanel = makeEl('div', 'panel');
    candPanel.appendChild(makeEl('h3', 'section-heading', '招募人才與毛遂自薦'));
    var cands = Game.Session.getCandidates();
    var allCands = cands.selfRecommended.concat(cands.talentPool);
    if (allCands.length === 0) {
      candPanel.appendChild(makeEl('p', '', '目前無待審人才。'));
    } else {
      allCands.forEach(function (c) {
        var row = makeEl('div', 'intel-item');
        var kindTxt = c.sourceKind === 'self_recommended' ? '【毛遂自薦】' : '【年度人才】';
        row.appendChild(makeEl('div', 'intel-summary', kindTxt + c.name + '（' + c.age + '歲）— ' + c.publicResume));
        var ctrl = makeEl('div', 'game-controls');
        var acc = makeEl('button', 'btn btn-primary', '錄用');
        acc.type = 'button';
        acc.addEventListener('click', function () { runCmd({ type: 'DECIDE_CANDIDATE', candidateId: c.candidateId, accept: true }, root, onBack); });
        var rej = makeEl('button', 'btn btn-secondary', '婉拒');
        rej.type = 'button';
        rej.addEventListener('click', function () { runCmd({ type: 'DECIDE_CANDIDATE', candidateId: c.candidateId, accept: false }, root, onBack); });
        ctrl.appendChild(acc);
        ctrl.appendChild(rej);
        row.appendChild(ctrl);
        candPanel.appendChild(row);
      });
    }
    root.appendChild(candPanel);

    var invPanel = makeEl('div', 'panel');
    invPanel.appendChild(makeEl('h3', 'section-heading', '大臣暗訪調查紀錄'));
    var invs = Game.Session.getInvestigations();
    if (invs.active.length === 0 && invs.completed.length === 0) {
      invPanel.appendChild(makeEl('p', '', '目前無調查案件。'));
    } else {
      var iUl = makeEl('ul', 'profile-list');
      invs.active.forEach(function (x) {
        iUl.appendChild(makeEl('li', '', '進行中：命' + x.investigatorName + '查核' + x.targetName + '（剩餘約 ' + x.monthsRemaining + ' 月）'));
      });
      invs.completed.slice(0, 6).forEach(function (x) {
        iUl.appendChild(makeEl('li', '', '已結案：' + x.conclusion));
      });
      invPanel.appendChild(iUl);
    }
    root.appendChild(invPanel);
  }

  function renderCourtTab(parent, onRerender) {
    var cardsView = Game.Session.getCourtCardsView();
    if (!cardsView) {
      parent.appendChild(makeEl('div', 'notice notice-error', '尚無朝廷資料。'));
      return;
    }
    var memView = Game.Session.getMemorialsView();
    if (Game.UI.PanelMemorials) {
      Game.UI.PanelMemorials.renderMemorialsPanel(parent, memView, function () { onRerender(); });
    }
    if (_cmdMsg && _cmdIsError) {
      parent.appendChild(makeEl('div', 'notice notice-error', _cmdMsg));
    }
    if (_lastReceipt) {
      var rBox = makeEl('div', 'receipt-box');
      rBox.appendChild(makeEl('strong', '', '【朝廷命令回執】' + _lastReceipt.summary));
      if (_lastReceipt.changes && _lastReceipt.changes.length > 0) {
        rBox.appendChild(makeEl('div', 'dash-sub', _lastReceipt.changes.map(function (c) { return c.label + '：' + c.before + '→' + c.after; }).join('｜')));
      }
      if (_lastReceipt.reaction) {
        rBox.appendChild(makeEl('div', 'receipt-quote', _lastReceipt.reaction.ministerName + '：「' + _lastReceipt.reaction.quote + '」'));
      }
      parent.appendChild(rBox);
    }
    if (_pendingCmd) {
      var pr = Game.Session.previewCommand('court', _pendingCmd);
      var pBox = makeEl('div', 'preview-box');
      pBox.style.marginBottom = '8px';
      pBox.appendChild(makeEl('strong', '', '【下令前預覽】' + _pendingLabel));
      pBox.appendChild(makeEl('div', 'dash-sub', pr.message));
      (pr.risks || []).forEach(function (rk) { pBox.appendChild(makeEl('div', 'risk-note', '風險：' + rk)); });
      var cRow = makeEl('div', 'exp-mem-opts');
      var okB = makeEl('button', 'btn btn-primary exp-btn-sm', '確認下令');
      okB.type = 'button'; okB.disabled = !pr.ok;
      okB.addEventListener('click', function () {
        var res = Game.Session.executeCourtCommand(_pendingCmd);
        _cmdMsg = res.message; _cmdIsError = !res.ok; _lastReceipt = res.ok ? res.receipt : null;
        _pendingCmd = null; _pendingLabel = '';
        onRerender();
      });
      var caB = makeEl('button', 'btn btn-secondary exp-btn-sm', '取消');
      caB.type = 'button';
      caB.addEventListener('click', function () { _pendingCmd = null; onRerender(); });
      cRow.appendChild(okB); cRow.appendChild(caB);
      pBox.appendChild(cRow);
      parent.appendChild(pBox);
    }

    if (Game.UI.PanelCourtCards) {
      Game.UI.PanelCourtCards.renderCourtCards(parent, cardsView, function (lbl, cmd) {
        _pendingCmd = cmd; _pendingLabel = lbl; _lastReceipt = null; onRerender();
      }, onRerender);
    }

    // 精簡摺疊區：人才招募、暗訪與舊進言（裁定 5）
    var det = makeEl('details');
    det.style.marginTop = '6px';
    var cands = Game.Session.getCandidates();
    var allC = cands.selfRecommended.concat(cands.talentPool);
    var invs = Game.Session.getInvestigations();
    det.appendChild(makeEl('summary', 'seed-meta', '人才招募(' + allC.length + ')・暗訪(' + invs.active.length + ')・近期進言'));
    allC.forEach(function (c) {
      var row = makeEl('div', 'exp-event-row');
      row.appendChild(makeEl('span', '', (c.sourceKind === 'self_recommended' ? '【自薦】' : '【人才】') + c.name + '（' + c.age + '歲）' + c.publicResume + ' '));
      var aB = makeEl('button', 'btn btn-primary exp-btn-sm', '錄用');
      aB.type = 'button';
      aB.addEventListener('click', function () { Game.Session.executeCourtCommand({ type: 'DECIDE_CANDIDATE', candidateId: c.candidateId, accept: true }); onRerender(); });
      var rB = makeEl('button', 'btn btn-secondary exp-btn-sm', '婉拒');
      rB.type = 'button';
      rB.addEventListener('click', function () { Game.Session.executeCourtCommand({ type: 'DECIDE_CANDIDATE', candidateId: c.candidateId, accept: false }); onRerender(); });
      row.appendChild(aB); row.appendChild(rB);
      det.appendChild(row);
    });
    invs.active.forEach(function (x) {
      det.appendChild(makeEl('div', 'seed-meta', '暗訪中：' + x.investigatorName + ' 查核 ' + x.targetName + '（餘 ' + x.monthsRemaining + ' 月）'));
    });
    invs.completed.slice(0, 3).forEach(function (x) {
      det.appendChild(makeEl('div', 'seed-meta', '已結案：' + x.conclusion));
    });
    Game.Session.getCourtAdvices({ limit: 4 }).forEach(function (a) {
      det.appendChild(makeEl('div', 'seed-meta', '進言：' + a.summary));
    });
    parent.appendChild(det);
  }

  Game.UI.renderCourtScreen = renderCourtScreen;
  Game.UI.renderCourtTab = renderCourtTab;
})(window.Game);
