/**
 * ui/panel_court_tab.js
 * D-038 新朝廷分頁 UI（取代 screen_court.js 於一屏版面之頁籤入口，使 screen_court.js 維持 356 行零改動）：
 * - 頂部「上朝」按鈕列（每月最多上朝一次，顯示前朝留中數與當月朝會狀態）
 * - 緊急奏章專區（複用 PanelMemorials）
 * - 朝堂重臣 Top 6 人物卡（PanelCourtCards）＋ 朝廷命令預覽與回執
 * - 摺疊區：人才招募、暗訪調查與近期進言
 */
(function (Game) {
  'use strict';

  var _cmdMsg = null;
  var _cmdIsError = false;
  var _pendingCmd = null;
  var _pendingLabel = '';
  var _lastReceipt = null;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderCourtTab(parent, onRerender) {
    var cardsView = Game.Session.getCourtCardsView();
    if (!cardsView) {
      parent.appendChild(el('div', 'notice notice-error', '尚無朝廷資料。'));
      return;
    }

    var memView = Game.Session.getMemorialsView();
    var aud = memView && memView.audience ? memView.audience : null;
    var debView = Game.Session.getCourtDebateView ? Game.Session.getCourtDebateView() : null;
    if (Game.UI.PanelCourtDebate && debView) {
      Game.UI.PanelCourtDebate.renderDebateBannerCard(parent, debView, onRerender);
    }

    if (cardsView.situation && Game.UI.CourtSituation) {
      Game.UI.CourtSituation.render(parent, cardsView.situation, onRerender, { cards: true });
    }
    var hiddenAcc = {};
    if (cardsView.situation && cardsView.situation.accusations) {
      cardsView.situation.accusations.forEach(function (a) { hiddenAcc[a.memorialId] = true; });
    }
    if (memView && memView.active && Object.keys(hiddenAcc).length) {
      memView = {
        active: memView.active.filter(function (m) { return !hiddenAcc[m.id]; }),
        history: memView.history,
        audience: memView.audience
      };
    }

    // 1. D-038 上朝入口列
    if (aud) {
      var bar = el('div', 'exp-audience-banner');
      var left = el('div', 'exp-audience-banner-info');
      left.appendChild(el('strong', '', '朝會升帳（第 ' + aud.year + ' 年 ' + aud.month + ' 月）'));
      var subTxt = aud.isOpen
        ? ('本月朝會進行中（已准 ' + aud.approvedCount + '/' + aud.maxApprove + ' 件）')
        : (aud.heldThisMonth
            ? '本月已退朝，下月方可再上朝。'
            : ('每月最多上朝一次，核心重臣出班奏事；不上朝無懲罰。' + (aud.deferredCount > 0 ? ('（前朝留中 ' + aud.deferredCount + ' 件）') : '')));
      left.appendChild(el('div', 'seed-meta', subTxt));
      bar.appendChild(left);

      var btnLabel = aud.isOpen ? '返回朝會' : (aud.heldThisMonth ? '本月已退朝' : '上朝');
      var btn = el('button', 'btn exp-btn-sm ' + (aud.canOpen || aud.isOpen ? 'btn-primary' : 'btn-secondary'), btnLabel);
      btn.type = 'button';
      btn.id = 'btn-open-audience';
      btn.disabled = !aud.canOpen && !aud.isOpen;
      btn.addEventListener('click', function () {
        if (aud.isOpen) {
          if (Game.UI.PanelAudience) { Game.UI.PanelAudience.setOverlayVisible(true); }
          onRerender();
          return;
        }
        var res = Game.Session.openAudience();
        if (!res.ok) {
          _cmdMsg = res.message;
          _cmdIsError = true;
        } else {
          _cmdMsg = null;
          _cmdIsError = false;
          if (Game.UI.PanelAudience) {
            Game.UI.PanelAudience.clearReceipt();
            Game.UI.PanelAudience.setOverlayVisible(true);
          }
        }
        onRerender();
      });
      bar.appendChild(btn);
      parent.appendChild(bar);
    }

    // 2. 緊急奏章（僅危機類）
    if (Game.UI.PanelMemorials) {
      var activeUrgent = (memView && memView.active) ? memView.active : [];
      if (activeUrgent.length > 0) {
        parent.appendChild(el('div', 'exp-urgent-heading', '緊急奏章（危機要務，' + activeUrgent.length + ' 份）'));
      }
      Game.UI.PanelMemorials.renderMemorialsPanel(parent, memView, function () { onRerender(); });
    }

    if (_cmdMsg && _cmdIsError) {
      parent.appendChild(el('div', 'notice notice-error', _cmdMsg));
    }
    if (_lastReceipt) {
      var rBox = el('div', 'receipt-box');
      rBox.appendChild(el('strong', '', '【朝廷命令回執】' + _lastReceipt.summary));
      if (_lastReceipt.perceivedFeedback) {
        var pf = _lastReceipt.perceivedFeedback;
        rBox.appendChild(el('div', 'dash-sub',
          '感知回饋：' + pf.loyaltyChangeText + '｜' + pf.grievanceChangeText +
          (pf.rebelBeforeText && pf.rebelAfterText ? ('｜叛心估計：' + pf.rebelBeforeText + ' → ' + pf.rebelAfterText) : '')));
      } else if (_lastReceipt.changes && _lastReceipt.changes.length > 0) {
        rBox.appendChild(el('div', 'dash-sub', _lastReceipt.changes.map(function (c) { return c.label + '：' + c.before + '→' + c.after; }).join('｜')));
      }
      if (_lastReceipt.reaction) {
        rBox.appendChild(el('div', 'receipt-quote', _lastReceipt.reaction.ministerName + '：「' + _lastReceipt.reaction.quote + '」'));
      }
      parent.appendChild(rBox);
    }
    if (_pendingCmd) {
      var pr = Game.Session.previewCommand('court', _pendingCmd);
      var pBox = el('div', 'preview-box');
      pBox.style.marginBottom = '8px';
      pBox.appendChild(el('strong', '', '【下令前預覽】' + _pendingLabel));
      pBox.appendChild(el('div', 'dash-sub', pr.message));
      if (pr.changes && pr.changes.length > 0) {
        var chUl = el('ul', 'profile-list');
        pr.changes.forEach(function (ch) {
          var cls = ch.direction === 'up' ? 'delta-up' : (ch.direction === 'down' ? 'delta-down' : '');
          chUl.appendChild(el('li', cls, ch.label + '：' + ch.before + ' → ' + ch.after));
        });
        pBox.appendChild(chUl);
      }
      (pr.risks || []).forEach(function (rk) { pBox.appendChild(el('div', 'risk-note', '風險：' + rk)); });
      var cRow = el('div', 'exp-mem-opts');
      var okB = el('button', 'btn btn-primary exp-btn-sm', '確認下令');
      okB.type = 'button';
      okB.disabled = !pr.ok;
      okB.addEventListener('click', function () {
        var res = Game.Session.executeCourtCommand(_pendingCmd);
        _cmdMsg = res.message;
        _cmdIsError = !res.ok;
        _lastReceipt = res.ok ? res.receipt : null;
        _pendingCmd = null;
        _pendingLabel = '';
        onRerender();
      });
      var caB = el('button', 'btn btn-secondary exp-btn-sm', '取消');
      caB.type = 'button';
      caB.addEventListener('click', function () { _pendingCmd = null; onRerender(); });
      cRow.appendChild(okB);
      cRow.appendChild(caB);
      pBox.appendChild(cRow);
      parent.appendChild(pBox);
    }

    // 3. Top 6 人物卡
    if (Game.UI.PanelCourtCards) {
      Game.UI.PanelCourtCards.renderCourtCards(parent, cardsView, function (lbl, cmd) {
        _pendingCmd = cmd;
        _pendingLabel = lbl;
        _lastReceipt = null;
        onRerender();
      }, onRerender);
    }

    // 4. 精簡摺疊區：人才招募、暗訪與近期進言
    var det = el('details');
    det.style.marginTop = '6px';
    var cands = Game.Session.getCandidates();
    var allC = cands.selfRecommended.concat(cands.talentPool);
    var invs = Game.Session.getInvestigations();
    det.appendChild(el('summary', 'seed-meta', '人才招募(' + allC.length + ')・暗訪(' + invs.active.length + ')・近期進言'));
    allC.forEach(function (c) {
      var row = el('div', 'exp-event-row');
      row.appendChild(el('span', '', (c.sourceKind === 'self_recommended' ? '【自薦】' : '【人才】') + c.name + '（' + c.age + '歲）' + c.publicResume + ' '));
      var aB = el('button', 'btn btn-primary exp-btn-sm', '錄用');
      aB.type = 'button';
      aB.addEventListener('click', function () { Game.Session.executeCourtCommand({ type: 'DECIDE_CANDIDATE', candidateId: c.candidateId, accept: true }); onRerender(); });
      var rB = el('button', 'btn btn-secondary exp-btn-sm', '婉拒');
      rB.type = 'button';
      rB.addEventListener('click', function () { Game.Session.executeCourtCommand({ type: 'DECIDE_CANDIDATE', candidateId: c.candidateId, accept: false }); onRerender(); });
      row.appendChild(aB);
      row.appendChild(rB);
      det.appendChild(row);
    });
    invs.active.forEach(function (x) {
      det.appendChild(el('div', 'seed-meta', '暗訪中：' + x.investigatorName + ' 查核 ' + x.targetName + '（餘 ' + x.monthsRemaining + ' 月）'));
    });
    invs.completed.slice(0, 3).forEach(function (x) {
      det.appendChild(el('div', 'seed-meta', '已結案：' + x.conclusion));
    });
    Game.Session.getCourtAdvices({ limit: 4 }).forEach(function (a) {
      det.appendChild(el('div', 'seed-meta', a.dialogueLine || ('進言：' + a.summary)));
    });
    parent.appendChild(det);
  }

  Game.UI.PanelCourtTab = { renderCourtTab: renderCourtTab };
})(window.Game);
