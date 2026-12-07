/**
 * ui/panel_relations_cols.js
 * D-039 分欄式關係看板純繪製層（取代 ui/graph_svg.js 連線圖，零規則計算、零動畫）：
 * - 朝廷陣營分欄：依可觀察陣營（東門黨／百里黨／中立等）分欄，每張卡直接顯示最多 2 條主要恩怨。
 * - 列國關係五欄：盟友／親善／中立或不詳／猜忌／敵對或交戰；點擊某國才於下方展開它與他國之關係（無情報寫「不詳」）。
 */
(function (Game) {
  'use strict';

  var _subMode = 'court';
  var _selectedCountryId = null;
  var _courtFullOpen = false;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderCourtColumns(parent, data) {
    var grid = el('div', 'exp-rel-cols');
    (data.columns || []).forEach(function (col) {
      var colEl = el('div', 'exp-rel-col');
      var head = el('div', 'exp-rel-col-head', col.title + '（' + col.members.length + '）');
      head.style.borderTopColor = col.accentColor || '#6f6558';
      colEl.appendChild(head);

      var body = el('div', 'exp-rel-col-body');
      if (col.members.length === 0) {
        body.appendChild(el('div', 'seed-meta', '目前無人'));
      } else {
        col.members.forEach(function (m) {
          var card = el('div', 'exp-rel-card');
          var top = el('div', 'exp-rel-card-top');
          var seal = el('div', 'exp-seal exp-seal-sm', m.surname);
          seal.style.backgroundColor = m.factionColor;
          top.appendChild(seal);
          var info = el('div', 'exp-char-info');
          info.appendChild(el('div', 'exp-char-name', m.title + ' ' + m.name));
          info.appendChild(el('div', 'seed-meta', m.factionName + '・兵權' + m.assignedTroopPct + '%'));
          top.appendChild(info);
          card.appendChild(top);

          if (m.majorTies && m.majorTies.length > 0) {
            var tiesDiv = el('div', 'exp-rel-ties');
            m.majorTies.forEach(function (t) {
              var cls = t.kind === 'rival' ? 'exp-tie-chip is-rival' : (t.kind === 'ally' ? 'exp-tie-chip is-ally' : 'exp-tie-chip');
              var chip = el('div', cls, t.text);
              chip.title = t.confidenceLabel + '｜' + t.reason;
              tiesDiv.appendChild(chip);
            });
            card.appendChild(tiesDiv);
          } else {
            card.appendChild(el('div', 'seed-meta', '尚無已知主要恩怨'));
          }
          body.appendChild(card);
        });
      }
      colEl.appendChild(body);
      grid.appendChild(colEl);
    });
    parent.appendChild(grid);
  }

  function renderDiplomacyColumns(parent, data, onRerender) {
    var grid = el('div', 'exp-rel-cols exp-dip-cols');
    var selectedObj = null;

    (data.columns || []).forEach(function (col) {
      var colEl = el('div', 'exp-rel-col');
      var head = el('div', 'exp-rel-col-head', col.title + '（' + col.countries.length + '）');
      head.style.borderTopColor = col.accentColor || '#7a7266';
      colEl.appendChild(head);

      var isNeutral = col.id === 'neutral_unknown';
      var body = el('div', isNeutral ? 'exp-rel-col-body exp-rel-neutral-grid' : 'exp-rel-col-body');
      if (col.countries.length === 0) {
        body.appendChild(el('div', 'seed-meta', '無'));
      } else if (isNeutral) {
        // 修正 D：中立／不詳欄改精簡國色小標籤多欄網格，1280×800 不捲動即可見全部國名
        col.countries.forEach(function (c) {
          var isSel = _selectedCountryId === c.id;
          if (isSel) { selectedObj = c; }
          var tag = el('button', 'exp-dip-mini-tag' + (isSel ? ' selected' : ''));
          tag.type = 'button';
          tag.title = c.name + '國（' + c.recentReason + '）';
          var dot = el('span', 'exp-color-dot', '');
          dot.style.backgroundColor = c.color;
          tag.appendChild(dot);
          tag.appendChild(el('span', '', c.name));
          tag.addEventListener('click', function () {
            _selectedCountryId = isSel ? null : c.id;
            onRerender();
          });
          body.appendChild(tag);
        });
      } else {
        col.countries.forEach(function (c) {
          var isSel = _selectedCountryId === c.id;
          if (isSel) { selectedObj = c; }
          var card = el('div', 'exp-rel-card exp-dip-col-card' + (isSel ? ' selected' : ''));
          var row = el('div', 'exp-dip-col-row');
          var dot = el('span', 'exp-color-dot', '');
          dot.style.backgroundColor = c.color;
          row.appendChild(dot);
          row.appendChild(el('strong', '', c.name + '國'));
          if (c.status === 'war') {
            row.appendChild(el('span', 'exp-event-badge is-top', '交戰'));
          } else if (c.status === 'hostile') {
            row.appendChild(el('span', 'exp-event-badge', '敵對'));
          }
          card.appendChild(row);
          card.appendChild(el('div', 'seed-meta', c.recentReason));
          card.addEventListener('click', function () {
            _selectedCountryId = isSel ? null : c.id;
            onRerender();
          });
          body.appendChild(card);
        });
      }
      colEl.appendChild(body);
      grid.appendChild(colEl);
    });
    parent.appendChild(grid);

    var detail = el('div', 'exp-graph-info');
    detail.id = 'dip-col-detail';
    if (!selectedObj) {
      detail.textContent = '點擊上方任一國家卡片，檢視該國與其他列國之已知關係（無情報標「不詳」）。';
    } else {
      detail.appendChild(el('strong', '', '【' + selectedObj.name + '國對列國關係】與我國：' + selectedObj.statusLabel + '（' + selectedObj.recentReason + '）'));
      if (selectedObj.knownOthers.length > 0) {
        var ul = el('div', 'exp-dip-others-list');
        selectedObj.knownOthers.forEach(function (ko) {
          var badge = el('span', 'exp-tie-chip' + (ko.status === 'war' || ko.status === 'hostile' ? ' is-rival' : (ko.status === 'allied' || ko.status === 'friendly' ? ' is-ally' : '')),
            ko.targetName + '國：' + ko.statusLabel + '（' + ko.recentReason + '）');
          ul.appendChild(badge);
        });
        detail.appendChild(ul);
      } else {
        detail.appendChild(el('div', 'seed-meta', '已知他國關係：暫無情報。'));
      }
      if (selectedObj.unknownCount > 0) {
        detail.appendChild(el('div', 'seed-meta', '其餘 ' + selectedObj.unknownCount + ' 國關係：' + selectedObj.unknownLabel));
      }
    }
    parent.appendChild(detail);
  }

  function renderRelationsTab(parent, onRerender) {
    var head = el('div', 'exp-mem-head');
    head.style.marginBottom = '6px';
    head.appendChild(el('span', '', _subMode === 'court' ? '朝廷陣營分欄（僅依可觀察關係）' : '列國外交五欄（點擊國家查他國關係）'));

    var sw = el('div', 'exp-map-mode-btns');
    [['court', '朝廷分欄'], ['diplomacy', '列國五欄']].forEach(function (p) {
      var b = el('button', 'exp-mode-btn' + (_subMode === p[0] ? ' active' : ''), p[1]);
      b.type = 'button';
      b.setAttribute('data-rel-mode', p[0]);
      b.addEventListener('click', function () { _subMode = p[0]; onRerender(); });
      sw.appendChild(b);
    });
    head.appendChild(sw);
    parent.appendChild(head);

    if (_subMode === 'court') {
      var cards = Game.Session.getCourtCardsView ? Game.Session.getCourtCardsView() : null;
      if (cards && cards.situation && Game.UI.CourtSituation) {
        Game.UI.CourtSituation.render(parent, cards.situation, onRerender, { cards: false });
      }
      var toggle = el('button', 'btn btn-secondary exp-btn-sm', _courtFullOpen ? '收起完整關係分欄' : '展開完整關係分欄');
      toggle.type = 'button';
      toggle.id = 'btn-expand-court-graph';
      toggle.addEventListener('click', function () { _courtFullOpen = !_courtFullOpen; onRerender(); });
      parent.appendChild(toggle);
      if (_courtFullOpen) {
        var cData = Game.Session.getCourtColumnsView();
        if (cData) { renderCourtColumns(parent, cData); }
      }
    } else {
      var dData = Game.Session.getDiplomacyColumnsView();
      if (dData) { renderDiplomacyColumns(parent, dData, onRerender); }
    }
  }

  Game.UI.PanelRelationsCols = {
    renderRelationsTab: renderRelationsTab,
    setSubMode: function (m) { _subMode = m; },
    selectCountry: function (cid) { _selectedCountryId = cid; }
  };
})(window.Game);
