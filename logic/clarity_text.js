/**
 * logic/clarity_text.js
 * D-045 兵力上限拆解、D-046 效果白話（只改顯示文字，不改結算）、D-048 他國城池資訊列。
 * 上限公式與 logic/war_domestic.js 相同：Math.floor(戶口 × MAX_TROOPS_PER_POP)，沒有兵營項。
 * 收成估算沿用 logic/turn_food_pop.js 的倍率差；人口與邊防沿用 logic/memorial_engine.js 的加值。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function C() { return Game.Clarity.DEFAULT_CONST; }
  function W() { return Game.War.DEFAULT_CONST; }
  function T() { return Game.Turn.DEFAULT_CONST; }

  function formatComma(n) {
    var v = Math.round(Number(n) || 0);
    var sign = v < 0 ? '-' : '';
    var s = String(Math.abs(v));
    return sign + s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function fill(tpl, map) {
    return String(tpl).replace(/\{(\w+)\}/g, function (_, k) {
      return map[k] === undefined || map[k] === null ? '' : String(map[k]);
    });
  }

  function pctText(rate) {
    var n = Math.round(Math.abs(rate) * 1000) / 10;
    if (Math.abs(n - Math.round(n)) < 0.05) { return String(Math.round(n)); }
    return String(n);
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /**
   * 兵力上限拆解。cap 與各項 amount 之和必須相等。
   * 資料來源：呼叫端傳入的戶口（玩家帳面或本城戶口）與 War.MAX_TROOPS_PER_POP。
   */
  function explainTroopCap(households, perPop) {
    var pop = Math.max(0, Math.round(Number(households) || 0));
    var rate = Number(perPop);
    if (!isFinite(rate) || rate < 0) { rate = 0; }
    var cap = Math.floor(pop * rate);
    var item = {
      key: 'households',
      label: '戶口',
      amount: cap,
      text: '戶口 ' + formatComma(pop) + ' × 每口可養 ' + rate + ' = ' + formatComma(cap)
    };
    return {
      cap: cap,
      items: [item],
      sum: cap,
      text: formatCapText([item], cap)
    };
  }

  /** 只有一項時不寫合計；兩項以上才在句尾加「合計」。 */
  function formatCapText(items, cap) {
    var list = items || [];
    var body = list.map(function (it) { return it.text; }).join('；');
    if (list.length <= 1) { return body; }
    return body + '；合計 ' + formatComma(cap);
  }

  function playerCountry(state, cid) {
    return state && state.countries ? state.countries[cid] : null;
  }

  /** 本年若再增加 addRate 收成倍率，秋收實際多（或少）的石數。不讀他國、不含尚未發生的天災。 */
  function harvestMarginal(state, cid, addRate) {
    var cd = playerCountry(state, cid);
    var w = W();
    var t = T();
    var yieldNow = cd && typeof cd.foodYield === 'number' ? cd.foodYield : 0;
    var cur = cd && cd.pendingHarvestBonus ? cd.pendingHarvestBonus : 0;
    var pen = cd && cd.pendingHarvestPenalty ? cd.pendingHarvestPenalty : 0;
    var cap = w.ENCOURAGE_FARM_BONUS_CAP;
    var nextBonus = Math.min(cap, cur + (addRate > 0 ? addRate : 0));
    var applied = addRate > 0 ? (nextBonus - cur) : Math.min(pen + Math.abs(addRate), 1) - pen;
    if (addRate < 0) {
      var nextPen = Math.min(1, pen + Math.abs(addRate));
      applied = nextPen - pen;
      var beforeN = clamp(1 + cur - pen, t.HARVEST_MOD_MIN, t.HARVEST_MOD_MAX);
      var afterN = clamp(1 + cur - nextPen, t.HARVEST_MOD_MIN, t.HARVEST_MOD_MAX);
      return {
        appliedRate: applied,
        amount: Math.round(yieldNow * beforeN) - Math.round(yieldNow * afterN),
        capped: false
      };
    }
    var before = clamp(1 + cur - pen, t.HARVEST_MOD_MIN, t.HARVEST_MOD_MAX);
    var after = clamp(1 + nextBonus - pen, t.HARVEST_MOD_MIN, t.HARVEST_MOD_MAX);
    return {
      appliedRate: applied,
      amount: Math.round(yieldNow * after) - Math.round(yieldNow * before),
      capped: addRate > 0 && applied + 1e-9 < addRate
    };
  }

  function harvestPlain(state, cid, addRate) {
    var m = harvestMarginal(state, cid, addRate);
    var c = C();
    if (addRate > 0 && m.amount <= 0 && m.capped) {
      return { text: c.COPY_HARVEST_CAPPED, amount: 0, appliedRate: m.appliedRate, nominalPct: pctText(addRate) };
    }
    var tpl = addRate < 0 ? c.COPY_HARVEST_PENALTY : c.COPY_HARVEST_BONUS;
    var shown = m.capped ? m.appliedRate : addRate;
    return {
      text: fill(tpl, { pct: pctText(shown), amount: formatComma(m.amount) }),
      amount: m.amount,
      appliedRate: m.appliedRate,
      nominalPct: pctText(addRate)
    };
  }

  function popPlain(state, cid, rate) {
    var cd = playerCountry(state, cid);
    var pop = cd && typeof cd.population === 'number' ? cd.population : 0;
    var people = Math.max(1, Math.round(pop * rate));
    if (pop <= 0) { people = 0; }
    return {
      text: fill(C().COPY_POP_PCT, { pct: pctText(rate), amount: formatComma(people) }),
      amount: people
    };
  }

  function borderPlain(state, cid, bonus) {
    var w = W();
    var owned = (Game.War._util && state) ? Game.War._util.ownedNodes(state, cid) : [];
    var nid = owned.length ? owned[owned.length - 1] : null;
    var cur = (nid && state.war && state.war.nodeDefenses && typeof state.war.nodeDefenses[nid] === 'number')
      ? state.war.nodeDefenses[nid] : 1;
    var next = Math.min(w.NODE_DEFENSE_MAX, Number((cur + bonus).toFixed(2)));
    var gain = Number((next - cur).toFixed(2));
    return {
      text: fill(C().COPY_BORDER_DEFENSE, { raw: gain, before: cur.toFixed(2), after: next.toFixed(2) }),
      amount: gain,
      before: cur,
      after: next
    };
  }

  function fortifyPlain(state, nodeId, bonus) {
    var w = W();
    var cur = (state && state.war && state.war.nodeDefenses && typeof state.war.nodeDefenses[nodeId] === 'number')
      ? state.war.nodeDefenses[nodeId] : 1;
    var next = Math.min(w.NODE_DEFENSE_MAX, Number((cur + bonus).toFixed(2)));
    var gain = Number((next - cur).toFixed(2));
    return {
      text: fill(C().COPY_FORTIFY, { raw: gain, before: cur.toFixed(2), after: next.toFixed(2) }),
      amount: gain,
      before: cur,
      after: next
    };
  }

  /** 只解釋延遲效果的公開 spec，不讀 secretDelayedSpec。 */
  function augmentDelayedHint(state, cid, delayed, hint) {
    var spec = delayed && delayed.spec ? delayed.spec : null;
    var base = hint || '';
    if (!spec) { return base; }
    var extra = [];
    if (spec.harvestBonus) { extra.push(harvestPlain(state, cid, spec.harvestBonus).text); }
    if (spec.popPct) { extra.push(popPlain(state, cid, spec.popPct).text); }
    if (spec.borderDefense) { extra.push(borderPlain(state, cid, spec.borderDefense).text); }
    if (!extra.length) { return base; }
    return base ? (base + ' ' + extra.join(' ')) : extra.join(' ');
  }

  /**
   * 他國城池資訊列。
   * 糧感知值來自 countrySnapshots（已抵達傳報）；守軍來自 nodeIntel。
   * 遊戲沒有他國稅收的感知數字：有糧情時「稅／糧」顯示該感知文句，否則在完全無情報時才寫不詳。
   */
  function composeForeignLine(v) {
    var head = '【他國城池】' + (v.ownerName || '') + (v.isMajor ? '國' : '（小邦）') + ' · ' +
      (v.name || '') + '（' + (v.typeLabel || '城邑') + '）';
    var noIntel = !v.hasNodeIntel && !v.hasFoodIntel;
    var taxFood;
    if (noIntel) { taxFood = '稅／糧：不詳'; }
    else if (v.hasFoodIntel) { taxFood = '稅／糧：' + v.foodPerceivedText; }
    else { taxFood = '稅／糧：無歲計傳報'; }
    var gar = v.garrisonIntelText || '不詳';
    var line = head + '｜' + taxFood + '｜' + gar;
    if (noIntel) { line += '｜情報：遠邦虛實不詳（尚無傳報抵達）'; }
    return line;
  }

  Game.ClarityText = {
    formatComma: formatComma,
    explainTroopCap: explainTroopCap,
    formatCapText: formatCapText,
    harvestMarginal: harvestMarginal,
    harvestPlain: harvestPlain,
    popPlain: popPlain,
    borderPlain: borderPlain,
    fortifyPlain: fortifyPlain,
    augmentDelayedHint: augmentDelayedHint,
    composeForeignLine: composeForeignLine
  };
})(window.Game);
