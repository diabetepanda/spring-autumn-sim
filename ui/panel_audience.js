/**
 * ui/panel_audience.js
 * D-038 上朝場景覆蓋層（1280×800 一屏固定、僅內部捲動、零動畫、零真相鍵）：
 * - 頂部狀態列：第 Y 年 M 月朝會、已准 X/3 件、退朝按鈕
 * - 議案卡片（3–6 件）：姓氏印章頭像、≤60 字發言、群臣表態列（附議／反對／不語＋≤24 字理由）、
 *   即時帳面預覽（僅顯示即時帳面效果，不洩延遲真相）、准奏／駁回／留中三按鈕
 * - 底部即時裁決回執條
 */
(function (Game) {
  'use strict';

  var _visible = false;
  var _lastReceipt = null;
  var _lastError = null;
  var _expandedStanceIds = {};

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function formatPreviewLine(pr) {
    if (!pr) { return ''; }
    if (!pr.ok) { return '無法准奏：' + pr.message; }
    var parts = [];
    if (pr.changes && pr.changes.length > 0) {
      pr.changes.forEach(function (ch) {
        parts.push(ch.label + ' ' + ch.before + '→' + ch.after);
      });
    } else {
      parts.push('即時帳面資源無直接變動');
    }
    return parts.join('｜');
  }

  function renderAudienceOverlay(shell, aud, onRerender) {
    if (!aud || !aud.isOpen || !_visible) { return; }

    var overlay = el('div', 'exp-aud-overlay');
    overlay.id = 'audience-overlay';

    // 1. 頂部朝會列
    var header = el('div', 'exp-aud-header');
    var titleWrap = el('div', 'exp-aud-title-wrap');
    titleWrap.appendChild(el('strong', 'exp-aud-title', '大朝議事｜第 ' + aud.year + ' 年 ' + aud.month + ' 月'));
    var capCls = aud.approvedCount >= aud.maxApprove ? 'exp-aud-cap full' : 'exp-aud-cap';
    titleWrap.appendChild(el('span', capCls, '已准奏 ' + aud.approvedCount + ' / ' + aud.maxApprove + ' 件'));
    titleWrap.appendChild(el('span', 'seed-meta', '退朝時未裁決之議案一律視同留中（已留中一次者自動作罷）。'));
    header.appendChild(titleWrap);

    var closeWrap = el('div', 'exp-top-actions');
    var hideBtn = el('button', 'btn btn-secondary exp-btn-sm', '暫離察看國情');
    hideBtn.type = 'button';
    hideBtn.addEventListener('click', function () { _visible = false; onRerender(); });
    closeWrap.appendChild(hideBtn);

    var closeBtn = el('button', 'btn btn-primary exp-btn-sm', '退朝');
    closeBtn.type = 'button';
    closeBtn.id = 'btn-close-audience';
    closeBtn.addEventListener('click', function () {
      var res = Game.Session.closeAudience();
      if (!res.ok) { _lastError = res.message; }
      else { _lastError = null; _visible = false; }
      onRerender();
    });
    closeWrap.appendChild(closeBtn);
    header.appendChild(closeWrap);
    overlay.appendChild(header);

    // 2. 議案卡片捲動區
    var body = el('div', 'exp-aud-body');
    var grid = el('div', 'exp-aud-grid');
    var limitReached = aud.approvedCount >= aud.maxApprove;

    (aud.items || []).forEach(function (it) {
      var card = el('div', 'exp-aud-card' + (it.decision ? ' decided' : ''));

      // 卡片標頭：印章頭像＋出班大臣＋分類＋前朝留中標記
      var head = el('div', 'exp-aud-card-head');
      var seal = el('div', 'exp-seal', it.proposerSurname);
      seal.style.backgroundColor = it.proposerFactionColor;
      head.appendChild(seal);

      var meta = el('div', 'exp-aud-card-meta');
      var titleRow = el('div', 'exp-aud-card-title');
      titleRow.appendChild(el('span', 'exp-event-badge', it.categoryLabel));
      if (it.deferCount >= 1) {
        titleRow.appendChild(el('span', 'exp-event-badge is-top', '前朝留中'));
      }
      titleRow.appendChild(el('span', '', it.title));
      meta.appendChild(titleRow);
      meta.appendChild(el('div', 'seed-meta', '出班奏事：' + it.proposerTitle + ' ' + it.proposerName));
      head.appendChild(meta);

      if (it.decision) {
        var dMap = { approved: '已准奏', rejected: '已駁回', deferred: '已留中', lapsed: '已作罷' };
        head.appendChild(el('span', 'exp-aud-status st-' + it.decision, dMap[it.decision] || it.decision));
      }
      card.appendChild(head);

      // 發言（≤60 字）
      card.appendChild(el('div', 'exp-aud-speech', '「' + it.speech + '」'));

      // 修正 B：表態預設僅顯示一行派系著色名單，點擊後展開各臣理由
      var stanceBox = el('div', 'exp-aud-stances');
      var isExp = Boolean(_expandedStanceIds[it.id]);
      var sumLine = el('div', 'exp-aud-stance-summary');
      sumLine.title = '點擊展開／收起各臣表態理由';
      var groups = [
        { key: 'support', label: '附議：' },
        { key: 'oppose', label: '反對：' },
        { key: 'abstain', label: '不語：' }
      ];
      var gRendered = 0;
      groups.forEach(function (gr) {
        var list = (it.stances || []).filter(function (s) { return s.stance === gr.key; });
        if (list.length === 0) { return; }
        if (gRendered > 0) { sumLine.appendChild(el('span', 'exp-stance-sep', '｜')); }
        sumLine.appendChild(el('span', 'exp-stance-grp-lbl', gr.label));
        list.forEach(function (st, idx) {
          if (idx > 0) { sumLine.appendChild(el('span', '', '、')); }
          var nm = el('span', 'exp-stance-name', st.ministerName);
          nm.style.color = st.factionColor || '#3a2d21';
          sumLine.appendChild(nm);
        });
        gRendered += 1;
      });
      sumLine.appendChild(el('span', 'exp-stance-toggle', isExp ? ' ▴' : ' ▾'));
      sumLine.addEventListener('click', function () {
        _expandedStanceIds[it.id] = !isExp;
        onRerender();
      });
      stanceBox.appendChild(sumLine);

      if (isExp) {
        (it.stances || []).forEach(function (st) {
          var row = el('div', 'exp-aud-stance-row');
          row.appendChild(el('span', 'exp-stance-tag st-' + st.stance, st.stanceLabel));
          var who = el('span', 'exp-stance-who', st.ministerTitle + ' ' + st.ministerName + '：');
          who.style.color = st.factionColor || '#3a2d21';
          row.appendChild(who);
          row.appendChild(el('span', 'exp-stance-reason', st.reason));
          stanceBox.appendChild(row);
        });
      }
      card.appendChild(stanceBox);

      // 即時帳面預覽（僅顯示即時帳面效果，普通／奸臣版一致）
      var prevBox = el('div', 'exp-aud-preview');
      prevBox.appendChild(el('div', '', '准奏帳面預覽：' + formatPreviewLine(it.approvePreview)));
      if (it.approvePreview && it.approvePreview.delayedPublicHint) {
        prevBox.appendChild(el('div', 'seed-meta', '公開說明：' + it.approvePreview.delayedPublicHint));
      }
      card.appendChild(prevBox);

      // 三按鈕：准奏／駁回／留中（已留中一次者顯示「作罷」）
      var btnRow = el('div', 'exp-aud-actions');
      var decide = function (dec) {
        var res = Game.Session.decideAudienceItem(it.id, dec);
        if (!res.ok) { _lastError = res.message; _lastReceipt = null; }
        else { _lastError = null; _lastReceipt = res.receipt; }
        onRerender();
      };

      var bApp = el('button', 'btn btn-primary exp-btn-sm', '准奏');
      bApp.type = 'button';
      var appOk = !it.decision && !limitReached && it.approvePreview && it.approvePreview.ok;
      bApp.disabled = !appOk;
      if (limitReached && !it.decision) { bApp.title = '本次朝會准奏已達上限（3/3）'; }
      else if (it.approvePreview && !it.approvePreview.ok) { bApp.title = it.approvePreview.message; }
      bApp.addEventListener('click', function () { decide('approve'); });

      var bRej = el('button', 'btn btn-secondary exp-btn-sm', '駁回');
      bRej.type = 'button';
      bRej.disabled = Boolean(it.decision);
      bRej.addEventListener('click', function () { decide('reject'); });

      var bDef = el('button', 'btn btn-secondary exp-btn-sm', it.deferCount >= 1 ? '作罷' : '留中');
      bDef.type = 'button';
      bDef.disabled = Boolean(it.decision);
      bDef.title = it.deferCount >= 1 ? '前朝已留中一次，本次未准即作罷（提議者微怨）' : '留中延至下次朝會一次（本次無懲罰）';
      bDef.addEventListener('click', function () { decide('defer'); });

      btnRow.appendChild(bApp);
      btnRow.appendChild(bRej);
      btnRow.appendChild(bDef);
      card.appendChild(btnRow);

      grid.appendChild(card);
    });
    body.appendChild(grid);
    overlay.appendChild(body);

    // 3. 底部回執／錯誤列
    var foot = el('div', 'exp-aud-footer');
    if (_lastError) {
      foot.appendChild(el('span', 'fail', '【提示】' + _lastError));
    } else if (_lastReceipt) {
      var chTxt = (_lastReceipt.changes && _lastReceipt.changes.length)
        ? ('｜帳面：' + _lastReceipt.changes.map(function (c) { return c.label + ' ' + c.before + '→' + c.after; }).join('、'))
        : '';
      var satTxt = (_lastReceipt.satisfiedNames && _lastReceipt.satisfiedNames.length) ? ('｜滿意：' + _lastReceipt.satisfiedNames.join('、')) : '';
      var disTxt = (_lastReceipt.dissatisfiedNames && _lastReceipt.dissatisfiedNames.length) ? ('｜不滿：' + _lastReceipt.dissatisfiedNames.join('、')) : '';
      foot.appendChild(el('span', '', '【裁決回執】' + _lastReceipt.summary + chTxt + satTxt + disTxt));
    } else {
      foot.appendChild(el('span', 'seed-meta', '請逐件裁決：每次朝會最多准奏 ' + aud.maxApprove + ' 件，其餘可駁回或留中。'));
    }
    overlay.appendChild(foot);

    shell.appendChild(overlay);
  }

  Game.UI.PanelAudience = {
    renderAudienceOverlay: renderAudienceOverlay,
    setOverlayVisible: function (v) { _visible = Boolean(v); },
    isOverlayVisible: function () { return _visible; },
    clearReceipt: function () { _lastReceipt = null; _lastError = null; }
  };
})(window.Game);
