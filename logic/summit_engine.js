/**
 * logic/summit_engine.js
 * 4B-5「諸侯會盟」核心引擎（上篇：狀態初始化、排程／重大事件召開、盤算與感知推測；保單檔 ≤ 340 行）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function SC() { return Game.Summit.DEFAULT_CONST; }
  function Tpl() { return Game.Summit._templates; }

  function ensureSummitState(state) {
    if (!state) { return; }
    if (state.war) {
      if (!state.war.summit || typeof state.war.summit !== 'object') {
        state.war.summit = {
          nextSeq: 1, lastSummitAbsMonth: 0, nextScheduledAbsMonth: 0, active: null,
          pacts: [], history: [],
          stats: { totalSummits: 0, playerInvited: 0, playerAttended: 0, betrayals: 0 }
        };
      }
      var s = state.war.summit;
      if (!Array.isArray(s.pacts)) { s.pacts = []; }
      if (!Array.isArray(s.history)) { s.history = []; }
      if (!s.stats) { s.stats = { totalSummits: 0, playerInvited: 0, playerAttended: 0, betrayals: 0 }; }
    }
    if (state.perception && typeof state.perception.summit === 'undefined') {
      state.perception.summit = null;
    }
  }

  function getDiffKey(state) {
    var sc = SC();
    var d = state && state.difficulty ? state.difficulty : 'standard';
    return sc.SUMMIT_INTERVAL_BY_DIFFICULTY[d] ? d : 'standard';
  }

  function scheduleNextSummit(state, absMonth, rng) {
    var prof = SC().SUMMIT_INTERVAL_BY_DIFFICULTY[getDiffKey(state)];
    var span = rng.int(prof.minMonths, prof.maxMonths);
    state.war.summit.nextScheduledAbsMonth = Math.max(SC().SUMMIT_MIN_START_ABS_MONTH, absMonth + span);
  }

  function pickConvenerAndInvitees(world, state, playerCid, rng) {
    var u = U();
    var sc = SC();
    var ids = u.activeIds(world, state);
    if (ids.length < 3) { return null; }

    var ranked = ids.map(function (cid) {
      var cd = state.countries[cid];
      var nodes = u.ownedNodes(state, cid).length;
      return { cid: cid, score: (cd.troops || 0) * 0.015 + nodes * 14 + (cd.credit || 50) * 0.8 };
    }).sort(function (a, b) {
      if (Math.abs(b.score - a.score) > 1e-6) { return b.score - a.score; }
      return u.compareIds(a.cid, b.cid);
    });

    var aiRanked = ranked.filter(function (x) { return x.cid !== playerCid; });
    var convenerId = (aiRanked[0] && aiRanked[0].score >= ranked[0].score * 0.72) ? aiRanked[0].cid : ranked[0].cid;
    if (convenerId === playerCid && aiRanked[0]) { convenerId = aiRanked[0].cid; }

    var targetCount = Math.min(ids.length, rng.int(sc.SUMMIT_MIN_INVITEES, sc.SUMMIT_MAX_INVITEES));
    var others = ids.filter(function (x) { return x !== convenerId; });
    var invitees = [convenerId];
    var playerAlive = others.indexOf(playerCid) !== -1;
    var invitePlayer = playerAlive && !u.activeWar(state, convenerId, playerCid) && rng.bool(sc.SUMMIT_INVITE_PLAYER_BASE_PROB);
    if (invitePlayer) { invitees.push(playerCid); }
    others = others.filter(function (x) { return x !== playerCid; });
    while (invitees.length < targetCount && others.length > 0) {
      var pick = rng.pick(others);
      invitees.push(pick);
      others = others.filter(function (x) { return x !== pick; });
    }
    if (invitees.length < 3) { return null; }
    return { convenerId: convenerId, inviteeIds: invitees, includesPlayer: invitePlayer };
  }

  function generateTrueAgendas(world, state, attendees, playerCid, rng) {
    var u = U();
    var trueAgendas = {};
    var trueAgendaTargets = {};
    var i;
    for (i = 0; i < attendees.length; i += 1) {
      var cid = attendees[i];
      var cd = state.countries[cid];
      var nodes = u.ownedNodes(state, cid).length;
      var list = [(nodes >= 4 || (cd && cd.troops >= 4500)) ? 'SEEK_HEGEMONY' : 'SEEK_PROTECTION'];
      var tgt = null;
      var foes = attendees.filter(function (x) { return x !== cid && Game.Diplomacy.isHostilePair(world, state, cid, x); });
      if (foes.length > 0 && rng.bool(0.55)) {
        list.push('AVENGE_FOE');
        tgt = rng.pick(foes);
      } else if (cid !== playerCid && attendees.indexOf(playerCid) !== -1 &&
          Game.Diplomacy.isHostilePair(world, state, cid, playerCid) && rng.bool(0.5)) {
        list.push('WEAKEN_PLAYER');
        tgt = playerCid;
      } else if (rng.bool(0.45)) {
        list.push('COVE_CITY');
        var others = attendees.filter(function (x) { return x !== cid; });
        tgt = others.length ? rng.pick(others) : null;
      }
      trueAgendas[cid] = list.slice(0, 2);
      if (tgt) { trueAgendaTargets[cid] = tgt; }
    }
    return { trueAgendas: trueAgendas, trueAgendaTargets: trueAgendaTargets };
  }

  /** A2 玩家對各與會諸侯盤算的純感知推測（準確度隨情報提升，零真相鍵外洩） */
  function buildPerceivedAgendaGuesses(world, state, playerCid, summit) {
    var sc = SC();
    var u = U();
    var out = {};
    var pEng = Game.Pressure && Game.Pressure._engine;
    (summit.inviteeIds || []).forEach(function (cid) {
      if (cid === playerCid) { return; }
      var probed = summit.probedTargets && summit.probedTargets[cid];
      var q = 0.35;
      if (pEng && pEng.computeIntelQuality) {
        q = pEng.computeIntelQuality(world, state, playerCid, cid, u.capitalOf(state, cid));
      }
      var accProb = sc.AGENDA_GUESS_ACC_MIN + q * (sc.AGENDA_GUESS_ACC_MAX - sc.AGENDA_GUESS_ACC_MIN);
      var tList = (summit.trueAgendas && summit.trueAgendas[cid]) ? summit.trueAgendas[cid] : ['SEEK_PROTECTION'];
      var truePrimary = tList[0];
      var guessCode = truePrimary;
      if (!probed) {
        var grng = Game.RNG.createRng(world.meta.actualSeed).fork('sum_guess:' + summit.id + ':' + cid);
        if (!grng.bool(accProb)) {
          var wrongPool = sc.AGENDA_TYPES.filter(function (a) { return a !== truePrimary; });
          guessCode = grng.pick(wrongPool);
        }
      }
      var confKey = probed ? 'confirmed' : (q >= sc.AGENDA_CONF_HIGH ? 'high' : (q >= sc.AGENDA_CONF_MID ? 'mid' : 'low'));
      var tCid = (probed && summit.trueAgendaTargets && summit.trueAgendaTargets[cid]) ? summit.trueAgendaTargets[cid] : null;
      var tSuffix = tCid ? ('（針對' + u.nameOf(world, state, tCid) + '國）') : '';
      out[cid] = {
        guessedAgenda: guessCode,
        guessedLabel: (sc.AGENDA_LABELS[guessCode] || guessCode) + tSuffix,
        confidenceKey: confKey,
        confidenceLabel: sc.AGENDA_CONF_LABELS[confKey],
        probed: Boolean(probed)
      };
    });
    return out;
  }

  function detectMajorSummitTrigger(world, state, absMonth, rng) {
    var sc = SC();
    var s = state.war.summit;
    if (absMonth < sc.SUMMIT_MIN_START_ABS_MONTH) { return null; }
    if ((absMonth - (s.lastSummitAbsMonth || 0)) < sc.SUMMIT_MAJOR_EVENT_COOLDOWN_MONTHS) { return null; }
    var prof = sc.SUMMIT_INTERVAL_BY_DIFFICULTY[getDiffKey(state)];
    var ids = U().activeIds(world, state);
    var rising = ids.some(function (cid) { return U().ownedNodes(state, cid).length >= sc.SUMMIT_RISE_CITY_THRESHOLD; });
    var recentCoal = (state.war.coalitions || []).some(function (c) {
      return !c.active && c.endAbsMonth && (absMonth - c.endAbsMonth) <= 3;
    });
    if ((rising || recentCoal) && rng.bool(prof.majorEventProb * 0.25)) {
      return rising ? '大邦崛起・會盟定秩序' : '合縱戰後・會盟弭兵';
    }
    return null;
  }

  function createSummitObject(world, state, playerCid, picked, triggerReason, absM, rng) {
    var s = state.war.summit;
    var sc = SC();
    var u = U();
    var sumId = 'SUM_' + s.nextSeq;
    s.nextSeq += 1;
    s.lastSummitAbsMonth = absM;
    scheduleNextSummit(state, absM, rng);
    s.stats.totalSummits += 1;

    var ag = generateTrueAgendas(world, state, picked.inviteeIds, playerCid, rng);
    var place = Tpl().pickPlace(rng);
    var convPers = u.personalityOf(world, state, picked.convenerId);
    var convName = u.nameOf(world, state, picked.convenerId);
    return {
      id: sumId, place: place, reason: triggerReason,
      convenerId: picked.convenerId, convenerName: convName, inviteeIds: picked.inviteeIds,
      inviteQuote: Tpl().pickLine('INVITE_BY_PERSONALITY', convPers, { place: place }, rng),
      phase: 'INVITE', playerAttending: false, createdAbsMonth: absM,
      inviteExpireAbsMonth: absM + sc.SUMMIT_INVITE_EXPIRE_MONTHS,
      sessionAbsMonth: absM + rng.int(sc.SUMMIT_PREP_MONTHS_MIN, sc.SUMMIT_PREP_MONTHS_MAX),
      sessionExpireAbsMonth: absM + 4, apLeft: sc.DARK_DEAL_AP_MAX, stage: 0,
      darkDeals: [], voteMods: {}, probedTargets: {},
      trueAgendas: ag.trueAgendas, trueAgendaTargets: ag.trueAgendaTargets,
      hegemonId: null, chosenClause: null, warTargetId: null,
      signatories: [], speeches: [], summaryText: ''
    };
  }

  Game.Summit._engine = {
    ensureSummitState: ensureSummitState,
    scheduleNextSummit: scheduleNextSummit,
    pickConvenerAndInvitees: pickConvenerAndInvitees,
    detectMajorSummitTrigger: detectMajorSummitTrigger,
    createSummitObject: createSummitObject,
    buildPerceivedAgendaGuesses: buildPerceivedAgendaGuesses,
    finalizePactAndRecord: function (ctx, summit, hId, cl, wt, sigs, W) {
      return Game.Summit._step.finalizePactAndRecord(ctx, summit, hId, cl, wt, sigs, W);
    },
    resolveBackgroundSummit: function (ctx, summit, W) {
      return Game.Summit._step.resolveBackgroundSummit(ctx, summit, W);
    },
    stepSummitMonth: function (ctx, W) {
      return Game.Summit._step.stepSummitMonth(ctx, W);
    },
    pruneSummitHistory: function (state) {
      return Game.Summit._step.pruneSummitHistory(state);
    }
  };
})(window.Game);
