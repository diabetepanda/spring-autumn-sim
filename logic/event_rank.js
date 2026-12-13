/**
 * logic/event_rank.js
 * D-035 本月要事排序（純函式，置頂前 3 件）與標題精簡（硬上限 ≤ 24 中文字，裁定 9）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function truncateHeadline(raw, maxChars) {
    var s = String(raw || '').replace(/\s+/g, '');
    var limit = typeof maxChars === 'number' && maxChars > 1 ? maxChars : 24;
    if (s.length <= limit) { return s; }
    return s.slice(0, limit - 1) + '…';
  }

  function formatIntelHeadline(it, maxChars) {
    var cn = (it.countryName || it.countryId || '') + '國';
    var cn2 = it.secondaryCountryName ? (it.secondaryCountryName + '國') : '';
    var nd = it.nodeName ? ('「' + it.nodeName + '」') : '';
    var map = {
      WAR_DECLARED: cn + '向' + (cn2 || '鄰邦') + '宣戰',
      CITY_CAPTURED: cn + '攻克' + (nd || '城邑'),
      BATTLE_RESULT: cn + '與' + (cn2 || '敵') + '交戰',
      PEACE_SIGNED: cn + '與' + (cn2 || '鄰邦') + '議和停戰',
      ALLIANCE_FORMED: cn + '與' + (cn2 || '鄰邦') + '締結盟約',
      ALLIANCE_EXPIRED: cn + '與' + (cn2 || '鄰邦') + '盟約期滿',
      COUNTRY_ELIMINATED: cn + '社稷傾覆滅亡',
      RULER_DEATH: cn + '國君辭世嗣位',
      REBELLION: cn + '爆發朝堂叛變',
      FAMINE: cn + '發生糧荒民飢',
      FLOOD: cn + '境內發生水患',
      DROUGHT: cn + '境內發生旱災',
      PLAGUE: cn + '境內發生時疫',
      HARVEST_BUMPER: cn + '秋收大豐',
      HARVEST_POOR: cn + '秋收歉薄'
    };
    var base = map[it.eventType] || it.summary || '天下傳報';
    return truncateHeadline(base, maxChars);
  }

  /**
   * 純函式：計算單一要事項之分數並依「分數降序 → absMonth 降序 → id 升序」排序，切出前 3 件。
   */
  function rankMonthlyHighlights(items, EC) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var weights = c.EVENT_TYPE_WEIGHTS;
    var scored = (items || []).map(function (it) {
      var base = typeof weights[it.rankType] === 'number' ? weights[it.rankType] : 30;
      var scopeB = it.scope === 'player' ? c.EVENT_SCOPE_PLAYER_BONUS
        : (it.scope === 'known' ? c.EVENT_SCOPE_KNOWN_BONUS : 0);
      var sevB = it.levelLabel === '重大' ? c.EVENT_SEV_MAJOR_BONUS
        : (it.levelLabel === '顯著' ? c.EVENT_SEV_MEDIUM_BONUS : 0);
      if (it.rankType === 'NEW_MEMORIAL' && typeof it.remainingMonths === 'number' && it.remainingMonths <= 1) {
        sevB += c.EVENT_MEMORIAL_URGENT_BONUS;
      }
      var urgB = it.needsDecision ? c.EVENT_DECISION_URGENCY_BONUS : 0;
      var score = base + scopeB + sevB + urgB;
      return {
        id: String(it.id || ''),
        rankType: it.rankType,
        badge: it.badge || '事件',
        headline: truncateHeadline(it.headline, c.HEADLINE_MAX_CHARS),
        detail: String(it.detail || it.headline || ''),
        source: it.source || '朝廷',
        asOf: it.asOf || null,
        absMonth: typeof it.absMonth === 'number' ? it.absMonth : 0,
        actionTab: it.actionTab || null,
        actionTargetId: it.actionTargetId || null,
        score: score
      };
    });

    scored.sort(function (a, b) {
      if (b.score !== a.score) { return b.score - a.score; }
      if (b.absMonth !== a.absMonth) { return b.absMonth - a.absMonth; }
      return compareIds(a.id, b.id);
    });

    var topN = c.TOP_HIGHLIGHTS_COUNT || 3;
    return {
      top3: scored.slice(0, topN),
      collapsed: scored.slice(topN),
      all: scored
    };
  }

  function collectPlayerHighlightsView(world, state, playerCountryId, EC) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    if (!world || !state) { return { top3: [], collapsed: [], totalCount: 0 }; }
    var Cal = Game.Turn._calendar;
    var B = Game.Balance.DEFAULT_CONST;
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var knownAllies = (state.perception && state.perception.knownRelations && state.perception.knownRelations.allyIds) || [];
    var knownEnemies = (state.perception && state.perception.knownRelations && state.perception.knownRelations.enemyIds) || [];
    var items = [];
    var i;

    // 1. 待批奏章
    var actMems = (state.memorials && Array.isArray(state.memorials.active)) ? state.memorials.active : [];
    for (i = 0; i < actMems.length; i += 1) {
      var m = actMems[i];
      var rem = Math.max(1, m.deadlineAbsMonth - state.absMonth);
      items.push({
        id: 'HL_' + m.id,
        rankType: 'NEW_MEMORIAL',
        badge: '急奏',
        scope: 'player',
        levelLabel: rem <= 1 ? '重大' : '顯著',
        remainingMonths: rem,
        needsDecision: true,
        headline: truncateHeadline(m.proposerTitle + m.proposerName + '：' + m.title, c.HEADLINE_MAX_CHARS),
        detail: m.summary + '（餘 ' + rem + ' 月期限）',
        source: '奏章',
        asOf: { year: m.createdYear, month: m.createdMonth },
        absMonth: m.createdAbsMonth,
        actionTab: 'court',
        actionTargetId: m.id
      });
    }

    // 2. 奏章延遲後果與逾期通知（近 3 月）
    var notices = (state.memorials && Array.isArray(state.memorials.recentNotices)) ? state.memorials.recentNotices : [];
    for (i = notices.length - 1; i >= 0; i -= 1) {
      var n = notices[i];
      if (settledAbs - n.absMonth > 2) { continue; }
      var isMilNotice = n.kind === 'ARMY_FALLBACK_RETURN' || n.kind === 'SIEGE_HEAVY_LOSS';
      var isCoalNotice = n.kind === 'COALITION_EVENT' || n.kind === 'COALITION_BETRAY' || n.kind === 'COALITION_DELAY';
      items.push({
        id: 'HL_' + n.id,
        rankType: isMilNotice ? 'BATTLE_REPORT' : (isCoalNotice ? 'ALLY_CALL' : (n.kind === 'MEMORIAL_EXPIRED' ? 'MEMORIAL_EXPIRED' : 'MEMORIAL_DELAYED')),
        badge: isMilNotice ? '軍報' : (isCoalNotice ? '合縱' : (n.kind === 'MEMORIAL_EXPIRED' ? '逾期' : '政務')),
        scope: 'player',
        levelLabel: (n.kind === 'SIEGE_HEAVY_LOSS' || n.kind === 'COALITION_BETRAY') ? '重大' : '顯著',
        needsDecision: n.kind === 'SIEGE_HEAVY_LOSS',
        headline: truncateHeadline(n.title, c.HEADLINE_MAX_CHARS),
        detail: n.detail,
        source: isMilNotice ? '前線軍報' : (isCoalNotice ? '聯軍使報' : '朝廷'),
        asOf: { year: n.year, month: n.month },
        absMonth: n.absMonth,
        actionTab: isMilNotice ? 'military' : (isCoalNotice ? 'diplomacy' : 'court'),
        actionTargetId: null
      });
    }

    // 2.5 4B-1.5 B-5b：斥候來犯急報（純讀 state.perception.enemyScoutReports，不進 truthEvents）
    var scoutReps = (state.perception && Array.isArray(state.perception.enemyScoutReports))
      ? state.perception.enemyScoutReports : [];
    for (i = scoutReps.length - 1; i >= 0; i -= 1) {
      var sr = scoutReps[i];
      if (!sr || sr.expiresAbsMonth < settledAbs) { continue; }
      items.push({
        id: 'HL_' + sr.reportId,
        rankType: 'SCOUT_INCOMING_WARNING',
        badge: '斥候',
        scope: 'player',
        levelLabel: '重大',
        needsDecision: true,
        headline: truncateHeadline(sr.headline, c.HEADLINE_MAX_CHARS),
        detail: sr.summary,
        source: '邊境斥候',
        asOf: { year: sr.spottedYear, month: sr.spottedMonth },
        absMonth: sr.arrivedAbsMonth,
        actionTab: 'military',
        actionTargetId: sr.targetNodeId
      });
    }

    // 2.6 4B-1.5 C-1/C-3/C-6：敵國求和待覆、破城戰後結算卡、近期戰役戰報
    var props = (state.war && Array.isArray(state.war.proposals)) ? state.war.proposals : [];
    for (i = 0; i < props.length; i += 1) {
      var pr = props[i];
      if (!pr || pr.status !== 'pending' || pr.toCountryId !== playerCountryId || pr.kind !== 'PEACE') { continue; }
      var fNm = Game.War && Game.War._util ? Game.War._util.nameOf(world, state, pr.fromCountryId) : pr.fromCountryId;
      var remP = Math.max(1, (pr.expireAbsMonth || state.absMonth) - state.absMonth);
      items.push({
        id: 'HL_PEACE_' + pr.id,
        rankType: 'ALLY_CALL',
        badge: '和使',
        scope: 'player',
        levelLabel: '重大',
        needsDecision: true,
        headline: truncateHeadline(fNm + '國遣使求和（' + (pr.termSummary || '單純停戰') + '）', c.HEADLINE_MAX_CHARS),
        detail: fNm + '國遣使求和，條件：' + (pr.termSummary || '單純停戰') + '，和約期限 ' + (pr.truceMonths || 24) + ' 月（尚餘 ' + remP + ' 月回覆，逾期視同拒絕）。',
        source: '外交使節',
        asOf: Cal.fromAbsMonth(pr.createdAbsMonth || settledAbs, B),
        absMonth: pr.createdAbsMonth || settledAbs,
        actionTab: 'diplomacy',
        actionTargetId: pr.id
      });
    }
    var loots = (state.war && Array.isArray(state.war.pendingLootCards)) ? state.war.pendingLootCards : [];
    for (i = 0; i < loots.length; i += 1) {
      var lc = loots[i];
      if (!lc || lc.status !== 'pending') { continue; }
      items.push({
        id: 'HL_' + lc.id,
        rankType: 'CITY_CAPTURED',
        badge: '結算',
        scope: 'player',
        levelLabel: '重大',
        needsDecision: true,
        headline: truncateHeadline('破城結算：處置「' + lc.nodeName + '」戰利', c.HEADLINE_MAX_CHARS),
        detail: '已攻克「' + lc.nodeName + '」，請至軍事分頁擇定「安撫」或「劫掠」處置戰利品。',
        source: '前線軍報',
        asOf: { year: lc.year, month: lc.month },
        absMonth: lc.absMonth,
        actionTab: 'military',
        actionTargetId: lc.id
      });
    }
    var wSums = (state.perception && Array.isArray(state.perception.warSummaries)) ? state.perception.warSummaries : [];
    for (i = wSums.length - 1; i >= 0; i -= 1) {
      var ws = wSums[i];
      if (!ws || (settledAbs - (ws.endAbsMonth || 0)) > 2) { continue; }
      items.push({
        id: 'HL_' + ws.id,
        rankType: 'PEACE_SIGNED',
        badge: '戰報',
        scope: 'player',
        levelLabel: '顯著',
        needsDecision: false,
        headline: truncateHeadline('戰役總結：與' + ws.enemyName + '國' + ws.endLabel, c.HEADLINE_MAX_CHARS),
        detail: ws.summaryText,
        source: '太史戰錄',
        asOf: { year: ws.endYear, month: ws.endMonth },
        absMonth: ws.endAbsMonth || settledAbs,
        actionTab: 'military',
        actionTargetId: ws.id
      });
    }

    var cRumors = (state.perception && Array.isArray(state.perception.coalitionRumors)) ? state.perception.coalitionRumors : [];
    for (i = cRumors.length - 1; i >= 0; i -= 1) {
      var cr = cRumors[i];
      if (!cr || cr.expiresAbsMonth < settledAbs) { continue; }
      items.push({
        id: 'HL_' + cr.rumorId,
        rankType: 'COURT_SIGN_WARNING',
        badge: '耳目',
        scope: 'player',
        levelLabel: '顯著',
        needsDecision: false,
        headline: truncateHeadline(cr.headline, c.HEADLINE_MAX_CHARS),
        detail: cr.summary,
        source: '外交耳目',
        asOf: { year: cr.year, month: cr.month },
        absMonth: cr.absMonth,
        actionTab: 'diplomacy',
        actionTargetId: cr.countryAId
      });
    }

    if (Game.Pressure && Game.Pressure._view && Game.Pressure._view.appendPressureHighlights) {
      Game.Pressure._view.appendPressureHighlights(items, world, state, playerCountryId, c);
    }
    if (Game.Summit && Game.Summit._view && Game.Summit._view.appendSummitHighlights) {
      Game.Summit._view.appendSummitHighlights(items, world, state, playerCountryId, c);
    }
    if (Game.CourtDebate && Game.CourtDebate._resolve && Game.CourtDebate._resolve.appendDebateHighlights) {
      Game.CourtDebate._resolve.appendDebateHighlights(items, world, state, playerCountryId, c);
    }

    // 3. 已抵達本國朝廷異動徵兆（近 2 月）
    var signs = (state.court && Array.isArray(state.court.signs)) ? state.court.signs : [];
    for (i = signs.length - 1; i >= 0; i -= 1) {
      var sg = signs[i];
      if (sg.countryId !== playerCountryId || sg.arriveAbsMonth > settledAbs) { continue; }
      if (settledAbs - sg.arriveAbsMonth > 1) { continue; }
      items.push({
        id: 'HL_' + sg.signId,
        rankType: 'COURT_SIGN_WARNING',
        badge: '異動',
        scope: 'player',
        levelLabel: '顯著',
        needsDecision: false,
        headline: truncateHeadline(sg.summary, c.HEADLINE_MAX_CHARS),
        detail: sg.summary + '（來源：' + sg.source + '）',
        source: sg.source,
        asOf: { year: sg.year, month: sg.month },
        absMonth: sg.arriveAbsMonth,
        actionTab: 'court',
        actionTargetId: sg.ministerId
      });
    }

    // 4. 已抵達之傳報情報（最近 20 筆）
    var intel = (state.perception && Array.isArray(state.perception.intel)) ? state.perception.intel : [];
    var startI = Math.max(0, intel.length - 20);
    for (i = intel.length - 1; i >= startI; i -= 1) {
      var it = intel[i];
      var isOwn = it.countryId === playerCountryId || it.secondaryCountryId === playerCountryId;
      var isKnown = knownAllies.indexOf(it.countryId) !== -1 || knownEnemies.indexOf(it.countryId) !== -1 ||
        knownAllies.indexOf(it.secondaryCountryId) !== -1 || knownEnemies.indexOf(it.secondaryCountryId) !== -1;
      var arrAbs = Cal.toAbsMonth(it.arrivedAt.year, it.arrivedAt.month, B);
      var rType = it.eventType;
      if (!c.EVENT_TYPE_WEIGHTS[rType]) {
        rType = (it.eventType === 'FLOOD' || it.eventType === 'DROUGHT' || it.eventType === 'PLAGUE') ? 'SEVERE_DISASTER' : 'DISPATCH_FOREIGN';
      }
      if (!isOwn && rType !== 'WAR_DECLARED' && rType !== 'CITY_CAPTURED' && rType !== 'RULER_DEATH' && rType !== 'COUNTRY_ELIMINATED') {
        rType = 'DISPATCH_FOREIGN';
      }
      items.push({
        id: 'HL_' + it.intelId,
        rankType: rType,
        badge: isOwn ? '本國' : '傳報',
        scope: isOwn ? 'player' : (isKnown ? 'known' : 'other'),
        levelLabel: it.levelLabel || '輕微',
        needsDecision: false,
        headline: formatIntelHeadline(it, c.HEADLINE_MAX_CHARS),
        detail: it.summary + '（時點：第' + it.asOf.year + '年' + it.asOf.month + '月｜抵達：第' + it.arrivedAt.year + '年' + it.arrivedAt.month + '月）',
        source: it.source,
        asOf: it.asOf,
        absMonth: arrAbs,
        actionTab: isOwn ? 'city' : 'relations',
        actionTargetId: it.countryId
      });
    }

    var ranked = rankMonthlyHighlights(items, c);
    return {
      top3: ranked.top3,
      collapsed: ranked.collapsed,
      totalCount: ranked.all.length
    };
  }

  Game.Exp4ap._events = {
    truncateHeadline: truncateHeadline,
    rankMonthlyHighlights: rankMonthlyHighlights,
    collectPlayerHighlightsView: collectPlayerHighlightsView
  };
  Game.Exp4ap.rankMonthlyHighlights = rankMonthlyHighlights;
})(window.Game);
