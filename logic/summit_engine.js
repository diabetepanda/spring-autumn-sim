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
    var sc = SC();
    var diff = getDiffKey(state);
    var isFirst = !state.war.summit.lastSummitAbsMonth;
    var prof = (isFirst && sc.SUMMIT_FIRST_START_BY_DIFFICULTY && sc.SUMMIT_FIRST_START_BY_DIFFICULTY[diff])
      ? sc.SUMMIT_FIRST_START_BY_DIFFICULTY[diff]
      : sc.SUMMIT_INTERVAL_BY_DIFFICULTY[diff];
    var span = rng.int(prof.minMonths, prof.maxMonths);
    var targetAbs = Math.max(sc.SUMMIT_MIN_START_ABS_MONTH, absMonth + span);
    // 偶數月對齊（D-082 合併同月停止）：與緊急奏章／邊境屯兵／勒索對齊同偶數月，避免碎停
    if (targetAbs % 2 !== 0) { targetAbs += 1; }
    state.war.summit.nextScheduledAbsMonth = targetAbs;
  }

  function computePlayerInviteProb(world, state, convenerId, playerCid, ranked) {
    var u = U();
    var sc = SC();
    var prob = sc.SUMMIT_INVITE_PLAYER_BASE_PROB;
    var distMonths = 99;
    var bordering = false;
    if (Game.Pressure && Game.Pressure._covet && Game.Pressure._covet.findBorderPair) {
      var bp = Game.Pressure._covet.findBorderPair(world, state, convenerId, playerCid, Game.Balance.DEFAULT_CONST);
      bordering = Boolean(bp && bp.bordering);
      distMonths = (bp && typeof bp.distMonths === 'number') ? bp.distMonths : 99;
    }
    if (bordering) {
      prob += sc.SUMMIT_INVITE_BORDER_BONUS;
    } else if (distMonths <= sc.SUMMIT_INVITE_NEAR_MONTHS) {
      prob += sc.SUMMIT_INVITE_NEAR_BONUS;
    } else if (distMonths > sc.SUMMIT_INVITE_FAR_MONTHS) {
      prob += sc.SUMMIT_INVITE_FAR_PENALTY;
    }
    var pCities = u.ownedNodes(state, playerCid).length;
    var rIdx = -1;
    var i;
    for (i = 0; i < ranked.length; i += 1) {
      if (ranked[i].cid === playerCid) { rIdx = i; break; }
    }
    var rankRatio = ranked.length > 0 && rIdx >= 0 ? ((rIdx + 1) / ranked.length) : 1.0;
    if (pCities >= sc.SUMMIT_INVITE_POWER_CITIES_MIN || rankRatio <= sc.SUMMIT_INVITE_POWER_RANK_RATIO) {
      prob += sc.SUMMIT_INVITE_POWER_BONUS;
    } else if (pCities <= 1 && rankRatio > 0.65) {
      prob += sc.SUMMIT_INVITE_WEAK_PENALTY;
    }
    return u.clamp(prob, sc.SUMMIT_INVITE_PROB_MIN, sc.SUMMIT_INVITE_PROB_MAX);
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
    var topAi = aiRanked[0] || null;
    var peaceAi = aiRanked.filter(function (x) { return !u.activeWar(state, x.cid, playerCid); })[0] || null;
    var chosenAi = (peaceAi && topAi && peaceAi.score >= topAi.score * 0.45) ? peaceAi : topAi;
    var convenerId = (chosenAi && chosenAi.score >= ranked[0].score * 0.45) ? chosenAi.cid : (topAi ? topAi.cid : ranked[0].cid);
    if (convenerId === playerCid && topAi) { convenerId = topAi.cid; }

    var targetCount = Math.min(ids.length, rng.int(sc.SUMMIT_MIN_INVITEES, sc.SUMMIT_MAX_INVITEES));
    var others = ids.filter(function (x) { return x !== convenerId; });
    var invitees = [convenerId];
    var playerAlive = others.indexOf(playerCid) !== -1;
    var inviteProb = playerAlive ? computePlayerInviteProb(world, state, convenerId, playerCid, ranked) : 0;
    var invitePlayer = playerAlive && !u.activeWar(state, convenerId, playerCid) && rng.bool(inviteProb);
    if (invitePlayer) { invitees.push(playerCid); }
    others = others.filter(function (x) { return x !== playerCid; });
    while (invitees.length < targetCount && others.length > 0) {
      var pick = rng.pick(others);
      invitees.push(pick);
      others = others.filter(function (x) { return x !== pick; });
    }
    if (invitees.length < 3) { return null; }
    return { convenerId: convenerId, inviteeIds: invitees, includesPlayer: invitePlayer, playerInviteProb: inviteProb };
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
    var diff = getDiffKey(state);
    var firstMin = (sc.SUMMIT_FIRST_START_BY_DIFFICULTY && sc.SUMMIT_FIRST_START_BY_DIFFICULTY[diff])
      ? (sc.SUMMIT_FIRST_START_BY_DIFFICULTY[diff].minMonths + Game.Balance.DEFAULT_CONST.START_MONTH - 1)
      : sc.SUMMIT_MIN_START_ABS_MONTH;
    if (absMonth < sc.SUMMIT_MIN_START_ABS_MONTH || (!s.lastSummitAbsMonth && absMonth < firstMin)) { return null; }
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
    computePlayerInviteProb: computePlayerInviteProb,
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
