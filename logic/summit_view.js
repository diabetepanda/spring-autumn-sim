/**
 * logic/summit_view.js
 * 4B-5「諸侯會盟」純感知視圖與本月要事匯入（零真相鍵、零 DOM）。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function SC() { return Game.Summit.DEFAULT_CONST; }

  function buildSummitView(world, state, playerCid) {
    if (!state || !state.war || !state.war.summit) { return null; }
    var sc = SC();
    var u = U();
    var s = state.war.summit;
    var act = s.active;

    var activeView = null;
    if (act) {
      var guesses = Game.Summit._engine.buildPerceivedAgendaGuesses(world, state, playerCid, act);
      var attendees = (act.inviteeIds || []).map(function (cid) {
        var g = guesses[cid] || null;
        return {
          countryId: cid,
          name: u.nameOf(world, state, cid),
          isPlayer: cid === playerCid,
          isConvener: cid === act.convenerId,
          guessedLabel: cid === playerCid ? '我方社稷' : (g ? g.guessedLabel : '未明'),
          confidenceKey: cid === playerCid ? 'own' : (g ? g.confidenceKey : 'low'),
          confidenceLabel: cid === playerCid ? '本國' : (g ? g.confidenceLabel : '低可信')
        };
      });

      var warTargets = u.activeIds(world, state).filter(function (cid) {
        return cid !== playerCid && act.inviteeIds.indexOf(cid) === -1;
      }).map(function (cid) {
        return { countryId: cid, name: u.nameOf(world, state, cid) };
      });

      activeView = {
        id: act.id,
        place: act.place,
        reason: act.reason,
        convenerId: act.convenerId,
        convenerName: act.convenerName,
        phase: act.phase,
        playerAttending: Boolean(act.playerAttending),
        apLeft: act.apLeft || 0,
        apMax: sc.DARK_DEAL_AP_MAX,
        stage: act.stage || 0,
        inviteQuote: act.inviteQuote,
        remainingInviteMonths: Math.max(1, (act.inviteExpireAbsMonth || state.absMonth) - state.absMonth),
        remainingPrepMonths: Math.max(1, (act.sessionAbsMonth || state.absMonth) - state.absMonth),
        attendees: attendees,
        darkDeals: (act.darkDeals || []).slice(),
        speeches: (act.speeches || []).slice(),
        hegemonId: act.hegemonId || null,
        hegemonName: act.hegemonId ? u.nameOf(world, state, act.hegemonId) : '',
        chosenClause: act.chosenClause || null,
        chosenClauseLabel: act.chosenClause ? (sc.PACT_CLAUSE_LABELS[act.chosenClause] || '') : '',
        warTargets: warTargets,
        summaryText: act.summaryText || ''
      };
    }

    var pacts = (s.pacts || []).filter(function (p) { return p.active; }).map(function (p) {
      var isHeg = p.hegemonId === playerCid;
      var callTargets = isHeg ? u.activeIds(world, state).filter(function (cid) {
        return cid !== playerCid && p.memberIds.indexOf(cid) === -1;
      }).map(function (cid) {
        return { countryId: cid, name: u.nameOf(world, state, cid) };
      }) : [];
      return {
        id: p.id,
        hegemonId: p.hegemonId,
        hegemonName: u.nameOf(world, state, p.hegemonId),
        isPlayerHegemon: isHeg,
        isPlayerMember: p.memberIds.indexOf(playerCid) !== -1,
        memberNames: p.memberIds.map(function (mid) { return u.nameOf(world, state, mid); }),
        clause: p.clause,
        clauseLabel: p.clauseLabel,
        remainingMonths: Math.max(1, p.expireAbsMonth - state.absMonth),
        callCooldownMonths: Math.max(0, (p.callCooldownUntil || 0) - state.absMonth),
        callTargets: callTargets
      };
    });

    return {
      active: activeView,
      pacts: pacts,
      history: (s.history || []).slice(-3).reverse(),
      darkDealActions: sc.DARK_DEAL_ACTIONS.map(function (a) {
        return { action: a, label: sc.DARK_DEAL_LABELS[a], hint: sc.DARK_DEAL_HINTS[a] };
      }),
      pactClauses: sc.PACT_CLAUSES.map(function (c) {
        return { clause: c, label: sc.PACT_CLAUSE_LABELS[c] };
      })
    };
  }

  function appendSummitHighlights(items, world, state, playerCid, EC) {
    if (!state || !state.war || !state.war.summit || !EC) { return; }
    var act = state.war.summit.active;
    if (!act || act.phase === 'SUMMARY') { return; }
    var Cal = Game.Turn._calendar;
    var B = Game.Balance.DEFAULT_CONST;
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var trunc = Game.Exp4ap._events.truncateHeadline;
    var maxC = EC.HEADLINE_MAX_CHARS || 24;
    var badge = act.phase === 'INVITE' ? '會盟' : (act.phase === 'PREP' ? '暗盤' : '開議');
    var hText = act.phase === 'INVITE'
      ? (act.convenerName + '國邀赴「' + act.place + '之會」')
      : ('「' + act.place + '之會」' + (act.phase === 'PREP' ? '會前折衝中' : ('第' + act.stage + '議程')));
    items.push({
      id: 'HL_SUM_' + act.id + '_' + act.phase,
      rankType: 'ALLY_CALL',
      badge: badge,
      scope: 'player',
      levelLabel: '重大',
      needsDecision: true,
      headline: trunc(hText, maxC),
      detail: act.inviteQuote,
      source: '會盟使節',
      asOf: Cal.fromAbsMonth(settledAbs, B),
      absMonth: settledAbs,
      actionTab: 'diplomacy',
      actionTargetId: act.id
    });
  }

  Game.Summit._view = {
    buildSummitView: buildSummitView,
    appendSummitHighlights: appendSummitHighlights
  };
})(window.Game);
