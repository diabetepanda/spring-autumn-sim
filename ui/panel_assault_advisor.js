/**
 * ui/panel_assault_advisor.js
 * D-042 出兵勝算估計、建議兵力、推薦武將面板與點地圖敵城出兵小窗 UI（零動畫、零真相鍵）：
 * - 軍事面板即時顯示勝算區間、情報依據、建議兵力與前 3 位推薦武將（純公開資訊提醒）。
 * - 「以建議兵力出征」「改派推薦武將」按鈕只填欄位，絕不直接出兵。
 * - 點地圖敵城跳出小窗，「攻打此城」帶入目標／建議兵力／第一推薦武將並開啟 D-034 預覽（仍需確認）。
 */
(function (Game) {
  'use strict';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderMilitaryAdvisor(parent, advice, currentTroops, currentGenId, handlers) {
    if (!parent || !advice || !advice.estimate) { return; }
    var est = advice.estimate;
    var ta = advice.troopAdvice;
    var gens = advice.recommendedGenerals || [];

    var box = el('div', 'exp-assault-box');
    var head = el('div', 'exp-assault-head');
    head.appendChild(el('strong', '', '出兵勝算估計'));
    var badgeCls = !est.hasIntel ? 'exp-assault-badge is-unknown'
      : (est.winLow >= 0.7 ? 'exp-assault-badge is-high' : (est.winLow >= 0.4 ? 'exp-assault-badge is-mid' : 'exp-assault-badge is-low'));
    head.appendChild(el('span', badgeCls, est.winRangeText));
    box.appendChild(head);

    box.appendChild(el('div', 'dash-sub', '估計依據：' + est.basisText));

    if (ta) {
      var recLine = el('div', 'exp-assault-rec');
      recLine.appendChild(el('span', ta.canReachTarget ? 'exp-assault-rec-ok' : 'risk-note', ta.recommendText));
      box.appendChild(recLine);
    }

    var btnRow = el('div', 'exp-mem-opts');
    var btnTroops = el('button', 'btn exp-btn-sm ' + (ta && ta.recommendedCount ? 'btn-secondary' : 'btn-disabled-row'), '以建議兵力出征');
    btnTroops.type = 'button';
    btnTroops.id = 'btn-apply-rec-troops';
    btnTroops.disabled = !(ta && ta.recommendedCount);
    btnTroops.addEventListener('click', function () {
      if (ta && ta.recommendedCount && handlers && handlers.onApplyTroops) {
        handlers.onApplyTroops(ta.recommendedCount);
      }
    });
    btnRow.appendChild(btnTroops);

    var topGen = gens.length > 0 ? gens[0] : null;
    var btnGen = el('button', 'btn exp-btn-sm ' + (topGen ? 'btn-secondary' : 'btn-disabled-row'), '改派推薦武將');
    btnGen.type = 'button';
    btnGen.id = 'btn-apply-rec-general';
    btnGen.disabled = !topGen;
    btnGen.addEventListener('click', function () {
      if (topGen && handlers && handlers.onApplyGeneral) {
        handlers.onApplyGeneral(topGen.ministerId);
      }
    });
    btnRow.appendChild(btnGen);
    box.appendChild(btnRow);

    var notRec = advice.notRecommendedGenerals || [];
    function renderGenRow(container, g, idxLabel, isNotRec) {
      var row = el('div', 'exp-assault-gen-row' + (g.ministerId === currentGenId ? ' is-current' : '') + (isNotRec ? ' is-not-rec' : ''));
      var top = el('div', 'exp-assault-gen-top');
      var scoreTxt = typeof g.suitabilityScore === 'number' ? ('適任分 ' + g.suitabilityScore) : '';
      top.appendChild(el('span', 'exp-assault-gen-name', idxLabel + g.title + ' ' + g.name + '（' + g.publicImage + '・兵權 ' + g.assignedTroopPct + '%）'));
      if (scoreTxt) { top.appendChild(el('span', 'exp-dip-pill is-suit-score', scoreTxt)); }
      top.appendChild(el('span', 'exp-dip-pill', '勝算 ' + g.winRangeText));
      row.appendChild(top);
      if (Array.isArray(g.suitabilityFactors) && g.suitabilityFactors.length > 0) {
        row.appendChild(el('div', 'seed-meta', '適任明細：' + g.suitabilityFactors.map(function (f) { return f.text; }).join('｜')));
      }
      if (g.pros && g.pros.length > 0) {
        row.appendChild(el('div', 'exp-gen-pros', '長處：' + g.pros.join('；')));
      }
      if (g.cons && g.cons.length > 0) {
        row.appendChild(el('div', 'exp-gen-cons', '短處：' + g.cons.join('；')));
      }
      if (g.warnings && g.warnings.length > 0) {
        row.appendChild(el('div', 'risk-note', '提醒：' + g.warnings.join('；')));
      }
      row.addEventListener('click', function () {
        if (handlers && handlers.onApplyGeneral) { handlers.onApplyGeneral(g.ministerId); }
      });
      container.appendChild(row);
    }

    if (gens.length > 0) {
      box.appendChild(el('div', 'dash-label', '推薦武將（依本次出征適任分排序前 3 位，僅列無重大異動者）：'));
      if (advice.generalsTieNote) {
        box.appendChild(el('div', 'exp-assault-tie-note', advice.generalsTieNote));
      }
      var gList = el('div', 'exp-assault-gens');
      gens.forEach(function (g, idx) { renderGenRow(gList, g, (idx + 1) + '. ', false); });
      box.appendChild(gList);
    }
    if (notRec.length > 0) {
      var nrDet = el('details', 'exp-not-rec-box');
      nrDet.appendChild(el('summary', 'risk-note', '不建議出征（重大異動或過老，共 ' + notRec.length + ' 人）'));
      var nrList = el('div', 'exp-assault-gens');
      notRec.forEach(function (g) { renderGenRow(nrList, g, '[慎] ', true); });
      nrDet.appendChild(nrList);
      box.appendChild(nrDet);
    }

    parent.appendChild(box);
  }

  function renderMapCityPopup(parent, popup, handlers) {
    if (!parent || !popup) { return; }
    var card = el('div', 'exp-map-popup');
    card.id = 'map-city-popup';

    var head = el('div', 'exp-map-popup-head');
    head.appendChild(el('strong', '', popup.nodeName + '（' + popup.typeLabel + '）'));
    var closeBtn = el('button', 'exp-map-popup-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '關閉小窗');
    closeBtn.addEventListener('click', function () {
      if (handlers && handlers.onClose) { handlers.onClose(); }
    });
    head.appendChild(closeBtn);
    card.appendChild(head);

    card.appendChild(el('div', 'exp-map-popup-line', '擁有國：' + popup.ownerName + (popup.isMajor ? '國' : '（小邦）')));
    card.appendChild(el('div', 'exp-map-popup-line', '情報守軍：' + popup.garrisonText));

    if (!popup.isOwn) {
      card.appendChild(el('div', 'exp-map-popup-line', '估計勝算：' + popup.winRangeText));
      if (popup.recommendText) {
        card.appendChild(el('div', 'seed-meta', popup.recommendText + (popup.topGeneralLabel ? ('｜推薦主將：' + popup.topGeneralLabel) : '')));
      }
    }

    if (popup.canAttack) {
      var actRow = el('div', 'exp-map-popup-actions');
      var atkBtn = el('button', 'btn btn-primary exp-btn-sm', '攻打此城');
      atkBtn.type = 'button';
      atkBtn.id = 'btn-map-attack-city';
      atkBtn.addEventListener('click', function () {
        if (handlers && handlers.onAttack) { handlers.onAttack(popup); }
      });
      actRow.appendChild(atkBtn);
      card.appendChild(actRow);
    } else if (popup.cannotAttackReason) {
      card.appendChild(el('div', 'seed-meta', popup.cannotAttackReason));
    }

    parent.appendChild(card);
  }

  Game.UI.PanelAssaultAdvisor = {
    renderMilitaryAdvisor: renderMilitaryAdvisor,
    renderMapCityPopup: renderMapCityPopup
  };
})(window.Game);
