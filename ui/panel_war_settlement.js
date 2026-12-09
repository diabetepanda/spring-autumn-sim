/**
 * ui/panel_war_settlement.js
 * 4B-1.5 C-3（D-059 破城戰後結算卡：安撫 vs 劫掠）與 C-6（戰役戰報總結）UI 元件。
 * 純繪製、零邏輯計算、零真相鍵。
 */
(function (Game) {
  'use strict';

  function el(tag, cls, txt) {
    var d = document.createElement(tag);
    if (cls) { d.className = cls; }
    if (txt !== undefined && txt !== null) { d.textContent = txt; }
    return d;
  }

  function renderPendingLootCards(parent, cards, onSelectCmd) {
    if (!parent || !Array.isArray(cards) || cards.length === 0) { return; }
    var wrap = el('div', 'exp-loot-section');
    wrap.appendChild(el('h3', 'section-heading', '破城戰後結算（待決 ' + cards.length + ' 城）'));
    cards.forEach(function (c) {
      var box = el('div', 'exp-dip-card exp-loot-card');
      box.appendChild(el('div', 'intel-summary', '攻克「' + c.nodeName + '」（原屬' + c.defenderName + '，第 ' + c.year + ' 年 ' + c.month + ' 月）'));
      var p = c.pacifyView || { lootFood: 0, lootGold: 0, lootCaptives: 0 };
      var k = c.plunderView || { lootFood: 0, lootGold: 0, lootCaptives: 0 };
      box.appendChild(el('div', 'dash-sub',
        '【安撫】奪糧 +' + p.lootFood + '｜錢財 +' + p.lootGold + '｜收編降兵 +' + p.lootCaptives + '｜民心穩定（+' + (c.pacifyOrderDelta || 2) + '）'));
      box.appendChild(el('div', 'risk-note',
        '【劫掠】奪糧 +' + k.lootFood + '｜錢財 +' + k.lootGold + '｜收編降兵 +' + k.lootCaptives + '｜民心大降（' + (c.plunderOrderDelta || -12) + '）、治安與戶口受損'));
      var acts = el('div', 'exp-mem-opts');
      var bPac = el('button', 'btn btn-primary exp-btn-sm', '安撫接收');
      bPac.type = 'button';
      bPac.addEventListener('click', function () {
        onSelectCmd({ type: 'RESOLVE_BATTLE_LOOT', cardId: c.id, mode: 'pacify' }, '安撫「' + c.nodeName + '」');
      });
      var bPlu = el('button', 'btn btn-secondary exp-btn-sm', '縱兵劫掠');
      bPlu.type = 'button';
      bPlu.addEventListener('click', function () {
        onSelectCmd({ type: 'RESOLVE_BATTLE_LOOT', cardId: c.id, mode: 'plunder' }, '劫掠「' + c.nodeName + '」');
      });
      acts.appendChild(bPac);
      acts.appendChild(bPlu);
      box.appendChild(acts);
      wrap.appendChild(box);
    });
    parent.appendChild(wrap);
  }

  function renderWarSummaries(parent, summaries) {
    if (!parent || !Array.isArray(summaries) || summaries.length === 0) { return; }
    var det = el('details', 'exp-war-summary-box');
    det.open = true;
    det.appendChild(el('summary', 'section-heading', '近期戰役戰報總結（共 ' + summaries.length + ' 場）'));
    summaries.slice(0, 5).forEach(function (ws) {
      var card = el('div', 'exp-dip-card');
      card.appendChild(el('div', 'intel-summary', '與' + ws.enemyName + '國之役（' + ws.endLabel + '｜歷時 ' + ws.durationMonths + ' 月）'));
      var gainedTxt = (ws.citiesGained && ws.citiesGained.length) ? ws.citiesGained.join('、') : '無';
      var lostTxt = (ws.citiesLost && ws.citiesLost.length) ? ws.citiesLost.join('、') : '無';
      card.appendChild(el('div', 'dash-sub', '得城：' + gainedTxt + '｜失城：' + lostTxt));
      card.appendChild(el('div', 'dash-sub', '兵力損耗：我方約 ' + ws.ownCasualties + ' 人｜敵方約 ' + ws.enemyCasualtiesEst + ' 人'));
      card.appendChild(el('div', 'dash-sub', '戰利品：糧 +' + ws.lootFood + '｜金 +' + ws.lootGold + '｜收編降兵 +' + ws.lootCaptives));
      if (ws.note) {
        card.appendChild(el('div', 'seed-meta', '終戰條件：' + ws.note));
      }
      det.appendChild(card);
    });
    parent.appendChild(det);
  }

  Game.UI.PanelWarSettlement = {
    renderPendingLootCards: renderPendingLootCards,
    renderWarSummaries: renderWarSummaries
  };
})(window.Game);
