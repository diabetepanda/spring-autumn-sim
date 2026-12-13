/**
 * logic/pressure_view.js
 * 4B-4 純感知壓迫感視圖、地圖屯兵投影與本月要事匯入（零真相鍵、零 DOM）。
 */
(function (Game) {
  'use strict';

  function PC() { return Game.Pressure.DEFAULT_CONST; }

  function buildPressureView(world, state, playerCid) {
    if (!state) { return null; }
    var pc = PC();
    var diff = (state.difficulty && pc.DIFFICULTY_LABELS[state.difficulty]) ? state.difficulty : pc.DEFAULT_DIFFICULTY;
    var massings = (state.perception && Array.isArray(state.perception.massingWarnings))
      ? state.perception.massingWarnings.slice() : [];
    var ultimatums = (state.perception && Array.isArray(state.perception.ultimatums))
      ? state.perception.ultimatums.map(function (ul) {
          return {
            id: ul.id,
            fromCountryId: ul.fromCountryId,
            fromName: ul.fromName,
            color: ul.color,
            targetNodeId: ul.targetNodeId,
            targetNodeName: ul.targetNodeName,
            termSummary: ul.termSummary,
            openingQuote: ul.openingQuote,
            remainingMonths: Math.max(1, (ul.expireAbsMonth || state.absMonth) - (state.absMonth || 1)),
            status: ul.status
          };
        }) : [];

    var pr = state.war && state.war.pressure ? state.war.pressure : null;
    var u = Game.War._util;
    var hostages = pr && Array.isArray(pr.hostages) ? pr.hostages.filter(function (h) {
      return h.active && (h.fromCountryId === playerCid || h.toCountryId === playerCid);
    }).map(function (h) {
      return {
        id: h.id,
        fromName: u.nameOf(world, state, h.fromCountryId),
        toName: u.nameOf(world, state, h.toCountryId),
        remainingMonths: Math.max(1, h.expireAbsMonth - (state.absMonth || 1))
      };
    }) : [];
    var vassals = pr && Array.isArray(pr.vassals) ? pr.vassals.filter(function (v) {
      return v.active && (v.vassalCid === playerCid || v.suzerainCid === playerCid);
    }).map(function (v) {
      return {
        id: v.id,
        vassalName: u.nameOf(world, state, v.vassalCid),
        suzerainName: u.nameOf(world, state, v.suzerainCid),
        isPlayerVassal: v.vassalCid === playerCid,
        remainingMonths: Math.max(1, v.expireAbsMonth - (state.absMonth || 1))
      };
    }) : [];

    return {
      difficulty: diff,
      difficultyLabel: pc.DIFFICULTY_LABELS[diff],
      difficultyDesc: pc.DIFFICULTY_DESCS[diff],
      massingWarnings: massings,
      ultimatums: ultimatums,
      hostages: hostages,
      vassals: vassals
    };
  }

  /** 純感知地圖屯兵投影：僅讀 state.perception.massingWarnings，零 S7 真相鍵 */
  function projectMassingWarningsForMap(state, nodeById) {
    var list = (state && state.perception && Array.isArray(state.perception.massingWarnings))
      ? state.perception.massingWarnings : [];
    var out = [];
    var i;
    for (i = 0; i < list.length; i += 1) {
      var w = list[i];
      var bn = nodeById[w.borderNodeId];
      var tn = nodeById[w.targetNodeId];
      if (!bn || !tn) { continue; }
      out.push({
        warningId: w.warningId,
        aggressorId: w.aggressorId,
        aggressorName: w.aggressorName,
        color: w.color || '#b45309',
        borderNodeId: w.borderNodeId,
        borderNodeName: w.borderNodeName,
        targetNodeId: w.targetNodeId,
        targetNodeName: w.targetNodeName,
        estWanText: w.estWanText,
        mapBadgeText: '屯兵：' + w.aggressorName + w.estWanText,
        x: bn.x,
        y: bn.y,
        targetX: tn.x,
        targetY: tn.y
      });
    }
    return out;
  }

  /** 匯入屯兵預警、勒索使者與進行中談判至本月要事 */
  function appendPressureHighlights(items, world, state, playerCid, EC) {
    if (!state || !EC) { return; }
    var Cal = Game.Turn._calendar;
    var B = Game.Balance.DEFAULT_CONST;
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var trunc = Game.Exp4ap._events.truncateHeadline;
    var maxC = EC.HEADLINE_MAX_CHARS || 24;

    var neg = state.war && state.war.negotiation && state.war.negotiation.active;
    if (neg && neg.status === 'active') {
      var oppId = neg.fromCountryId === playerCid ? neg.toCountryId : neg.fromCountryId;
      var oppName = Game.War._util.nameOf(world, state, oppId);
      items.push({
        id: 'HL_NEG_' + neg.id,
        rankType: 'ALLY_CALL',
        badge: '談判',
        scope: 'player',
        levelLabel: '重大',
        needsDecision: true,
        headline: trunc('與' + oppName + '國使臣談判第' + neg.round + '回合', maxC),
        detail: '正在與' + oppName + '國進行談判（條款：' + neg.termSummary + '），請立即回話。',
        source: '外交通使',
        asOf: Cal.fromAbsMonth(settledAbs, B),
        absMonth: settledAbs,
        actionTab: 'diplomacy',
        actionTargetId: neg.id
      });
    }

    var ults = (state.perception && Array.isArray(state.perception.ultimatums)) ? state.perception.ultimatums : [];
    ults.forEach(function (ul) {
      if (ul.status !== 'pending' && ul.status !== 'negotiating') { return; }
      var rem = Math.max(1, (ul.expireAbsMonth || state.absMonth) - (state.absMonth || 1));
      items.push({
        id: 'HL_ULT_' + ul.id,
        rankType: 'ALLY_CALL',
        badge: '勒索',
        scope: 'player',
        levelLabel: '重大',
        needsDecision: true,
        headline: trunc(ul.fromName + '國使者勒索：' + ul.termSummary, maxC),
        detail: ul.fromName + '國遣使勒索（' + ul.termSummary + '），餘 ' + rem + ' 月期限：' + ul.openingQuote,
        source: '強敵使節',
        asOf: Cal.fromAbsMonth(ul.createdAbsMonth || settledAbs, B),
        absMonth: ul.createdAbsMonth || settledAbs,
        actionTab: 'diplomacy',
        actionTargetId: ul.id
      });
    });

    var warns = (state.perception && Array.isArray(state.perception.massingWarnings)) ? state.perception.massingWarnings : [];
    warns.forEach(function (w) {
      items.push({
        id: 'HL_MW_' + w.warningId,
        rankType: 'SCOUT_INCOMING_WARNING',
        badge: '屯兵',
        scope: 'player',
        levelLabel: '重大',
        needsDecision: true,
        headline: trunc(w.headline, maxC),
        detail: w.summary + '（' + w.intelGradeText + '）',
        source: '邊境斥候',
        asOf: { year: w.spottedYear, month: w.spottedMonth },
        absMonth: w.spottedAbsMonth || settledAbs,
        actionTab: 'military',
        actionTargetId: w.targetNodeId
      });
    });
  }

  Game.Pressure._view = {
    buildPressureView: buildPressureView,
    projectMassingWarningsForMap: projectMassingWarningsForMap,
    appendPressureHighlights: appendPressureHighlights
  };
})(window.Game);
