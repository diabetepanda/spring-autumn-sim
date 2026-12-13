/**
 * ui/panel_diplomacy_cards.js
 * D-040 外交頁國家資訊卡純繪製 UI：
 * - 待回應外交使節置頂
 * - 鄰國 → 盟友 → 敵國卡片展開顯示（關係＋≤24 字原因、粗略國力強／中／弱、接壤標示、對我國鄰國與盟友態度、卡上行動按鈕）
 * - 遠方或不詳的國家收合於摺疊區
 * - 按下行動按鈕前先顯示 D-034 預覽（交由外層預覽欄確認下令）
 */
(function (Game) {
  'use strict';

  var _showDistant = false;
  var _expandedCompact = {};

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function appendCardDetailsAndActions(card, c, onSelectCmd, onRerender) {
    if (c.isRebel && c.rebelOriginText) {
      card.appendChild(el('div', 'exp-dip-rebel-origin', c.rebelOriginText));
    }
    card.appendChild(el('div', 'dash-sub', '關係近況：' + c.recentReason));

    var attLine = el('div', 'exp-dip-att-row');
    attLine.appendChild(el('span', 'seed-meta', '對我鄰國／盟友態度：'));
    if (c.attitudesToRelevant && c.attitudesToRelevant.length > 0) {
      c.attitudesToRelevant.forEach(function (at) {
        var cls = at.status === 'war' || at.status === 'hostile'
          ? 'exp-tie-chip is-rival'
          : (at.status === 'allied' || at.status === 'friendly' ? 'exp-tie-chip is-ally' : 'exp-tie-chip');
        attLine.appendChild(el('span', cls, at.targetName + '國(' + at.roleToPlayer + ')：' + at.statusLabel));
      });
    } else {
      attLine.appendChild(el('span', 'seed-meta', '暫無相關鄰國或盟友'));
    }
    card.appendChild(attLine);

    var acts = el('div', 'exp-mem-opts');
    function addBtn(lbl, previewObj, cmd) {
      if (!previewObj) { return; }
      var b = el('button', 'btn exp-btn-sm ' + (previewObj.ok ? 'btn-secondary' : 'btn-disabled-row'), lbl);
      b.type = 'button';
      b.disabled = !previewObj.ok;
      b.title = previewObj.message;
      b.addEventListener('click', function () { onSelectCmd(cmd, lbl + '（' + c.name + '國）'); });
      acts.appendChild(b);
    }
    addBtn('宣戰', c.declareWar, { type: 'DECLARE_WAR', targetCountryId: c.countryId });
    if (c.atWar && Array.isArray(c.peaceTermsOptions) && c.peaceTermsOptions.length > 0) {
      c.peaceTermsOptions.forEach(function (po) {
        if (po.preview && po.preview.ok) {
          addBtn('和談：' + po.label, po.preview, po.cmd);
        }
      });
    } else {
      addBtn('求和', c.proposePeace, { type: 'PROPOSE_PEACE', targetCountryId: c.countryId });
    }
    addBtn('提議結盟', c.proposeAlly, { type: 'PROPOSE_ALLIANCE', targetCountryId: c.countryId });
    if (c.atWar) {
      var bPeaceNeg = el('button', 'btn btn-primary exp-btn-sm', '遣使談判和議');
      bPeaceNeg.type = 'button';
      bPeaceNeg.addEventListener('click', function () {
        var res = Game.Session.startNegotiation({ kind: 'PEACE', targetCountryId: c.countryId });
        if (res.ok && Game.UI.PanelNegotiation) { Game.UI.PanelNegotiation.openOverlay(); }
        if (onRerender) { onRerender(); }
      });
      acts.appendChild(bPeaceNeg);
    } else if (!c.allied) {
      var bAllyNeg = el('button', 'btn btn-secondary exp-btn-sm', '談判結盟');
      bAllyNeg.type = 'button';
      bAllyNeg.addEventListener('click', function () {
        var res = Game.Session.startNegotiation({ kind: 'ALLIANCE', targetCountryId: c.countryId });
        if (res.ok && Game.UI.PanelNegotiation) { Game.UI.PanelNegotiation.openOverlay(); }
        if (onRerender) { onRerender(); }
      });
      acts.appendChild(bAllyNeg);
    }
    if (c.recognizeRebel) {
      addBtn('承認新國', c.recognizeRebel, { type: 'RECOGNIZE_REBEL', targetCountryId: c.countryId });
    }
    if (Array.isArray(c.callAllyOptions) && c.callAllyOptions.length > 0) {
      c.callAllyOptions.forEach(function (opt) {
        addBtn(opt.label, opt.preview, opt.cmd);
      });
    }
    if (!c.atWar && Game.Session.conveneWarDebate) {
      var bDeb = el('button', 'btn btn-secondary exp-btn-sm', '廷議商戰');
      bDeb.type = 'button';
      bDeb.addEventListener('click', function () {
        var r = Game.Session.conveneWarDebate(c.countryId);
        if (r.ok && Game.UI.PanelCourtDebate) { Game.UI.PanelCourtDebate.openOverlay(); }
        if (onRerender) { onRerender(); }
      });
      acts.appendChild(bDeb);
    }
    card.appendChild(acts);
  }

  function renderCountryCard(parent, c, onSelectCmd, onRerender) {
    var card = el('div', 'exp-dip-card');
    var head = el('div', 'exp-dip-card-head');

    var left = el('div', 'exp-dip-card-title');
    var dot = el('span', 'exp-color-dot', '');
    dot.style.backgroundColor = c.color;
    left.appendChild(dot);
    left.appendChild(el('strong', '', c.name + '國'));
    left.appendChild(el('span', 'exp-event-badge' + (c.atWar ? ' is-top' : ''), c.relationLabel));
    if (c.isBordering) { left.appendChild(el('span', 'exp-dip-pill is-border', '接壤')); }
    else { left.appendChild(el('span', 'exp-dip-pill', '不接壤')); }
    left.appendChild(el('span', 'exp-dip-pill is-power-' + c.powerGrade, '國力：' + c.powerGrade));
    if (c.hasTruce) { left.appendChild(el('span', 'exp-dip-pill', '和約中')); }
    if (c.isRebel) { left.appendChild(el('span', 'exp-dip-pill is-rebel', '叛變新國')); }
    head.appendChild(left);
    card.appendChild(head);

    appendCardDetailsAndActions(card, c, onSelectCmd, onRerender);
    parent.appendChild(card);
  }

  /** D-043：遠方或收合區一行精簡資訊卡（關係、國力、是否接壤、最近原因 ≤24 字），點開才顯行動按鈕 */
  function renderCompactCountryCard(parent, c, onSelectCmd, onRerender) {
    var isOpen = Boolean(_expandedCompact[c.countryId]);
    var wrap = el('div', 'exp-dip-compact-card' + (isOpen ? ' is-open' : ''));
    var row = el('div', 'exp-dip-compact-row');
    var dot = el('span', 'exp-color-dot', '');
    dot.style.backgroundColor = c.color;
    row.appendChild(dot);
    row.appendChild(el('strong', 'exp-dip-compact-name', c.name + '國'));
    row.appendChild(el('span', 'exp-event-badge' + (c.atWar ? ' is-top' : ''), c.relationLabel));
    row.appendChild(el('span', 'exp-dip-pill is-power-' + c.powerGrade, '國力：' + c.powerGrade));
    row.appendChild(el('span', 'exp-dip-pill' + (c.isBordering ? ' is-border' : ''), c.isBordering ? '接壤' : '不接壤'));
    if (c.isRebel) { row.appendChild(el('span', 'exp-dip-pill is-rebel', '叛變新國')); }
    row.appendChild(el('span', 'exp-dip-compact-reason', c.recentReason));
    row.appendChild(el('span', 'exp-dip-compact-toggle', isOpen ? '▴' : '▾'));
    row.addEventListener('click', function () {
      _expandedCompact[c.countryId] = !isOpen;
      onRerender();
    });
    wrap.appendChild(row);
    if (isOpen) {
      var body = el('div', 'exp-dip-compact-body');
      appendCardDetailsAndActions(body, c, onSelectCmd, onRerender);
      wrap.appendChild(body);
    }
    parent.appendChild(wrap);
  }

  function renderDiplomacyCards(col, cardsData, onSelectCmd, onRerender, pressureView) {
    if (Game.UI.PanelSummit && Game.Session.getSummitView) {
      Game.UI.PanelSummit.renderSummitBannerCard(col, Game.Session.getSummitView(), onRerender);
    }
    if (Game.UI.PanelPressure && pressureView) {
      Game.UI.PanelPressure.renderPressureCards(col, pressureView, onSelectCmd, onRerender);
    }
    if (!cardsData) {
      col.appendChild(el('div', 'seed-meta', '尚無外交情報資料。'));
      return;
    }

    if (cardsData.pendingProposals && cardsData.pendingProposals.length > 0) {
      col.appendChild(el('h3', 'section-heading', '待回應外交使節'));
      cardsData.pendingProposals.forEach(function (pr) {
        var row = el('div', 'exp-dip-card');
        if (pr.kind === 'PEACE') {
          row.appendChild(el('div', 'intel-summary', pr.fromName + '國遣使求和：' + (pr.termSummary || '單純停戰')));
          row.appendChild(el('div', 'dash-sub', '和約期限：停戰 ' + (pr.truceMonths || 24) + ' 月｜尚餘 ' + (pr.remainingMonths || 1) + ' 月回覆（逾期視同拒絕）'));
        } else {
          row.appendChild(el('div', 'intel-summary', pr.fromName + '國遣使：' + (pr.kind === 'CALL_ALLY' ? ('求援攻打' + pr.enemyName + '國') : '提議結盟')));
        }
        var acts = el('div', 'exp-mem-opts');
        var bYes = el('button', 'btn btn-primary exp-btn-sm', pr.kind === 'PEACE' ? '接受和約' : '答應');
        bYes.type = 'button';
        bYes.addEventListener('click', function () { onSelectCmd({ type: 'RESPOND_PROPOSAL', proposalId: pr.id, accept: true }, pr.kind === 'PEACE' ? '接受和約' : '答應外交提議'); });
        var bNo = el('button', 'btn btn-secondary exp-btn-sm', pr.kind === 'PEACE' ? '拒絕求和' : '婉拒');
        bNo.type = 'button';
        bNo.addEventListener('click', function () { onSelectCmd({ type: 'RESPOND_PROPOSAL', proposalId: pr.id, accept: false }, pr.kind === 'PEACE' ? '拒絕求和' : '婉拒外交提議'); });
        acts.appendChild(bYes);
        acts.appendChild(bNo);
        if (pr.kind === 'PEACE' || pr.kind === 'ALLIANCE') {
          var bNeg = el('button', 'btn btn-secondary exp-btn-sm', '進入談判');
          bNeg.type = 'button';
          bNeg.addEventListener('click', function () {
            var res = Game.Session.startNegotiation({ kind: pr.kind, proposalId: pr.id });
            if (res.ok && Game.UI.PanelNegotiation) { Game.UI.PanelNegotiation.openOverlay(); }
            onRerender();
          });
          acts.appendChild(bNeg);
        }
        row.appendChild(acts);
        col.appendChild(row);
      });
    }

    col.appendChild(el('h3', 'section-heading', '重點列國（鄰國・盟友・敵國，共 ' + cardsData.primary.length + ' 國）'));
    if (cardsData.primary.length === 0) {
      col.appendChild(el('div', 'seed-meta', '目前無鄰國、盟友或敵國。'));
    } else {
      cardsData.primary.forEach(function (c) { renderCountryCard(col, c, onSelectCmd, onRerender); });
    }

    if (cardsData.collapsed && cardsData.collapsed.length > 0) {
      var tog = el('button', 'exp-mode-btn', (_showDistant ? '▾ 收起遠方與不詳列國（' : '▸ 展開遠方與不詳列國（') + cardsData.collapsed.length + ' 國）');
      tog.type = 'button';
      tog.id = 'btn-toggle-distant-dip';
      tog.style.margin = '6px 0';
      tog.addEventListener('click', function () { _showDistant = !_showDistant; onRerender(); });
      col.appendChild(tog);
      if (_showDistant) {
        cardsData.collapsed.forEach(function (c) { renderCompactCountryCard(col, c, onSelectCmd, onRerender); });
      }
    }
  }

  Game.UI.PanelDiplomacyCards = {
    renderDiplomacyCards: renderDiplomacyCards,
    setShowDistant: function (v) { _showDistant = Boolean(v); }
  };
})(window.Game);
