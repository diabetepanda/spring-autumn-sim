/**
 * logic/summit_step.js
 * 從 summit_engine.js 拆出：會盟盟約成立、背景結算、月度歲貢／背盟步進與修剪（保單檔 ≤ 340 行）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function SC() { return Game.Summit.DEFAULT_CONST; }

  function pushIntelRecord(ctx, summitId, hegemonId, summary) {
    var state = ctx.state;
    if (!state.perception || !Array.isArray(state.perception.intel)) { return; }
    state.perception.intel.push({
      intelId: 'IN_' + summitId,
      eventId: 'EV_' + summitId,
      eventType: 'SUMMIT_CONCLUDED',
      countryId: hegemonId,
      countryName: U().nameOf(ctx.world, state, hegemonId),
      secondaryCountryId: null,
      levelLabel: '顯著',
      source: ctx.T.INTEL_SOURCES.DISPATCH,
      asOf: { year: ctx.settledYear, month: ctx.settledMonth },
      arrivedAt: { year: ctx.settledYear, month: ctx.settledMonth },
      summary: summary
    });
  }

  function finalizePactAndRecord(ctx, summit, hegemonId, clause, warTargetId, signatories, W) {
    var state = ctx.state;
    var u = U();
    var sc = SC();
    var s = state.war.summit;
    var pactId = 'SP_' + s.nextSeq;
    s.nextSeq += 1;

    var hCd = state.countries[hegemonId];
    if (hCd) { hCd.credit = Math.min(100, u.r2(hCd.credit + sc.HEGEMON_CREDIT_GAIN)); }

    var pact = {
      id: pactId, summitId: summit.id, hegemonId: hegemonId, memberIds: signatories.slice(),
      clause: clause, clauseLabel: sc.PACT_CLAUSE_LABELS[clause] || clause,
      warTargetId: warTargetId || null, startAbsMonth: ctx.settledAbsMonth,
      expireAbsMonth: ctx.settledAbsMonth + sc.PACT_DURATION_MONTHS,
      nextTributeAbsMonth: ctx.settledAbsMonth + sc.TRIBUTE_INTERVAL_MONTHS,
      lastBetrayCheckAbsMonth: ctx.settledAbsMonth, callCooldownUntil: 0, active: true
    };
    if (signatories.length >= 2) {
      // 防歲貢盟約疊加失控：單一納貢國同時至多負擔 SUMMIT_MAX_TRIBUTE_PACTS_PER_PAYER 筆歲貢盟約
      if (clause === 'TRIBUTE_TO_HEGEMON') {
        var maxTrib = sc.SUMMIT_MAX_TRIBUTE_PACTS_PER_PAYER || 1;
        signatories.forEach(function (mid) {
          if (mid === hegemonId) { return; }
          var existingTrib = s.pacts.filter(function (op) {
            return op.active && op.clause === 'TRIBUTE_TO_HEGEMON' && op.hegemonId !== mid && op.memberIds.indexOf(mid) !== -1;
          });
          while (existingTrib.length >= maxTrib) {
            var oldP = existingTrib.shift();
            oldP.memberIds = oldP.memberIds.filter(function (x) { return x !== mid; });
            if (oldP.memberIds.length < 2) { oldP.active = false; }
          }
        });
      }
      s.pacts.push(pact);
      // 即時強制現行活躍盟約上限（不等月終修剪）
      var activeNow = s.pacts.filter(function (op) { return op.active; });
      while (activeNow.length > sc.SUMMIT_MAX_ACTIVE_PACTS) {
        var dropP = activeNow.shift();
        dropP.active = false;
      }
      if (clause === 'NON_AGGRESSION') {
        var i, j;
        for (i = 0; i < signatories.length; i += 1) {
          for (j = i + 1; j < signatories.length; j += 1) {
            if (!u.activeWar(state, signatories[i], signatories[j]) && !u.activeTruce(state, signatories[i], signatories[j])) {
              state.war.truces.push({
                id: 'TR_SUM_' + state.war.nextSeq.prop, countryA: signatories[i], countryB: signatories[j],
                startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + sc.PACT_DURATION_MONTHS, active: true
              });
              state.war.nextSeq.prop += 1;
            }
          }
        }
      } else if (clause === 'JOINT_WAR' && warTargetId && state.countries[warTargetId] && !state.countries[warTargetId].eliminated) {
        var joined = signatories.filter(function (x) {
          if (x === hegemonId || x === warTargetId) { return false; }
          if (warTargetId === ctx.playerCountryId && Game.Pressure && Game.Pressure._covet) {
            return Game.Pressure._covet.canThreatenPlayer(state, x, ctx.playerCountryId);
          }
          return true;
        });
        if (joined.length > 0 && Game.Coalition && Game.Coalition._engine) {
          Game.Coalition._engine.createCoalitionRecord(ctx, hegemonId, warTargetId, joined, 'KEEP_CAPTURED', {}, hegemonId !== ctx.playerCountryId, W);
        }
      }
    }

    var hName = u.nameOf(ctx.world, state, hegemonId);
    var sumTxt = hName + '國主盟「' + summit.place + '之會」，眾立「' + pact.clauseLabel + '」（與會 ' + signatories.length + ' 國）。';
    s.history.push({
      id: summit.id, place: summit.place, year: ctx.settledYear, month: ctx.settledMonth,
      hegemonId: hegemonId, hegemonName: hName, clauseLabel: pact.clauseLabel, summary: sumTxt
    });
    pushIntelRecord(ctx, summit.id, hegemonId, sumTxt);
    return { pact: pact, summary: sumTxt };
  }

  function resolveBackgroundSummit(ctx, summit, W) {
    var state = ctx.state;
    var sc = SC();
    var rng = ctx.rootRng.fork('sum_bg:' + summit.id);
    var votes = Game.Summit._resolve.computeHegemonVotes(ctx.world, state, summit, null);
    var hegemonId = votes[0] ? votes[0].countryId : summit.convenerId;
    var clause = rng.weightedPick(sc.PACT_CLAUSES, function (cl) { return sc.BG_CLAUSE_WEIGHTS[cl] || 1; });
    var warTgt = null;
    if (clause === 'JOINT_WAR') {
      var activeCoalCount = (state.war && Array.isArray(state.war.coalitions))
        ? state.war.coalitions.filter(function (c) { return c.active; }).length : 0;
      var cands = activeCoalCount < 1 ? U().activeIds(ctx.world, state).filter(function (x) {
        return summit.inviteeIds.indexOf(x) === -1 &&
          Game.Diplomacy.isHostilePair(ctx.world, state, hegemonId, x) &&
          (x !== ctx.playerCountryId || !Game.Pressure || !Game.Pressure._covet || Game.Pressure._covet.canThreatenPlayer(state, hegemonId, ctx.playerCountryId));
      }) : [];
      if (cands.length > 0) { warTgt = rng.pick(cands); } else { clause = 'NON_AGGRESSION'; }
    }
    var signatories = summit.inviteeIds.filter(function (x) { return x !== ctx.playerCountryId || summit.playerAttending; });
    if (signatories.indexOf(hegemonId) === -1) { signatories.unshift(hegemonId); }
    return finalizePactAndRecord(ctx, summit, hegemonId, clause, warTgt, signatories, W);
  }

  function stepActivePacts(ctx, s, absM, rng) {
    var state = ctx.state;
    var world = ctx.world;
    var sc = SC();
    var u = U();
    var i;
    for (i = 0; i < s.pacts.length; i += 1) {
      var p = s.pacts[i];
      if (!p.active) { continue; }
      if (p.expireAbsMonth <= absM) { p.active = false; continue; }
      if (p.clause === 'TRIBUTE_TO_HEGEMON' && absM >= p.nextTributeAbsMonth) {
        p.nextTributeAbsMonth = absM + sc.TRIBUTE_INTERVAL_MONTHS;
        var hCd = state.countries[p.hegemonId];
        p.memberIds.forEach(function (mid) {
          if (mid === p.hegemonId) { return; }
          var mCd = state.countries[mid];
          if (!mCd || mCd.eliminated || !hCd || hCd.eliminated) { return; }
          var gCap = Math.max(0, Math.floor((mCd.treasury || 0) * (sc.SUMMIT_TRIBUTE_MAX_GOLD_RATIO || 0.2)));
          var fCap = Math.max(0, Math.floor((mCd.foodStock || 0) * (sc.SUMMIT_TRIBUTE_MAX_FOOD_RATIO || 0.1)));
          var g = Math.min(Math.max(0, Math.round(mCd.treasury || 0)), sc.TRIBUTE_GOLD_PER_MEMBER, gCap);
          var f = Math.min(Math.max(0, Math.round(mCd.foodStock || 0)), sc.TRIBUTE_FOOD_PER_MEMBER, fCap);
          mCd.treasury -= g; hCd.treasury += g;
          mCd.foodStock -= f; hCd.foodStock += f;
          if (Game.War._economy) {
            Game.War._economy.recordLedger(state, mid, ctx.playerCountryId, 'treasury', -g, '會盟歲貢');
            Game.War._economy.recordLedger(state, p.hegemonId, ctx.playerCountryId, 'treasury', g, '會盟受貢');
          }
        });
      }
      if ((absM - p.lastBetrayCheckAbsMonth) >= sc.SUMMIT_BETRAY_CHECK_INTERVAL_MONTHS) {
        p.lastBetrayCheckAbsMonth = absM;
        var bIdx;
        for (bIdx = 0; bIdx < p.memberIds.length; bIdx += 1) {
          var bCid = p.memberIds[bIdx];
          if (bCid === ctx.playerCountryId || bCid === p.hegemonId) { continue; }
          var bCd = state.countries[bCid];
          if (!bCd || bCd.eliminated) { continue; }
          var pers = u.personalityOf(world, state, bCid);
          var diffKey = (state && state.difficulty && sc.SUMMIT_BETRAY_BASE_BY_DIFFICULTY && sc.SUMMIT_BETRAY_BASE_BY_DIFFICULTY[state.difficulty])
            ? state.difficulty : 'standard';
          var baseBetray = (sc.SUMMIT_BETRAY_BASE_BY_DIFFICULTY && typeof sc.SUMMIT_BETRAY_BASE_BY_DIFFICULTY[diffKey] === 'number')
            ? sc.SUMMIT_BETRAY_BASE_BY_DIFFICULTY[diffKey] : sc.SUMMIT_BETRAY_BASE_PROB;
          var bProb = u.clamp(baseBetray + (sc.SUMMIT_BETRAY_PERSONALITY_MOD[pers] || 0), 0.005, 0.30);
          if (rng.bool(bProb)) {
            p.memberIds.splice(bIdx, 1);
            Game.Summit._resolve.applyBetrayalPenalty(ctx, bCid, p.hegemonId, '擅背會盟之約');
            break;
          }
        }
      }
    }
  }

  function stepSummitMonth(ctx, W) {
    var state = ctx.state;
    var world = ctx.world;
    var eng = Game.Summit._engine;
    eng.ensureSummitState(state);
    var sc = SC();
    var s = state.war.summit;
    var absM = ctx.settledAbsMonth;
    var rng = ctx.rootRng.fork('summit_m:' + absM);
    var out = { invited: false, sessionStarted: false, inviteId: null, sessionId: null, convenerName: '' };

    if (!s.nextScheduledAbsMonth) { eng.scheduleNextSummit(state, absM, rng); }
    stepActivePacts(ctx, s, absM, rng);

    if (s.active) {
      var act = s.active;
      if (act.phase === 'INVITE' && absM >= act.inviteExpireAbsMonth) {
        act.playerAttending = false;
        if (Game.Pressure && Game.Pressure._covet) {
          Game.Pressure._covet.recordGrudge(state, act.convenerId, ctx.playerCountryId, absM, sc.SUMMIT_PASSIVE_EXPIRE_GRUDGE_DELTA, false);
        }
        resolveBackgroundSummit(ctx, act, W);
        s.active = null;
      } else if (act.phase === 'PREP' && absM >= act.sessionAbsMonth) {
        act.phase = 'SESSION';
        act.stage = 1;
        Game.Summit._resolve.prepareStageContent(world, state, act, ctx.playerCountryId);
        out.sessionStarted = true;
        out.sessionId = act.id;
      } else if (act.phase === 'SESSION' && absM >= act.sessionExpireAbsMonth) {
        resolveBackgroundSummit(ctx, act, W);
        s.active = null;
      } else if (act.phase === 'SUMMARY') {
        s.active = null;
      }
      return out;
    }

    var triggerReason = (absM >= s.nextScheduledAbsMonth && absM >= sc.SUMMIT_MIN_START_ABS_MONTH)
      ? '諸侯定期會盟' : eng.detectMajorSummitTrigger(world, state, absM, rng);
    if (!triggerReason) { return out; }

    var picked = eng.pickConvenerAndInvitees(world, state, ctx.playerCountryId, rng);
    if (!picked) { eng.scheduleNextSummit(state, absM, rng); return out; }

    var summit = eng.createSummitObject(world, state, ctx.playerCountryId, picked, triggerReason, absM, rng);
    if (!picked.includesPlayer) {
      resolveBackgroundSummit(ctx, summit, W);
      return out;
    }
    s.stats.playerInvited += 1;
    s.active = summit;
    out.invited = true;
    out.inviteId = summit.id;
    out.convenerName = summit.convenerName;
    return out;
  }

  function pruneSummitHistory(state) {
    if (!state || !state.war || !state.war.summit) { return; }
    var sc = SC();
    var s = state.war.summit;
    var actP = s.pacts.filter(function (p) { return p.active; });
    if (actP.length > sc.SUMMIT_MAX_ACTIVE_PACTS) {
      actP = actP.slice(actP.length - sc.SUMMIT_MAX_ACTIVE_PACTS);
    }
    s.pacts = actP;
    if (s.history.length > sc.SUMMIT_HISTORY_KEEP) {
      s.history = s.history.slice(s.history.length - sc.SUMMIT_HISTORY_KEEP);
    }
  }

  Game.Summit._step = {
    finalizePactAndRecord: finalizePactAndRecord,
    resolveBackgroundSummit: resolveBackgroundSummit,
    stepSummitMonth: stepSummitMonth,
    pruneSummitHistory: pruneSummitHistory
  };
})(window.Game);
