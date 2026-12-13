/**
 * ui/panel_summit.js
 * 4B-5 C1 諸侯會盟醒目卡片、一屏覆蓋層（與會國盤算推測、暗盤四行動、三議程表決與盟主號召出兵）。
 */
(function (Game) {
  'use strict';

  var _visible = false;
  var _lastMsg = null;
  var _lastErr = null;
  var _selTarget = null;
  var _selCand = null;
  var _selClause = 'NON_AGGRESSION';
  var _selWarTarget = null;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderSummitBannerCard(col, summitView, onRerender) {
    if (!summitView) { return; }
    var act = summitView.active;
    if (act) {
      var card = el('div', 'exp-summit-card');
      card.id = 'summit-invite-card';
      var head = el('div', 'exp-summit-head');
      head.appendChild(el('strong', '', '【諸侯會盟】' + act.convenerName + '國召會「' + act.place + '之會」'));
      head.appendChild(el('span', 'exp-conf-pill is-mid', act.phase === 'INVITE' ? ('餘' + act.remainingInviteMonths + '月回覆') : (act.phase === 'PREP' ? '會前暗盤' : '開議中')));
      card.appendChild(head);
      card.appendChild(el('div', 'exp-neg-quote', '盟書傳檄：「' + act.inviteQuote + '」'));

      var acts = el('div', 'exp-mem-opts');
      if (act.phase === 'INVITE') {
        var bGo = el('button', 'btn btn-primary exp-btn-sm', '應邀赴會');
        bGo.type = 'button';
        bGo.addEventListener('click', function () {
          var r = Game.Session.respondSummitInvite(true);
          if (r.ok) { _visible = true; _lastMsg = r.message; _lastErr = null; }
          else { _lastErr = r.message; }
          onRerender();
        });
        var bNo = el('button', 'btn btn-secondary exp-btn-sm', '謝絕不赴');
        bNo.type = 'button';
        bNo.addEventListener('click', function () {
          var r = Game.Session.respondSummitInvite(false);
          _lastMsg = r.ok ? r.message : null;
          _lastErr = r.ok ? null : r.message;
          onRerender();
        });
        acts.appendChild(bGo);
        acts.appendChild(bNo);
      } else {
        var bOpen = el('button', 'btn btn-primary exp-btn-sm', act.phase === 'PREP' ? '進入會前暗盤（餘 ' + act.apLeft + ' 點）' : '進入會盟壇場');
        bOpen.type = 'button';
        bOpen.addEventListener('click', function () { _visible = true; onRerender(); });
        acts.appendChild(bOpen);
      }
      card.appendChild(acts);
      col.appendChild(card);
    }

    (summitView.pacts || []).forEach(function (p) {
      var box = el('div', 'exp-pact-box');
      box.appendChild(el('strong', '', '現行盟約：' + p.clauseLabel + '（盟主：' + p.hegemonName + '國｜餘 ' + p.remainingMonths + ' 月）'));
      box.appendChild(el('div', 'dash-sub', '締約諸侯：' + p.memberNames.join('、')));
      if (p.isPlayerHegemon && p.callTargets && p.callTargets.length > 0) {
        var row = el('div', 'exp-mem-opts');
        var sel = el('select', 'exp-select-sm');
        p.callTargets.forEach(function (t) {
          var op = el('option', '', t.name + '國');
          op.value = t.countryId;
          sel.appendChild(op);
        });
        var cBtn = el('button', 'btn btn-primary exp-btn-sm', p.callCooldownMonths > 0 ? ('號召冷卻(' + p.callCooldownMonths + '月)') : '盟主號召出兵');
        cBtn.type = 'button';
        cBtn.disabled = p.callCooldownMonths > 0;
        cBtn.addEventListener('click', function () {
          var r = Game.Session.hegemonCallArms(sel.value);
          _lastMsg = r.ok ? r.message : null;
          _lastErr = r.ok ? null : r.message;
          onRerender();
        });
        row.appendChild(sel);
        row.appendChild(cBtn);
        box.appendChild(row);
      }
      if (p.isPlayerMember) {
        var bBrk = el('button', 'btn btn-secondary exp-btn-sm', '撕毀盟約');
        bBrk.type = 'button';
        bBrk.addEventListener('click', function () {
          Game.Session.breakSummitPact(p.id);
          onRerender();
        });
        box.appendChild(bBrk);
      }
      col.appendChild(box);
    });
  }

  function renderSummitOverlay(shell, summitView, onRerender) {
    if (!summitView || !summitView.active || !_visible) { return; }
    var act = summitView.active;
    var overlay = el('div', 'exp-aud-overlay exp-neg-overlay');
    overlay.id = 'summit-overlay';

    var header = el('div', 'exp-aud-header exp-neg-header');
    var tw = el('div', 'exp-aud-title-wrap');
    tw.appendChild(el('strong', 'exp-aud-title', '諸侯會盟｜' + act.place + '之會（召集：' + act.convenerName + '國）'));
    tw.appendChild(el('span', 'exp-aud-cap', act.phase === 'PREP' ? ('會前暗盤・行動點 ' + act.apLeft + '/' + act.apMax) : (act.phase === 'SESSION' ? ('議程第 ' + act.stage + ' / 3 幕') : '會盟結算')));
    header.appendChild(tw);
    var closeBtn = el('button', 'btn btn-secondary exp-btn-sm', act.phase === 'SUMMARY' ? '離開盟壇' : '暫離察看國情');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', function () {
      if (act.phase === 'SUMMARY') { Game.Session.closeSummit(); }
      _visible = false;
      onRerender();
    });
    header.appendChild(closeBtn);
    overlay.appendChild(header);

    var body = el('div', 'exp-aud-body exp-neg-body');
    if (_lastErr) { body.appendChild(el('div', 'notice notice-error', _lastErr)); }
    if (_lastMsg) { body.appendChild(el('div', 'receipt-box', _lastMsg)); }

    // 與會諸侯盤算推測列表
    body.appendChild(el('div', 'profile-label', '與會諸侯與情報推測盤算（情報愈佳愈準，仍可能臆測有誤）'));
    var gWrap = el('div', 'exp-summit-attendees');
    (act.attendees || []).forEach(function (g) {
      var box = el('div', 'exp-summit-guest');
      var top = el('div');
      top.appendChild(el('strong', '', g.name + '國' + (g.isConvener ? '（主召）' : '')));
      top.appendChild(el('span', 'exp-conf-pill is-' + g.confidenceKey, g.confidenceLabel));
      box.appendChild(top);
      box.appendChild(el('div', 'dash-sub', '推測意圖：' + g.guessedLabel));
      gWrap.appendChild(box);
    });
    body.appendChild(gWrap);

    if (act.phase === 'PREP') {
      var targets = act.attendees.filter(function (a) { return !a.isPlayer; });
      if (!_selTarget && targets[0]) { _selTarget = targets[0].countryId; }
      var prepBox = el('div', 'exp-neg-box');
      prepBox.appendChild(el('div', 'profile-label', '會前暗盤折衝（餘 ' + act.apLeft + ' 點行動點，尚餘 ' + act.remainingPrepMonths + ' 月開議）'));
      var sel = el('select', 'exp-select-sm');
      targets.forEach(function (t) {
        var o = el('option', '', '對象：' + t.name + '國');
        o.value = t.countryId;
        if (t.countryId === _selTarget) { o.selected = true; }
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { _selTarget = sel.value; });
      prepBox.appendChild(sel);

      var dActs = el('div', 'exp-mem-opts');
      (summitView.darkDealActions || []).forEach(function (da) {
        var b = el('button', 'btn btn-secondary exp-btn-sm', da.label);
        b.type = 'button';
        b.disabled = act.apLeft <= 0;
        b.title = da.hint;
        b.addEventListener('click', function () {
          var r = Game.Session.submitSummitDarkDeal(da.action, _selTarget);
          _lastMsg = r.ok ? r.message : null;
          _lastErr = r.ok ? null : r.message;
          onRerender();
        });
        dActs.appendChild(b);
      });
      var enterB = el('button', 'btn btn-primary exp-btn-sm', '結束暗盤，登壇開議');
      enterB.type = 'button';
      enterB.addEventListener('click', function () {
        var r = Game.Session.enterSummitSession();
        _lastMsg = r.ok ? r.message : null;
        _lastErr = r.ok ? null : r.message;
        onRerender();
      });
      dActs.appendChild(enterB);
      prepBox.appendChild(dActs);
      (act.darkDeals || []).forEach(function (dl) {
        prepBox.appendChild(el('div', 'dash-sub', '[' + dl.actionLabel + ' ' + dl.targetName + '國] ' + dl.line));
      });
      body.appendChild(prepBox);
    } else if (act.phase === 'SESSION') {
      var stgTitle = act.stage === 1 ? '議程一：推舉盟主' : (act.stage === 2 ? '議程二：表決盟約條款' : '議程三：歃血為盟');
      var sBox = el('div', 'exp-neg-quote-box');
      sBox.appendChild(el('div', 'profile-label', stgTitle));
      (act.speeches || []).forEach(function (sp) {
        sBox.appendChild(el('div', 'exp-debate-quote', sp.line));
      });
      if (act.stage === 1) {
        if (!_selCand) { _selCand = act.convenerId; }
        var cSel = el('select', 'exp-select-sm');
        act.attendees.forEach(function (a) {
          var o = el('option', '', '推舉：' + a.name + '國');
          o.value = a.countryId;
          if (a.countryId === _selCand) { o.selected = true; }
          cSel.appendChild(o);
        });
        cSel.addEventListener('change', function () { _selCand = cSel.value; });
        sBox.appendChild(cSel);
      } else if (act.stage === 2) {
        var clSel = el('select', 'exp-select-sm');
        (summitView.pactClauses || []).forEach(function (cl) {
          var o = el('option', '', cl.label);
          o.value = cl.clause;
          if (cl.clause === _selClause) { o.selected = true; }
          clSel.appendChild(o);
        });
        clSel.addEventListener('change', function () { _selClause = clSel.value; onRerender(); });
        sBox.appendChild(clSel);
        if (_selClause === 'JOINT_WAR' && act.warTargets.length > 0) {
          if (!_selWarTarget) { _selWarTarget = act.warTargets[0].countryId; }
          var wtSel = el('select', 'exp-select-sm');
          act.warTargets.forEach(function (w) {
            var o = el('option', '', '共伐：' + w.name + '國');
            o.value = w.countryId;
            if (w.countryId === _selWarTarget) { o.selected = true; }
            wtSel.appendChild(o);
          });
          wtSel.addEventListener('change', function () { _selWarTarget = wtSel.value; });
          sBox.appendChild(wtSel);
        }
      }
      var vActs = el('div', 'exp-mem-opts');
      [['SUPPORT', '支持'], ['OPPOSE', '反對'], ['OBJECT', '提出異議'], ['WALK_OUT', '當場退席']].forEach(function (pair) {
        var vb = el('button', 'btn ' + (pair[0] === 'SUPPORT' ? 'btn-primary' : 'btn-secondary') + ' exp-btn-sm', pair[1]);
        vb.type = 'button';
        vb.addEventListener('click', function () {
          var r = Game.Session.advanceSummitSession({
            stance: pair[0], candidateId: _selCand, clause: _selClause, warTargetId: _selWarTarget
          });
          _lastMsg = r.ok ? r.message : null;
          _lastErr = r.ok ? null : r.message;
          onRerender();
        });
        vActs.appendChild(vb);
      });
      sBox.appendChild(vActs);
      body.appendChild(sBox);
    } else if (act.phase === 'SUMMARY') {
      var sumBox = el('div', 'exp-neg-box');
      sumBox.appendChild(el('strong', '', '本屆會盟結果摘要'));
      sumBox.appendChild(el('div', 'exp-debate-quote', act.summaryText));
      body.appendChild(sumBox);
    }

    overlay.appendChild(body);
    shell.appendChild(overlay);
  }

  Game.UI.PanelSummit = {
    renderSummitBannerCard: renderSummitBannerCard,
    renderSummitOverlay: renderSummitOverlay,
    openOverlay: function () { _visible = true; },
    isVisible: function () { return _visible; }
  };
})(window.Game);
