/**
 * ui/panel_negotiation.js
 * 4B-4 C1 談判一屏覆蓋層 UI：
 * - 顯示對方使者春秋台詞與交涉紀錄、目前條款
 * - 對方耐心「估計」區間條（明確標示為估計值）
 * - 我方底牌提示與一行純感知風險提示
 * - 五個選項按鈕（讓步／強硬／拖延／威脅／利誘）與結案確認
 */
(function (Game) {
  'use strict';

  var _visible = true;
  var _lastMsg = null;
  var _lastErr = null;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderNegotiationOverlay(shell, negView, onRerender) {
    if (!negView || !negView.hasActive || !_visible) { return; }

    var overlay = el('div', 'exp-aud-overlay exp-neg-overlay');
    overlay.id = 'negotiation-overlay';

    // 1. 頂部標題列
    var header = el('div', 'exp-aud-header exp-neg-header');
    var titleWrap = el('div', 'exp-aud-title-wrap');
    titleWrap.appendChild(el('strong', 'exp-aud-title', negView.kindLabel + '｜對手：' + negView.aiName + '國'));
    titleWrap.appendChild(el('span', 'exp-aud-cap', '第 ' + negView.round + ' 回合（' + negView.maxRoundsHint + '）'));
    header.appendChild(titleWrap);

    var closeWrap = el('div', 'exp-top-actions');
    if (negView.status === 'active') {
      var hideBtn = el('button', 'btn btn-secondary exp-btn-sm', '暫離察看國情');
      hideBtn.type = 'button';
      hideBtn.addEventListener('click', function () { _visible = false; onRerender(); });
      closeWrap.appendChild(hideBtn);
    } else {
      var doneBtn = el('button', 'btn btn-primary exp-btn-sm', '結束談判');
      doneBtn.type = 'button';
      doneBtn.id = 'btn-close-negotiation';
      doneBtn.addEventListener('click', function () {
        Game.Session.closeNegotiation();
        _lastMsg = null; _lastErr = null; _visible = true;
        onRerender();
      });
      closeWrap.appendChild(doneBtn);
    }
    header.appendChild(closeWrap);
    overlay.appendChild(header);

    // 2. 主內容
    var body = el('div', 'exp-aud-body exp-neg-body');

    var termsBox = el('div', 'exp-neg-box');
    termsBox.appendChild(el('div', 'profile-label', '目前商議條款'));
    termsBox.appendChild(el('div', 'exp-neg-terms', negView.termSummary));
    body.appendChild(termsBox);

    // 對方耐心估計條（明確標明為估計）
    var patBox = el('div', 'exp-neg-box');
    var pe = negView.patienceEst;
    patBox.appendChild(el('div', 'profile-label', '對方使臣耐心（估計區間・非確數）：' + pe.text + '（' + pe.moodLabel + '）'));
    var barBg = el('div', 'exp-neg-bar-bg');
    var barBand = el('div', 'exp-neg-bar-band');
    barBand.style.left = pe.lowPct + '%';
    barBand.style.width = Math.max(4, pe.highPct - pe.lowPct) + '%';
    barBg.appendChild(barBand);
    patBox.appendChild(barBg);
    patBox.appendChild(el('div', 'dash-sub', negView.bottomLineHint));
    body.appendChild(patBox);

    // 對方使者最新台詞 + 歷史對話
    var quoteBox = el('div', 'exp-neg-quote-box');
    quoteBox.appendChild(el('div', 'profile-label', negView.aiName + '國使臣發言'));
    quoteBox.appendChild(el('div', 'exp-neg-quote', '「' + negView.lastAiLine + '」'));
    if (negView.history && negView.history.length > 1) {
      var histUl = el('ul', 'exp-neg-hist');
      negView.history.slice(-6).forEach(function (h) {
        histUl.appendChild(el('li', '', '[' + h.speaker + '] ' + h.text));
      });
      quoteBox.appendChild(histUl);
    }
    body.appendChild(quoteBox);

    // 我方底牌提示
    var cards = negView.playerCardHints || {};
    var cardBox = el('div', 'exp-neg-cards');
    cardBox.appendChild(el('div', 'profile-label', '我方使臣與底牌提示'));
    cardBox.appendChild(el('div', 'dash-sub',
      '奉使大臣：' + negView.envoyTitle + ' ' + negView.envoyName + '（能力評等：' + negView.envoyRating + '）' +
      ' ｜ 我國帳面兵力：' + cards.ledgerTroops + ' ｜ 府庫：' + cards.ledgerTreasury +
      ' ｜ 存糧：' + cards.ledgerFood + ' ｜ 盟友：' + cards.allyCount + ' 國'));
    body.appendChild(cardBox);

    // 一行風險提示（純感知）
    var riskBar = el('div', 'exp-neg-risk', '風險提示：' + negView.riskHint);
    body.appendChild(riskBar);

    if (_lastErr) { body.appendChild(el('div', 'notice notice-error', _lastErr)); }
    if (_lastMsg) { body.appendChild(el('div', 'receipt-box', _lastMsg)); }

    // 五大行動按鈕
    if (negView.status === 'active') {
      var actWrap = el('div', 'exp-neg-actions');
      (negView.actions || []).forEach(function (act) {
        var btn = el('button', 'btn ' + (act.ok ? 'btn-secondary' : 'btn-disabled-row'), act.label);
        btn.type = 'button';
        btn.disabled = !act.ok;
        btn.title = act.hint;
        btn.setAttribute('data-neg-action', act.action);
        btn.addEventListener('click', function () {
          var res = Game.Session.submitNegotiationAction(act.action);
          if (!res.ok) { _lastErr = res.message; _lastMsg = null; }
          else { _lastErr = null; _lastMsg = res.message; }
          onRerender();
        });
        var item = el('div', 'exp-neg-act-item');
        item.appendChild(btn);
        item.appendChild(el('div', 'dash-sub', act.hint));
        actWrap.appendChild(item);
      });
      body.appendChild(actWrap);
    }

    overlay.appendChild(body);
    shell.appendChild(overlay);
  }

  Game.UI.PanelNegotiation = {
    renderNegotiationOverlay: renderNegotiationOverlay,
    openOverlay: function () { _visible = true; },
    isVisible: function () { return _visible; }
  };
})(window.Game);
