/**
 * ui/screen_city_panel.js
 * D-034 主畫面常駐元件（零動畫、零真相鍵）：
 * - renderDashboardPanel：國情總覽面板（帳面數照實；民心／士氣標「據某某奏報」與可信度；極簡 SVG 折線）
 * - renderMonthlySummaryPanel：置頂「本月國情變化摘要」
 * - renderCityListPanel：「我國城池」清單與重要度、月貢獻、守軍、戰略意義、失城後果
 * - renderNodeInspectBox：地圖點城詳情卡（本國同份資訊；他國依情報或「不詳」）
 */
(function (Game) {
  'use strict';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function makeSparklineSvg(values, stroke, label) {
    var box = el('div', 'dash-card');
    box.appendChild(el('div', 'dash-label', label + '（近 ' + values.length + ' 月趨勢）'));
    if (values.length < 2) {
      box.appendChild(el('div', 'dash-sub', '尚待推進回合以累積趨勢'));
      return box;
    }
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    var span = (max - min) || 1;
    var w = 150;
    var h = 36;
    var pts = values.map(function (v, idx) {
      var x = 4 + (idx / (values.length - 1)) * (w - 8);
      var y = h - 4 - ((v - min) / span) * (h - 8);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    var wrap = el('div');
    wrap.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<polyline fill="none" stroke="' + stroke + '" stroke-width="1.8" points="' + pts + '"/></svg>';
    box.appendChild(wrap);
    var firstV = values[0];
    var lastV = values[values.length - 1];
    var diff = Math.round(lastV - firstV);
    var trendSpan = el('span', diff > 0 ? 'delta-up' : (diff < 0 ? 'delta-down' : ''),
      diff > 0 ? ('（↑ +' + diff + '）') : (diff < 0 ? ('（↓ ' + diff + '）') : '（持平）'));
    var sub = el('div', 'dash-sub', '起 ' + firstV + ' → 現 ' + lastV + ' ');
    sub.appendChild(trendSpan);
    box.appendChild(sub);
    return box;
  }

  function renderDashboardPanel(parent, dash) {
    if (!dash) { return; }
    var panel = el('div', 'panel exp-dash-panel');
    panel.appendChild(el('h3', 'section-heading', '國情總覽（帳面數照實；標 * 為大臣奏報感知值）'));

    var grid = el('div', 'dash-grid');
    function addCard(label, val, sub) {
      var c = el('div', 'dash-card');
      c.appendChild(el('div', 'dash-label', label));
      c.appendChild(el('div', 'dash-val', val));
      if (sub) { c.appendChild(el('div', 'dash-sub', sub)); }
      grid.appendChild(c);
    }

    addCard('府庫（帳面）', String(dash.ledgerTreasury), '月稅合計 +' + dash.monthlyTaxTotal);
    addCard('存糧（帳面）', String(dash.ledgerFood), dash.foodStatusText);
    var troopCapSub = (dash.troopCapExplain && dash.troopCapExplain.cap)
      ? ('｜上限 ' + dash.troopCapExplain.cap) : '';
    addCard('總兵冊（留守／出征）', String(dash.ledgerTroops), '留守 ' + dash.ledgerHomeTroops + ' ／ 出征 ' + dash.ledgerFieldTroops + troopCapSub);
    addCard('城池數／戶口', dash.cityCount + ' 座', '戶口 ' + dash.ledgerPop);

    var oRep = dash.orderReport;
    addCard('民心*（奏報）', oRep ? (String(oRep.reportedValue) + '*') : '不詳',
      oRep ? ('據 ' + oRep.reporterName + ' 奏報｜' + oRep.credibility) : '');
    var mRep = dash.moraleReport;
    addCard('士氣*（奏報）', mRep ? (String(mRep.reportedValue) + '*') : '不詳',
      mRep ? ('據 ' + mRep.reporterName + ' 奏報｜' + mRep.credibility) : '');

    addCard('外交威望', dash.prestigeGrade, '隱患徵兆：' + dash.arrivedSignCount + ' 項');
    var warTxt = dash.activeWars.length ? dash.activeWars.map(function (w) { return w.enemyName + '國'; }).join('、') : '無';
    var allyTxt = dash.activeAllies.length ? dash.activeAllies.map(function (a) { return a.countryName + '國'; }).join('、') : '無';
    addCard('交戰國／盟國', '戰 ' + dash.activeWars.length + ' ／ 盟 ' + dash.activeAllies.length, '交戰：' + warTxt + '｜盟：' + allyTxt);
    panel.appendChild(grid);

    if (dash.ongoingCommands && dash.ongoingCommands.length > 0) {
      var ong = el('div', 'dash-sub', '執行中命令與軍務：' + dash.ongoingCommands.map(function (c) {
        var rTxt = c.remainingCapped && c.remainingText ? ('（餘 ' + c.remainingText + '）') : (c.remainingMonths > 0 ? ('（餘 ' + c.remainingMonths + ' 月）') : '');
        return '【' + c.kind + '】' + c.label + rTxt;
      }).join('；'));
      ong.style.marginTop = '8px';
      panel.appendChild(ong);
    }

    var hist = Array.isArray(dash.history) ? dash.history : [];
    var sp = el('div', 'sparkline-wrap');
    sp.appendChild(makeSparklineSvg(hist.map(function (h) { return h.ledgerTre; }), '#7b5324', '府庫'));
    sp.appendChild(makeSparklineSvg(hist.map(function (h) { return h.ledgerTroops; }), '#8c2d19', '兵冊'));
    sp.appendChild(makeSparklineSvg(hist.map(function (h) { return h.food; }), '#2c6b45', '存糧'));
    panel.appendChild(sp);
    parent.appendChild(panel);
  }

  function renderMonthlySummaryPanel(parent, dash) {
    if (!dash || !dash.monthlySummary) { return; }
    var sum = dash.monthlySummary;
    var panel = el('div', 'panel');
    panel.appendChild(el('h3', 'section-heading', '本月國情變化摘要（第 ' + sum.year + ' 年 ' + sum.month + ' 月）'));
    if (!sum.entries || sum.entries.length === 0) {
      panel.appendChild(el('p', 'dash-sub', '本月無顯著國情數值變動。'));
    } else {
      var tbl = el('table', 'summary-table');
      tbl.innerHTML = '<thead><tr><th>項目</th><th>變化</th><th>計算原因</th></tr></thead>';
      var tb = el('tbody');
      sum.entries.forEach(function (it) {
        var tr = el('tr');
        tr.appendChild(el('td', '', it.label));
        var cls = (it.deltaText.indexOf('+') === 0 || it.deltaText === '回升') ? 'delta-up' : 'delta-down';
        tr.appendChild(el('td', cls, it.deltaText));
        tr.appendChild(el('td', '', it.cause));
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      panel.appendChild(tbl);
    }
    parent.appendChild(panel);
  }

  function renderCityListPanel(parent, cities) {
    var panel = el('div', 'panel');
    var sumTax = cities.reduce(function (s, c) { return s + c.monthlyTax; }, 0);
    var sumFood = cities.reduce(function (s, c) { return s + c.annualFoodYield; }, 0);
    var capHead = (cities[0] && cities[0].countryCapText)
      ? ('｜全國兵力上限 ' + cities[0].countryCap + '（' + cities[0].countryCapText + '）')
      : '';
    panel.appendChild(el('h3', 'section-heading', '我國城池清單（共 ' + cities.length + ' 座｜月稅合計 ' + sumTax + '｜年糧合計 ' + sumFood + capHead + '）'));
    if (cities.length === 0) {
      panel.appendChild(el('p', 'dash-sub', '本國已無所屬城池。'));
      parent.appendChild(panel);
      return;
    }
    var tbl = el('table', 'city-table');
    tbl.innerHTML = '<thead><tr><th>排名</th><th>城名</th><th>類型</th><th>每月貢獻（稅／糧／兵源上限）</th><th>守軍與城防</th><th>戰略意義與失守後果</th></tr></thead>';
    var tb = el('tbody');
    cities.forEach(function (c) {
      var tr = el('tr');
      tr.appendChild(el('td', '', '#' + c.importanceRank));
      tr.appendChild(el('td', '', c.name));
      tr.appendChild(el('td', '', c.typeLabel));
      var capTxt = '兵源上限 ' + c.manpowerCap + (c.capExplain ? ('（' + c.capExplain.text + '）') : '');
      tr.appendChild(el('td', '', '稅 +' + c.monthlyTax + '／月｜年糧 ' + c.annualFoodYield + '（月均 ' + c.monthlyFoodEquiv + '）｜' + capTxt));
      var garTd = el('td');
      var adv = c.garrisonAdvice;
      var short = adv && typeof adv.recommendedCount === 'number' && c.garrisonCount < adv.recommendedCount;
      var garLine = el('div', short ? 'is-garrison-short' : '');
      if (adv && adv.hasThreatIntel && typeof adv.recommendedCount === 'number') {
        garLine.textContent = '守軍 現有 ' + c.garrisonCount + '／建議至少 ' + adv.recommendedCount;
      } else if (adv) {
        garLine.textContent = '守軍 現有 ' + c.garrisonCount + '／' + adv.recommendText;
      } else {
        garLine.textContent = '守軍約 ' + c.garrisonCount;
      }
      garTd.appendChild(garLine);
      garTd.appendChild(el('div', '', c.fortGrade + (c.fortifyRemainingMonths > 0 ? '（築城餘 ' + c.fortifyRemainingMonths + ' 月）' : '')));
      if (adv && adv.basisText) { garTd.appendChild(el('div', 'dash-sub', adv.basisText)); }
      tr.appendChild(garTd);
      var sTd = el('td');
      sTd.appendChild(el('div', '', c.strategicText));
      sTd.appendChild(el('div', 'dash-sub', c.lossImpactText));
      tr.appendChild(sTd);
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    panel.appendChild(tbl);
    parent.appendChild(panel);
  }

  function renderNodeInspectBox(container, info) {
    container.innerHTML = '';
    if (!info) {
      container.textContent = '點選地圖上任一城池或領土，可檢視城池貢獻與戰略資訊。';
      return;
    }
    if (info.isOwn) {
      var ownAdv = info.garrisonAdvice;
      var ownGar = (ownAdv && ownAdv.hasThreatIntel && typeof ownAdv.recommendedCount === 'number')
        ? ('守軍 現有 ' + info.garrisonCount + '／建議至少 ' + ownAdv.recommendedCount)
        : (ownAdv ? ('守軍 現有 ' + info.garrisonCount + '／' + ownAdv.recommendText) : ('守軍約 ' + info.garrisonCount));
      var ownEl = el('div', (ownAdv && typeof ownAdv.recommendedCount === 'number' && info.garrisonCount < ownAdv.recommendedCount) ? 'is-garrison-short' : '');
      ownEl.textContent = '【我國城池 #' + info.importanceRank + '】' + info.name + '（' + info.typeLabel + '）｜月稅 +' + info.monthlyTax +
        '｜年糧 ' + info.annualFoodYield + '｜' + ownGar + '｜城防：' + info.fortGrade + '｜' + info.strategicText + '｜' + info.lossImpactText;
      container.appendChild(ownEl);
    } else if (info.inspectLine) {
      container.textContent = info.inspectLine;
    } else {
      var garTxt = info.garrisonIntelText || '不詳';
      container.textContent = '【他國城池】' + info.ownerName + (info.isMajor ? '國' : '（小邦）') + ' · ' + info.name + '（' + info.typeLabel + '）｜' +
        '稅／糧：不詳｜' + garTxt + '｜情報：' + info.intelStatus;
    }
  }

  Game.UI.CityPanel = {
    renderDashboardPanel: renderDashboardPanel,
    renderMonthlySummaryPanel: renderMonthlySummaryPanel,
    renderCityListPanel: renderCityListPanel,
    renderNodeInspectBox: renderNodeInspectBox
  };
})(window.Game);
