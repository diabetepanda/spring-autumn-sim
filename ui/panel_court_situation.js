/**
 * ui/panel_court_situation.js
 * D-047 朝堂局勢摘要與彈劾／舉報卡（純繪製，處置仍走既有 resolveMemorial）。
 */
(function (Game) {
  'use strict';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function render(parent, situation, onRerender, opts) {
    if (!situation) { return; }
    var showCards = !opts || opts.cards !== false;
    var box = el('div', 'court-sit');
    box.id = 'court-situation';
    box.appendChild(el('h3', 'section-heading', '朝堂局勢'));

    var facRow = el('div', 'court-sit-factions');
    if (!situation.factions || situation.factions.length === 0) {
      facRow.appendChild(el('div', 'seed-meta', '朝中尚無可見派系。'));
    } else {
      situation.factions.forEach(function (f) {
        var card = el('div', 'court-sit-faction');
        card.style.borderTopColor = f.accentColor || '#6f6558';
        card.appendChild(el('strong', '', f.title + '（' + f.memberCount + '）'));
        var nameLine = f.memberNames && f.memberNames.length ? f.memberNames.join('、') : '無人';
        if (f.omittedCount > 0) { nameLine += '（另有 ' + f.omittedCount + ' 人未列）'; }
        card.appendChild(el('div', 'seed-meta', nameLine));
        facRow.appendChild(card);
      });
    }
    box.appendChild(facRow);

    box.appendChild(el('div', 'dash-sub', '本月需要處理'));
    if (!situation.tasks || situation.tasks.length === 0) {
      box.appendChild(el('div', 'seed-meta', '本月沒有必須立刻處理的朝務。'));
    } else {
      var ul = el('ul', 'profile-list');
      situation.tasks.forEach(function (t) { ul.appendChild(el('li', '', t.text)); });
      box.appendChild(ul);
    }
    parent.appendChild(box);

    if (!showCards || !situation.accusations || situation.accusations.length === 0) { return; }
    situation.accusations.forEach(function (a) {
      var card = el('div', 'accuse-card');
      card.setAttribute('data-memorial-id', a.memorialId);
      card.appendChild(el('strong', '', '【' + a.kindLabel + '】' + a.accuserTitle + a.accuserName + ' 告 ' + a.accusedTitle + a.accusedName));
      card.appendChild(el('div', '', '理由：' + a.reason));
      card.appendChild(el('div', 'accuse-tier', '證據：' + a.evidenceTier));
      card.appendChild(el('div', 'seed-meta', situation.actionTitle || '你可以這樣處置'));
      var row = el('div', 'accuse-actions');
      (a.options || []).forEach(function (o) {
        var col = el('div', 'accuse-choice');
        var b = el('button', 'btn btn-secondary exp-btn-sm', o.label);
        b.type = 'button';
        b.addEventListener('click', function () {
          var res = Game.Session.resolveMemorial(a.memorialId, o.id);
          if (!res.ok) { card.appendChild(el('div', 'notice notice-error', res.message)); return; }
          if (typeof onRerender === 'function') { onRerender(); }
        });
        col.appendChild(b);
        if (o.effectText) { col.appendChild(el('div', 'seed-meta', o.effectText)); }
        row.appendChild(col);
      });
      card.appendChild(row);
      parent.appendChild(card);
    });
  }

  Game.UI.CourtSituation = { render: render };
})(window.Game);
