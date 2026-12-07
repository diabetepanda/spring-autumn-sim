/**
 * ui/panel_memorials.js
 * D-037 奏章批閱面板：顯示待批奏章（0~2 份）、選項預覽（即時確切數字＋延遲公開說明）與批閱回執。
 */
(function (Game) {
  'use strict';

  var _selectedMemId = null;
  var _selectedOptId = null;
  var _lastReceipt = null;
  var _lastError = null;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderMemorialsPanel(parent, memView, onChanged) {
    if (_lastError) {
      parent.appendChild(el('div', 'notice notice-error', _lastError));
    }
    if (_lastReceipt) {
      var rBox = el('div', 'receipt-box');
      rBox.appendChild(el('strong', '', '【奏章批閱回執】' + _lastReceipt.summary));
      if (_lastReceipt.changes && _lastReceipt.changes.length > 0) {
        var chTxt = _lastReceipt.changes.map(function (c) { return c.label + '：' + c.before + ' → ' + c.after; }).join('｜');
        rBox.appendChild(el('div', 'dash-sub', '即時變化：' + chTxt));
      }
      var satTxt = (_lastReceipt.satisfiedNames && _lastReceipt.satisfiedNames.length) ? _lastReceipt.satisfiedNames.join('、') : '無';
      var disTxt = (_lastReceipt.dissatisfiedNames && _lastReceipt.dissatisfiedNames.length) ? _lastReceipt.dissatisfiedNames.join('、') : '無';
      rBox.appendChild(el('div', 'dash-sub', '滿意：' + satTxt + ' ｜ 不滿：' + disTxt));
      if (_lastReceipt.delayedPublicHint) {
        rBox.appendChild(el('div', 'dash-sub', '後續影響：' + _lastReceipt.delayedPublicHint));
      }
      if (_lastReceipt.reaction) {
        rBox.appendChild(el('div', 'receipt-quote', _lastReceipt.reaction.ministerName + '：「' + _lastReceipt.reaction.quote + '」'));
      }
      parent.appendChild(rBox);
    }

    var active = (memView && memView.active) ? memView.active : [];
    if (active.length === 0) {
      parent.appendChild(el('div', 'seed-meta', '目前案頭無待批奏章。'));
      return;
    }

    active.forEach(function (m) {
      var card = el('div', 'exp-mem-card');
      var head = el('div', 'exp-mem-head');
      head.appendChild(el('span', '', '【' + m.categoryLabel + '奏章】' + m.title));
      head.appendChild(el('span', 'seed-meta', '餘 ' + m.remainingMonths + ' 月期限'));
      card.appendChild(head);

      card.appendChild(el('div', 'dash-sub', m.summary));
      var optRow = el('div', 'exp-mem-opts');
      m.options.forEach(function (o) {
        var isSel = _selectedMemId === m.id && _selectedOptId === o.id;
        var b = el('button', 'btn exp-btn-sm ' + (isSel ? 'btn-primary' : 'btn-secondary'), o.label);
        b.type = 'button';
        b.disabled = !o.ok;
        if (!o.ok) { b.title = o.reason; }
        b.addEventListener('click', function () {
          _selectedMemId = m.id;
          _selectedOptId = o.id;
          onChanged(false);
        });
        optRow.appendChild(b);
      });
      card.appendChild(optRow);

      if (_selectedMemId === m.id && _selectedOptId) {
        var chosenOpt = m.options.filter(function (x) { return x.id === _selectedOptId; })[0];
        if (chosenOpt && chosenOpt.preview) {
          var pr = chosenOpt.preview;
          var pBox = el('div', 'preview-box');
          pBox.style.marginTop = '6px';
          pBox.appendChild(el('strong', '', '【批閱預覽】' + chosenOpt.label));
          if (pr.changes && pr.changes.length > 0) {
            var ul = el('ul', 'profile-list');
            pr.changes.forEach(function (ch) {
              var cls = ch.direction === 'up' ? 'delta-up' : (ch.direction === 'down' ? 'delta-down' : '');
              ul.appendChild(el('li', cls, ch.label + '：' + ch.before + ' → ' + ch.after));
            });
            pBox.appendChild(ul);
          } else {
            pBox.appendChild(el('div', 'dash-sub', '即時帳面資源無直接變動。'));
          }
          pBox.appendChild(el('div', 'dash-sub', '滿意：' + (pr.satisfiedNames.join('、') || '無') + ' ｜ 不滿：' + (pr.dissatisfiedNames.join('、') || '無')));
          if (pr.delayedPublicHint) {
            pBox.appendChild(el('div', 'dash-sub', '延遲後果：' + pr.delayedPublicHint));
          }
          (pr.risks || []).forEach(function (rk) {
            pBox.appendChild(el('div', 'risk-note', '風險提示：' + rk));
          });
          var cRow = el('div', 'exp-mem-opts');
          var okBtn = el('button', 'btn btn-primary exp-btn-sm', '確認批閱');
          okBtn.type = 'button';
          okBtn.disabled = !pr.ok;
          okBtn.addEventListener('click', function () {
            var res = Game.Session.resolveMemorial(m.id, chosenOpt.id);
            if (!res.ok) { _lastError = res.message; _lastReceipt = null; }
            else { _lastError = null; _lastReceipt = res.receipt; _selectedMemId = null; _selectedOptId = null; }
            onChanged(true);
          });
          var caBtn = el('button', 'btn btn-secondary exp-btn-sm', '取消');
          caBtn.type = 'button';
          caBtn.addEventListener('click', function () { _selectedMemId = null; _selectedOptId = null; onChanged(false); });
          cRow.appendChild(okBtn);
          cRow.appendChild(caBtn);
          pBox.appendChild(cRow);
          card.appendChild(pBox);
        }
      }
      parent.appendChild(card);
    });
  }

  Game.UI.PanelMemorials = {
    renderMemorialsPanel: renderMemorialsPanel,
    clearReceipt: function () { _lastReceipt = null; _lastError = null; }
  };
})(window.Game);
