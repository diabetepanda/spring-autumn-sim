/**
 * ui/panel_topbar.js
 * D-035 上方單行國情列：濃縮 D-034 帳面數與奏報失真民心／士氣、待批奏章徽章與回合按鈕。
 */
(function (Game) {
  'use strict';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderTopBar(parent, state, dash, memView, callbacks) {
    var bar = el('div', 'exp-topbar');
    var left = el('div', 'exp-top-left');

    left.appendChild(el('span', 'exp-country-tag', state.playerCountryName + '國・' + state.rulerName));
    if (state.difficultyLabel) {
      left.appendChild(el('span', 'exp-metric-pill', state.difficultyLabel));
    }
    var flagTxt = '';
    if (state.monthFlags) {
      var fs = [];
      if (state.monthFlags.isHarvest) { fs.push('秋收'); }
      if (state.monthFlags.isRainy) { fs.push('雨'); }
      if (state.monthFlags.isFarmBusy) { fs.push('農忙'); }
      if (state.monthFlags.isWinter) { fs.push('冬'); }
      if (fs.length) { flagTxt = '[' + fs.join('/') + ']'; }
    }
    left.appendChild(el('span', 'exp-date-tag', '第' + state.year + '年' + state.month + '月(' + state.monthFlags.season + ')' + flagTxt));

    var strip = el('div', 'exp-metrics-strip');
    if (dash) {
      strip.appendChild(el('span', 'exp-metric-pill', '府庫 ' + dash.ledgerTreasury + '(+' + dash.monthlyTaxTotal + ')'));
      strip.appendChild(el('span', 'exp-metric-pill', '存糧 ' + dash.ledgerFood));
      strip.appendChild(el('span', 'exp-metric-pill', '兵 ' + dash.ledgerTroops + '(' + dash.ledgerHomeTroops + '/' + dash.ledgerFieldTroops + ')'));
      strip.appendChild(el('span', 'exp-metric-pill', '城 ' + dash.cityCount));
      var oPill = el('span', 'exp-metric-pill', '民心 ' + (dash.orderReport ? dash.orderReport.reportedValue + '*' : '不詳'));
      if (dash.orderReport) {
        oPill.title = '據 ' + dash.orderReport.reporterName + ' 奏報｜' + dash.orderReport.credibility;
      }
      strip.appendChild(oPill);
      var mPill = el('span', 'exp-metric-pill', '士氣 ' + (dash.moraleReport ? dash.moraleReport.reportedValue + '*' : '不詳'));
      if (dash.moraleReport) {
        mPill.title = '據 ' + dash.moraleReport.reporterName + ' 奏報｜' + dash.moraleReport.credibility;
      }
      strip.appendChild(mPill);
      strip.appendChild(el('span', 'exp-metric-pill', '戰' + dash.activeWars.length + ' 盟' + dash.activeAllies.length));
      var dashBtn = el('button', 'exp-metric-pill exp-metric-link', '國情總覽');
      dashBtn.type = 'button';
      dashBtn.addEventListener('click', function () {
        if (callbacks.onOpenTab) { callbacks.onOpenTab('city'); }
      });
      strip.appendChild(dashBtn);
    }

    var activeMemCount = (memView && memView.active) ? memView.active.length : 0;
    if (activeMemCount > 0) {
      var memPill = el('button', 'exp-metric-pill exp-metric-warn', '待批奏章 ' + activeMemCount);
      memPill.type = 'button';
      memPill.addEventListener('click', function () {
        if (callbacks.onOpenTab) { callbacks.onOpenTab('court'); }
      });
      strip.appendChild(memPill);
    }

    left.appendChild(strip);
    bar.appendChild(left);

    var acts = el('div', 'exp-top-actions');
    var isFallen = Boolean(dash && dash.playerFallen);
    var nextBtn = el('button', 'btn btn-primary exp-btn-sm', '下一月');
    nextBtn.type = 'button';
    nextBtn.disabled = isFallen;
    nextBtn.addEventListener('click', callbacks.onAdvance);
    acts.appendChild(nextBtn);

    var ffBtn = el('button', 'btn exp-btn-sm', '快轉');
    ffBtn.type = 'button';
    ffBtn.disabled = isFallen;
    ffBtn.addEventListener('click', callbacks.onFastForward);
    acts.appendChild(ffBtn);

    var resetBtn = el('button', 'btn btn-secondary exp-btn-sm', '重選');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', callbacks.onReset);
    acts.appendChild(resetBtn);

    bar.appendChild(acts);
    parent.appendChild(bar);
  }

  Game.UI.PanelTopBar = { renderTopBar: renderTopBar };
})(window.Game);
