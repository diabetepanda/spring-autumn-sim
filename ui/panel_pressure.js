/**
 * ui/panel_pressure.js
 * 4B-4 C2 醒目屯兵預警卡、勒索使者卡與頂部緊急警報條。
 * 嚴格只讀 Game.Session 公開／感知視圖。
 */
(function (Game) {
  'use strict';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  /** 頂部醒目緊急警報條（屯兵／勒索／待回話談判／會盟／廷議） */
  function renderUrgentPressureBanner(parent, pressureView, negView, callbacks, extraViews) {
    var sumView = extraViews && extraViews.summitView ? extraViews.summitView : null;
    var debView = extraViews && extraViews.courtDebateView ? extraViews.courtDebateView : null;
    if (!pressureView && !negView && !sumView && !debView) { return; }
    var warns = (pressureView && pressureView.massingWarnings) ? pressureView.massingWarnings : [];
    var ults = (pressureView && pressureView.ultimatums) ? pressureView.ultimatums : [];
    var hasActiveNeg = Boolean(negView && negView.hasActive && negView.status === 'active');
    var hasActiveSum = Boolean(sumView && sumView.active && sumView.active.phase !== 'SUMMARY');
    var hasActiveDeb = Boolean(debView && debView.active);
    if (warns.length === 0 && ults.length === 0 && !hasActiveNeg && !hasActiveSum && !hasActiveDeb) { return; }

    var bar = el('div', 'exp-pressure-banner');
    if (hasActiveDeb) {
      bar.appendChild(el('span', 'exp-pressure-tag is-deb', '【朝堂廷議】' + debView.active.title));
      var dBtn = el('button', 'btn btn-primary exp-btn-sm', '入朝聽議');
      dBtn.type = 'button';
      dBtn.addEventListener('click', function () {
        if (Game.UI.PanelCourtDebate) { Game.UI.PanelCourtDebate.openOverlay(); }
        if (callbacks.onRerender) { callbacks.onRerender(); }
      });
      bar.appendChild(dBtn);
    }
    if (hasActiveSum) {
      var sAct = sumView.active;
      bar.appendChild(el('span', 'exp-pressure-tag is-sum', '【諸侯會盟】' + sAct.convenerName + '國「' + sAct.place + '之會」'));
      var sBtn = el('button', 'btn btn-primary exp-btn-sm', sAct.phase === 'INVITE' ? '決議赴會' : '進入盟壇');
      sBtn.type = 'button';
      sBtn.addEventListener('click', function () {
        if (sAct.phase !== 'INVITE' && Game.UI.PanelSummit) { Game.UI.PanelSummit.openOverlay(); }
        else if (callbacks.onOpenTab) { callbacks.onOpenTab('diplomacy'); }
        if (callbacks.onRerender) { callbacks.onRerender(); }
      });
      bar.appendChild(sBtn);
    }
    if (hasActiveNeg) {
      var nBtn = el('button', 'btn btn-primary exp-btn-sm', '進入談判回話（' + negView.aiName + '國）');
      nBtn.type = 'button';
      nBtn.addEventListener('click', function () {
        if (Game.UI.PanelNegotiation) { Game.UI.PanelNegotiation.openOverlay(); }
        if (callbacks.onRerender) { callbacks.onRerender(); }
      });
      bar.appendChild(el('span', 'exp-pressure-tag is-neg', '【談判待決】與' + negView.aiName + '國第 ' + negView.round + ' 回合'));
      bar.appendChild(nBtn);
    }
    ults.forEach(function (ul) {
      bar.appendChild(el('span', 'exp-pressure-tag is-ult', '【強敵勒索】' + ul.fromName + '國要求：' + ul.termSummary + '（餘' + ul.remainingMonths + '月）'));
      var uBtn = el('button', 'btn btn-primary exp-btn-sm', '處置勒索');
      uBtn.type = 'button';
      uBtn.addEventListener('click', function () {
        if (callbacks.onOpenTab) { callbacks.onOpenTab('diplomacy'); }
      });
      bar.appendChild(uBtn);
    });
    warns.forEach(function (w) {
      bar.appendChild(el('span', 'exp-pressure-tag is-mass', '【邊境屯兵】' + w.aggressorName + '軍於' + w.borderNodeName + w.estWanText + '逼近' + w.targetNodeName));
      var mBtn = el('button', 'btn btn-secondary exp-btn-sm', '邊境備戰');
      mBtn.type = 'button';
      mBtn.addEventListener('click', function () {
        if (callbacks.onOpenTab) { callbacks.onOpenTab('domestic'); }
      });
      bar.appendChild(mBtn);
    });
    parent.appendChild(bar);
  }

  /** 外交頁醒目勒索與屯兵預警卡區 */
  function renderPressureCards(col, pressureView, onSelectCmd, onRerender) {
    if (!pressureView) { return; }
    var ults = pressureView.ultimatums || [];
    var warns = pressureView.massingWarnings || [];
    var hostages = pressureView.hostages || [];
    var vassals = pressureView.vassals || [];
    if (ults.length === 0 && warns.length === 0 && hostages.length === 0 && vassals.length === 0) { return; }

    if (ults.length > 0) {
      col.appendChild(el('h3', 'section-heading exp-urgent-heading', '強敵勒索使者（限期未覆將立即開戰）'));
      ults.forEach(function (ul) {
        var card = el('div', 'exp-pressure-card is-ult');
        card.appendChild(el('div', 'intel-summary', ul.fromName + '國遣使勒索【' + ul.termSummary + '】'));
        card.appendChild(el('div', 'exp-neg-quote', '使臣傳命：「' + ul.openingQuote + '」'));
        card.appendChild(el('div', 'dash-sub', '威脅城邑：' + ul.targetNodeName + ' ｜ 剩餘期限：' + ul.remainingMonths + ' 月'));
        var acts = el('div', 'exp-mem-opts');
        if (ul.status === 'pending') {
          var bNeg = el('button', 'btn btn-primary exp-btn-sm', '進入談判');
          bNeg.type = 'button';
          bNeg.addEventListener('click', function () {
            var res = Game.Session.startNegotiation({ kind: 'ULTIMATUM', ultimatumId: ul.id });
            if (res.ok && Game.UI.PanelNegotiation) { Game.UI.PanelNegotiation.openOverlay(); }
            if (onRerender) { onRerender(); }
          });
          var bAcc = el('button', 'btn btn-secondary exp-btn-sm', '接受條件');
          bAcc.type = 'button';
          bAcc.addEventListener('click', function () {
            onSelectCmd({ type: 'RESPOND_ULTIMATUM', ultimatumId: ul.id, accept: true }, '接受' + ul.fromName + '國勒索');
          });
          var bRej = el('button', 'btn btn-secondary exp-btn-sm', '拒絕（開戰）');
          bRej.type = 'button';
          bRej.addEventListener('click', function () {
            onSelectCmd({ type: 'RESPOND_ULTIMATUM', ultimatumId: ul.id, accept: false }, '拒絕' + ul.fromName + '國勒索');
          });
          acts.appendChild(bNeg);
          acts.appendChild(bAcc);
          acts.appendChild(bRej);
        } else {
          var bResume = el('button', 'btn btn-primary exp-btn-sm', '回到談判');
          bResume.type = 'button';
          bResume.addEventListener('click', function () {
            if (Game.UI.PanelNegotiation) { Game.UI.PanelNegotiation.openOverlay(); }
            if (onRerender) { onRerender(); }
          });
          acts.appendChild(bResume);
        }
        card.appendChild(acts);
        col.appendChild(card);
      });
    }

    if (warns.length > 0) {
      col.appendChild(el('h3', 'section-heading exp-urgent-heading', '邊境屯兵預警（可修築城防、徵兵或尋求結盟）'));
      warns.forEach(function (w) {
        var card = el('div', 'exp-pressure-card is-mass');
        card.appendChild(el('div', 'intel-summary', w.headline + '（' + w.intelGradeText + '）'));
        card.appendChild(el('div', 'dash-sub', w.summary));
        col.appendChild(card);
      });
    }

    if (hostages.length > 0 || vassals.length > 0) {
      var box = el('div', 'exp-pressure-card');
      box.appendChild(el('strong', '', '現行質子與稱臣約定'));
      hostages.forEach(function (h) {
        box.appendChild(el('div', 'dash-sub', '質子：' + h.fromName + '國送質至' + h.toName + '國（餘 ' + h.remainingMonths + ' 月）'));
      });
      vassals.forEach(function (v) {
        box.appendChild(el('div', 'dash-sub', '稱臣：' + v.vassalName + '國向' + v.suzerainName + '國按月納貢（餘 ' + v.remainingMonths + ' 月）'));
      });
      col.appendChild(box);
    }
  }

  Game.UI.PanelPressure = {
    renderUrgentPressureBanner: renderUrgentPressureBanner,
    renderPressureCards: renderPressureCards
  };
})(window.Game);
