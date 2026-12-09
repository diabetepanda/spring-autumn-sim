/**
 * ui/panel_court_cards.js
 * D-036 人物卡面板：姓氏印章頭像（純 CSS，顏色代表派系）、一行認知標籤、
 * 朝堂只擺最重要 6 位（其餘收於「群臣」）、滑過／點開看首屏 ≤ 80 字簡介與完整作為／命令。
 */
(function (Game) {
  'use strict';

  var _selectedId = null;
  var _showOthers = false;
  var _showFullDetail = false;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderCard(parent, m, onSelect) {
    var card = el('div', 'exp-char-card' + (_selectedId === m.id ? ' selected' : ''));
    card.title = m.firstScreenBio;
    var seal = el('div', 'exp-seal', m.surname);
    seal.style.backgroundColor = m.factionColor;
    card.appendChild(seal);

    var info = el('div', 'exp-char-info');
    var nameRow = el('div', 'exp-char-name');
    nameRow.appendChild(el('span', 'exp-char-title-name', m.title + ' ' + m.name));
    nameRow.appendChild(el('span', 'exp-char-pct', '（' + m.assignedTroopPct + '%）'));
    info.appendChild(nameRow);
    info.appendChild(el('div', 'exp-char-tag', m.tagLine));
    if (m.abilityRating || m.rebelRiskEst) {
      var metaLine = [];
      if (m.abilityRating) { metaLine.push('能力：' + m.abilityRating); }
      if (m.rebelRiskEst) { metaLine.push('叛心：' + m.rebelRiskEst.text); }
      info.appendChild(el('div', 'seed-meta exp-char-est', metaLine.join('｜')));
    }
    card.appendChild(info);

    card.addEventListener('click', function () {
      _selectedId = (_selectedId === m.id) ? null : m.id;
      _showFullDetail = false;
      onSelect();
    });
    parent.appendChild(card);
  }

  function renderCourtCards(parent, cardsView, onPreviewCmd, onRerender) {
    if (!cardsView) { return; }
    var head = el('div', 'exp-mem-head');
    head.style.marginBottom = '6px';
    var r = cardsView.ruler;
    head.appendChild(el('span', '', '朝堂重臣（前 6 位｜國君：' + r.name + ' ' + r.age + '歲' + (r.regentName ? '・攝政：' + r.regentName : '') + '）'));

    var legend = el('span', 'seed-meta');
    ['royal', 'military', 'clan', 'scholar'].forEach(function (fk) {
      var f = cardsView.factions[fk];
      if (!f) { return; }
      var dot = el('span', '', '■' + f.short + ' ');
      dot.style.color = f.color;
      legend.appendChild(dot);
    });
    head.appendChild(legend);
    parent.appendChild(head);

    var grid = el('div', 'exp-cards-grid');
    cardsView.top6.forEach(function (m) { renderCard(grid, m, onRerender); });
    parent.appendChild(grid);

    if (cardsView.others.length > 0) {
      var tog = el('button', 'exp-mode-btn', (_showOthers ? '▾ 收起群臣（' : '▸ 展開群臣（其餘 ') + cardsView.others.length + ' 位）');
      tog.type = 'button';
      tog.style.marginBottom = '6px';
      tog.addEventListener('click', function () { _showOthers = !_showOthers; onRerender(); });
      parent.appendChild(tog);
      if (_showOthers) {
        var oGrid = el('div', 'exp-cards-grid');
        cardsView.others.forEach(function (m) { renderCard(oGrid, m, onRerender); });
        parent.appendChild(oGrid);
      }
    }

    var allM = cardsView.top6.concat(cardsView.others);
    var sel = allM.filter(function (x) { return x.id === _selectedId; })[0] || null;
    if (sel) {
      var box = el('div', 'exp-char-detail');
      // 首屏 ≤ 80 字簡介（裁定 9）
      box.appendChild(el('div', '', sel.firstScreenBio));
      if (sel.rebelRiskEst || sel.abilityRating) {
        box.appendChild(el('div', 'dash-sub',
          (sel.abilityRating ? ('能力評等：' + sel.abilityRating + '｜') : '') +
          (sel.rebelRiskEst ? ('叛心估計：' + sel.rebelRiskEst.text + '（' + sel.rebelRiskEst.intelLevel + '，耳目／暗訪越多區間越窄）') : '')));
      }

      var btnRow = el('div', 'exp-mem-opts');
      var mkBtn = function (lbl, cmd) {
        var b = el('button', 'btn btn-secondary exp-btn-sm', lbl);
        b.type = 'button';
        b.addEventListener('click', function () { onPreviewCmd(lbl + '（' + sel.name + '）', cmd); });
        return b;
      };
      btnRow.appendChild(mkBtn('加兵權', { type: 'SET_TROOPS', ministerId: sel.id, deltaShare: 10 }));
      btnRow.appendChild(mkBtn('收兵權', { type: 'SET_TROOPS', ministerId: sel.id, deltaShare: -10 }));
      btnRow.appendChild(mkBtn('賞賜', { type: 'REWARD', ministerId: sel.id, mode: 'gift' }));
      if (cardsView.availableFiefNodes.length > 0) {
        btnRow.appendChild(mkBtn('加封邑', { type: 'REWARD', ministerId: sel.id, mode: 'fief', nodeId: cardsView.availableFiefNodes[0].nodeId }));
      }
      btnRow.appendChild(mkBtn('削權', { type: 'STRIP_POWER', ministerId: sel.id }));
      btnRow.appendChild(mkBtn('處罰', { type: 'PUNISH', ministerId: sel.id, includeClan: false }));
      btnRow.appendChild(mkBtn('罷免', { type: 'DISMISS', ministerId: sel.id }));
      if (allM.length >= 2) {
        var peer = allM.filter(function (x) { return x.id !== sel.id; })[0];
        btnRow.appendChild(mkBtn('暗訪', { type: 'INVESTIGATE', targetMinisterId: sel.id, investigatorMinisterId: peer.id }));
      }
      var moreBtn = el('button', 'exp-mode-btn', _showFullDetail ? '收起背景' : '更多作為與戰績▾');
      moreBtn.type = 'button';
      moreBtn.addEventListener('click', function () { _showFullDetail = !_showFullDetail; onRerender(); });
      btnRow.appendChild(moreBtn);
      box.appendChild(btnRow);

      if (_showFullDetail) {
        var extra = el('div', 'seed-meta');
        extra.style.marginTop = '6px';
        extra.appendChild(el('div', '', '奏報戰績：對 ' + sel.reportStats.correct + ' ／ 錯 ' + sel.reportStats.wrong + ' ／ 未驗 ' + sel.reportStats.unverified));
        var tiesTxt = (sel.closeTies || []).slice(0, 4).map(function (t) { return t.ministerName + '(' + t.relationGrade + ')'; }).join('、');
        extra.appendChild(el('div', '', '已知朝中關係：' + (tiesTxt || '尚無明確紀錄')));
        if (sel.recentActions && sel.recentActions.length > 0) {
          extra.appendChild(el('div', '', '近期作為：' + sel.recentActions.join('；')));
        }
        if (sel.arrivedSigns && sel.arrivedSigns.length > 0) {
          extra.appendChild(el('div', 'risk-note', '已抵達徵兆：' + sel.arrivedSigns.map(function (s) { return s.summary; }).join(' ')));
        }
        box.appendChild(extra);
      }
      parent.appendChild(box);
    }
  }

  Game.UI.PanelCourtCards = { renderCourtCards: renderCourtCards };
})(window.Game);
