/**
 * ui/panel_coalition.js
 * 4B-3 合縱外交 UI（D-062～D-064）：
 * - H-4 耳目合縱傳聞橫幅
 * - H-2 聯軍進度面板（各國派兵狀態、期限、目標城、攻下城池與近期聯軍動態）
 * - H-1 玩家發起「合縱伐某國」操作表單（邀 1～3 國、純感知接受率預估、分城約定：各取所下／指定城池歸屬）
 * 純繪製、零真相鍵。
 */
(function (Game) {
  'use strict';

  var _targetId = '';
  var _invitees = [];
  var _partMode = 'KEEP_CAPTURED';
  var _assigned = {};
  var _formOpen = false;

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderCoalitionPanel(parent, coalView, onSelectCmd, onRerender) {
    if (!parent || !coalView) { return; }

    // 1. H-4 耳目合縱傳聞
    if (Array.isArray(coalView.rumors) && coalView.rumors.length > 0) {
      coalView.rumors.slice(0, 2).forEach(function (rm) {
        parent.appendChild(el('div', 'exp-rumor-banner', '【耳目傳聞】' + rm.summary));
      });
    }

    // 2. H-2 聯軍進度面板
    if (Array.isArray(coalView.activeCoalitions) && coalView.activeCoalitions.length > 0) {
      var progBox = el('div', 'exp-coalition-box');
      progBox.appendChild(el('h3', 'section-heading', '合縱聯軍進度（活躍 ' + coalView.activeCoalitions.length + ' 支）'));
      coalView.activeCoalitions.forEach(function (c) {
        var title = (c.isAgainstPlayer ? '【敵軍合縱伐我】' : '【合縱聯軍】') +
          c.leaderName + '國合縱伐' + c.targetName + '國（' + c.partitionLabel + '｜已歷 ' + c.durationMonths + ' 月）';
        progBox.appendChild(el('div', 'intel-summary', title));
        c.members.forEach(function (m) {
          var capTxt = m.capturedNodes.length ? ('｜攻下：' + m.capturedNodes.join('、')) : '';
          var tgtTxt = m.targetNodeName ? ('→' + m.targetNodeName) : '';
          var dueTxt = (!m.dispatched && !m.betrayed && !m.isPlayer) ? ('（出兵限期餘 ' + m.deadlineRemaining + ' 月）') : '';
          var asgTxt = m.assignedNodeNames.length ? ('｜約定分城：' + m.assignedNodeNames.join('、')) : '';
          progBox.appendChild(el('div', 'exp-coalition-member',
            (m.isLeader ? '[盟主]' : '[盟國]') + m.name + '國：' + m.statusLabel + tgtTxt + dueTxt + capTxt + asgTxt));
        });
        if (c.historyLog && c.historyLog.length > 0) {
          progBox.appendChild(el('div', 'seed-meta', '近況：' + c.historyLog[0].text));
        }
      });
      parent.appendChild(progBox);
    }

    // 3. H-1 玩家發起「合縱伐某國」
    var foreign = coalView.foreignCountries || [];
    if (foreign.length < 2) { return; }
    var togBtn = el('button', 'exp-mode-btn', _formOpen ? '▾ 收起「合縱伐某國」' : '▸ 發起合縱伐某國（邀 1～3 國聯軍）');
    togBtn.type = 'button';
    togBtn.id = 'btn-toggle-coalition-form';
    togBtn.style.margin = '4px 0 6px 0';
    togBtn.addEventListener('click', function () { _formOpen = !_formOpen; onRerender(); });
    parent.appendChild(togBtn);
    if (!_formOpen) { return; }

    if (!_targetId || !foreign.some(function (f) { return f.countryId === _targetId; })) {
      _targetId = foreign[0].countryId;
      _invitees = [];
      _assigned = {};
    }
    var box = el('div', 'exp-coalition-box');
    box.appendChild(el('strong', '', '發起合縱聯軍（預估接受率僅依現有情報推算）'));

    var r1 = el('div', 'exp-coalition-form-row');
    r1.appendChild(el('span', 'dash-label', '討伐目標：'));
    var tSel = el('select');
    foreign.forEach(function (f) {
      var o = el('option', '', f.name + '國');
      o.value = f.countryId;
      if (f.countryId === _targetId) { o.selected = true; }
      tSel.appendChild(o);
    });
    tSel.addEventListener('change', function () {
      _targetId = tSel.value;
      _invitees = _invitees.filter(function (x) { return x !== _targetId; });
      _assigned = {};
      onRerender();
    });
    r1.appendChild(tSel);

    r1.appendChild(el('span', 'dash-label', '分城約定：'));
    var pSel = el('select');
    [['KEEP_CAPTURED', '各取所下之城'], ['ASSIGNED', '指定某城歸某國']].forEach(function (pair) {
      var o = el('option', '', pair[1]);
      o.value = pair[0];
      if (pair[0] === _partMode) { o.selected = true; }
      pSel.appendChild(o);
    });
    pSel.addEventListener('change', function () { _partMode = pSel.value; onRerender(); });
    r1.appendChild(pSel);
    box.appendChild(r1);

    box.appendChild(el('div', 'dash-label', '選擇受邀諸侯（1～3 國）：'));
    var cands = foreign.filter(function (f) { return f.countryId !== _targetId; }).slice(0, 10);
    cands.forEach(function (f) {
      var row = el('div', 'exp-coalition-form-row');
      var cb = el('input');
      cb.type = 'checkbox';
      cb.checked = _invitees.indexOf(f.countryId) !== -1;
      cb.disabled = !cb.checked && _invitees.length >= 3;
      cb.addEventListener('change', function () {
        if (cb.checked && _invitees.indexOf(f.countryId) === -1 && _invitees.length < 3) {
          _invitees.push(f.countryId);
        } else {
          _invitees = _invitees.filter(function (x) { return x !== f.countryId; });
        }
        onRerender();
      });
      row.appendChild(cb);
      var hasCity = _partMode === 'ASSIGNED' && Object.keys(_assigned).some(function (nid) { return _assigned[nid] === f.countryId; });
      var est = Game.Session.estimateCoalitionInvite ? Game.Session.estimateCoalitionInvite(f.countryId, _targetId, hasCity) : null;
      row.appendChild(el('span', '', f.name + '國' + (est ? (' — 預估接受率 ' + est.estimateText) : '')));
      box.appendChild(row);
    });

    if (_partMode === 'ASSIGNED' && _invitees.length > 0) {
      var tgtObj = foreign.filter(function (f) { return f.countryId === _targetId; })[0];
      var tgtNodes = (tgtObj && tgtObj.perceivedNodes) ? tgtObj.perceivedNodes : [];
      if (tgtNodes.length > 0) {
        box.appendChild(el('div', 'dash-label', '指定城池歸屬：'));
        tgtNodes.slice(0, 5).forEach(function (nd) {
          var nr = el('div', 'exp-coalition-form-row');
          nr.appendChild(el('span', 'seed-meta', nd.nodeName + ' 歸屬：'));
          var nSel = el('select');
          var oNone = el('option', '', '未指定（各取所下）');
          oNone.value = '';
          nSel.appendChild(oNone);
          _invitees.forEach(function (iid) {
            var fn = foreign.filter(function (x) { return x.countryId === iid; })[0];
            var oi = el('option', '', (fn ? fn.name : iid) + '國');
            oi.value = iid;
            if (_assigned[nd.nodeId] === iid) { oi.selected = true; }
            nSel.appendChild(oi);
          });
          nSel.addEventListener('change', function () {
            if (nSel.value) { _assigned[nd.nodeId] = nSel.value; } else { delete _assigned[nd.nodeId]; }
            onRerender();
          });
          nr.appendChild(nSel);
          box.appendChild(nr);
        });
      }
    }

    var btn = el('button', 'btn btn-primary exp-btn-sm', '預覽並發起合縱');
    btn.type = 'button';
    btn.disabled = _invitees.length < 1;
    btn.addEventListener('click', function () {
      var tgtObj2 = foreign.filter(function (f) { return f.countryId === _targetId; })[0];
      onSelectCmd({
        type: 'PROPOSE_COALITION',
        targetCountryId: _targetId,
        inviteeIds: _invitees.slice(),
        partitionMode: _partMode,
        assignedNodes: _partMode === 'ASSIGNED' ? Object.assign({}, _assigned) : {}
      }, '合縱伐' + (tgtObj2 ? tgtObj2.name : _targetId) + '國');
    });
    box.appendChild(btn);
    parent.appendChild(box);
  }

  Game.UI.PanelCoalition = { renderCoalitionPanel: renderCoalitionPanel };
})(window.Game);
