/**
 * ui/panel_court_debate.js
 * 4B-5 C2 廷議醒目卡片與對話覆蓋層（派系標籤＋姓名＋官職＋感知評等、互駁、採納與乾綱獨斷）。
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

  function renderDebateBannerCard(col, debateView, onRerender) {
    if (!debateView) { return; }
    var act = debateView.active;
    if (act) {
      var card = el('div', 'exp-debate-card');
      card.id = 'court-debate-card';
      var head = el('div', 'exp-debate-head');
      head.appendChild(el('strong', '', '【朝堂廷議】' + act.title));
      head.appendChild(el('span', 'exp-conf-pill is-high', '群臣待決（' + act.speakers.length + ' 臣奏議）'));
      card.appendChild(head);
      card.appendChild(el('div', 'dash-sub', act.summary));
      var btn = el('button', 'btn btn-primary exp-btn-sm', '入朝聽議拍板');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        _visible = true;
        onRerender();
      });
      card.appendChild(btn);
      col.appendChild(card);
    }
    if (debateView.retroLogs && debateView.retroLogs.length > 0) {
      var rBox = el('div', 'exp-pact-box');
      rBox.appendChild(el('strong', '', '前朝廷議事後驗證（本年廷議 ' + debateView.yearDebateCount + '/' + debateView.yearDebateMax + ' 次）'));
      debateView.retroLogs.slice(0, 2).forEach(function (rl) {
        rBox.appendChild(el('div', 'dash-sub', '・' + rl.text));
      });
      col.appendChild(rBox);
    }
  }

  function renderDebateOverlay(shell, debateView, onRerender) {
    if (!debateView || !debateView.active || !_visible) { return; }
    var act = debateView.active;
    var overlay = el('div', 'exp-aud-overlay exp-neg-overlay');
    overlay.id = 'court-debate-overlay';

    var header = el('div', 'exp-aud-header exp-neg-header');
    var tw = el('div', 'exp-aud-title-wrap');
    tw.appendChild(el('strong', 'exp-aud-title', '朝堂廷議｜' + act.title));
    tw.appendChild(el('span', 'exp-aud-cap', '第 ' + act.year + ' 年 ' + act.month + ' 月（本年 ' + debateView.yearDebateCount + '/' + debateView.yearDebateMax + '）'));
    header.appendChild(tw);

    var hideBtn = el('button', 'btn btn-secondary exp-btn-sm', '暫離察看國情');
    hideBtn.type = 'button';
    hideBtn.addEventListener('click', function () { _visible = false; onRerender(); });
    header.appendChild(hideBtn);
    overlay.appendChild(header);

    var body = el('div', 'exp-aud-body exp-neg-body');
    body.appendChild(el('div', 'exp-neg-box', act.summary));
    if (_lastErr) { body.appendChild(el('div', 'notice notice-error', _lastErr)); }
    if (_lastMsg) { body.appendChild(el('div', 'receipt-box', _lastMsg)); }

    // 大臣對話發言氣泡（絕不標示對錯或真相能力值，僅顯感知評等）
    var bWrap = el('div', 'exp-debate-bubbles');
    (act.speakers || []).forEach(function (sp) {
      var bub = el('div', 'exp-debate-bubble');
      var top = el('div', 'exp-debate-speaker');
      var left = el('div');
      left.appendChild(el('span', 'exp-stance-tag is-' + sp.stance, sp.stanceLabel));
      left.appendChild(el('strong', '', sp.title + ' ' + sp.name));
      left.appendChild(el('span', 'seed-meta', '（' + sp.publicImage + '・評等 ' + sp.abilityRating + '・驗' + sp.debateStats.provenRight + '/誤' + sp.debateStats.provenWrong + '）'));
      top.appendChild(left);
      top.appendChild(el('span', 'exp-conf-pill', '主議：' + sp.optionLabel));
      bub.appendChild(top);
      bub.appendChild(el('div', 'exp-debate-quote', '「' + sp.line + '」'));

      var adoptBtn = el('button', 'btn btn-primary exp-btn-sm', '採納 ' + sp.name + ' 之議（' + sp.optionLabel + '）');
      adoptBtn.type = 'button';
      adoptBtn.addEventListener('click', function () {
        var r = Game.Session.decideCourtDebate({ mode: 'ADOPT', ministerId: sp.ministerId });
        if (r.ok) { _lastMsg = r.message; _lastErr = null; }
        else { _lastErr = r.message; }
        onRerender();
      });
      bub.appendChild(adoptBtn);
      bWrap.appendChild(bub);
    });
    body.appendChild(bWrap);

    if (act.rebuttals && act.rebuttals.length > 0) {
      var reb = el('div', 'exp-debate-rebuttals');
      reb.appendChild(el('strong', '', '朝堂爭辯互駁：'));
      act.rebuttals.forEach(function (rb) {
        reb.appendChild(el('div', '', rb.line));
      });
      body.appendChild(reb);
    }

    var autoBox = el('div', 'exp-autocrat-bar');
    autoBox.appendChild(el('div', 'profile-label', '乾綱獨斷（不採納單臣，由君上親裁）'));
    var aRow = el('div', 'exp-mem-opts');
    (act.options || []).forEach(function (opt) {
      var ab = el('button', 'btn btn-secondary exp-btn-sm', '獨斷：' + opt.label);
      ab.type = 'button';
      ab.addEventListener('click', function () {
        var r = Game.Session.decideCourtDebate({ mode: 'AUTOCRAT', optionId: opt.id });
        if (r.ok) { _lastMsg = r.message; _lastErr = null; }
        else { _lastErr = r.message; }
        onRerender();
      });
      aRow.appendChild(ab);
    });
    autoBox.appendChild(aRow);
    body.appendChild(autoBox);

    overlay.appendChild(body);
    shell.appendChild(overlay);
  }

  Game.UI.PanelCourtDebate = {
    renderDebateBannerCard: renderDebateBannerCard,
    renderDebateOverlay: renderDebateOverlay,
    openOverlay: function () { _visible = true; },
    isVisible: function () { return _visible; }
  };
})(window.Game);
