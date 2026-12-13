/**
 * ui/panel_events.js
 * D-035 下方事件列：一行一則（標題 ≤ 24 中文字），每月置頂「本月要事」前 3 件，其餘收起，點開看細節。
 */
(function (Game) {
  'use strict';

  var _subTab = 'highlights';
  var _expandedIds = {};
  var _showCollapsed = false;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderEventRow(parent, item, isTop, onJumpTab, onRerender) {
    var row = el('div', 'exp-event-row');
    var main = el('div', 'exp-event-main');
    var left = el('div');
    left.appendChild(el('span', 'exp-event-badge' + (isTop ? ' is-top' : ''), isTop ? ('要事・' + item.badge) : item.badge));
    left.appendChild(el('span', '', item.headline));
    main.appendChild(left);

    var right = el('div');
    var metaTxt = item.asOf ? ('第' + item.asOf.year + '年' + item.asOf.month + '月・' + item.source) : item.source;
    right.appendChild(el('span', 'seed-meta', metaTxt + ' '));
    var isOpen = Boolean(_expandedIds[item.id]);
    right.appendChild(el('span', 'seed-meta', isOpen ? '[收合▴]' : '[詳情▾]'));
    main.appendChild(right);

    main.addEventListener('click', function () {
      _expandedIds[item.id] = !_expandedIds[item.id];
      onRerender();
    });
    row.appendChild(main);

    if (isOpen) {
      var det = el('div', 'exp-event-detail', item.detail);
      if (item.actionTab && onJumpTab) {
        var goBtn = el('button', 'btn btn-secondary exp-btn-sm', '前往處理 →');
        goBtn.type = 'button';
        goBtn.style.marginLeft = '8px';
        goBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          onJumpTab(item.actionTab);
        });
        det.appendChild(goBtn);
      }
      row.appendChild(det);
    }
    parent.appendChild(row);
  }

  function renderEventsBar(parent, highlights, dash, onJumpTab, onRerender) {
    var wrap = el('div', 'exp-events-bar');
    var head = el('div', 'exp-events-head');
    head.appendChild(el('strong', '', '本月要事與天下傳報（點標題展開細節）'));

    var tabs = el('div', 'exp-map-mode-btns');
    [
      ['highlights', '本月要事(' + (highlights.totalCount || 0) + ')'],
      ['reports', '大臣奏報'],
      ['summary', '本月變化摘要']
    ].forEach(function (pair) {
      var b = el('button', 'exp-mode-btn' + (_subTab === pair[0] ? ' active' : ''), pair[1]);
      b.type = 'button';
      b.addEventListener('click', function () {
        _subTab = pair[0];
        onRerender();
      });
      tabs.appendChild(b);
    });
    head.appendChild(tabs);
    wrap.appendChild(head);

    var listBox = el('div', 'exp-events-list');
    if (_subTab === 'highlights') {
      var top3 = highlights.top3 || [];
      var rest = highlights.collapsed || [];
      if (top3.length === 0) {
        listBox.appendChild(el('div', 'seed-meta', '目前尚無要事。請點擊右上角「下一月」或「快轉」推進時局。'));
      } else {
        top3.forEach(function (it) { renderEventRow(listBox, it, true, onJumpTab, onRerender); });
        if (rest.length > 0) {
          var tog = el('button', 'exp-mode-btn', (_showCollapsed ? '▾ 收起其餘事件（' : '▸ 展開其餘事件（') + rest.length + ' 件）');
          tog.type = 'button';
          tog.style.marginTop = '4px';
          tog.addEventListener('click', function () {
            _showCollapsed = !_showCollapsed;
            onRerender();
          });
          listBox.appendChild(tog);
          if (_showCollapsed) {
            rest.forEach(function (it) { renderEventRow(listBox, it, false, onJumpTab, onRerender); });
          }
        }
      }
    } else if (_subTab === 'reports') {
      var reps = Game.Session.getCourtReports({ limit: 15 });
      if (reps.length === 0) {
        listBox.appendChild(el('div', 'seed-meta', '目前尚無大臣奏報紀錄。'));
      } else {
        reps.forEach(function (rp) {
          var hLine = (rp.ministerTitle || '') + rp.ministerName + '奏曰：' + (rp.targetCountryName || '') + '國（' + rp.verifyStatus + '）';
          renderEventRow(listBox, {
            id: 'RP_' + rp.reportId,
            badge: '奏報',
            headline: hLine.length > 24 ? hLine.slice(0, 23) + '…' : hLine,
            detail: (rp.dialogueLine || rp.summary) + (rp.verifyNote ? ('｜核實：' + rp.verifyNote) : ''),
            source: rp.source,
            asOf: rp.asOf
          }, false, onJumpTab, onRerender);
        });
      }
    } else {
      var sum = dash && dash.monthlySummary ? dash.monthlySummary : null;
      if (!sum || !sum.entries || sum.entries.length === 0) {
        listBox.appendChild(el('div', 'seed-meta', '尚無本月國情變化摘要。'));
      } else {
        sum.entries.forEach(function (it) {
          var r = el('div', 'exp-event-row');
          var cls = (it.deltaText.indexOf('+') === 0 || it.deltaText === '回升') ? 'delta-up' : 'delta-down';
          r.appendChild(el('span', '', it.label + ' '));
          r.appendChild(el('span', cls, it.deltaText));
          r.appendChild(el('span', 'seed-meta', ' — ' + it.cause));
          listBox.appendChild(r);
        });
      }
    }

    wrap.appendChild(listBox);
    parent.appendChild(wrap);
  }

  Game.UI.PanelEvents = { renderEventsBar: renderEventsBar };
})(window.Game);
