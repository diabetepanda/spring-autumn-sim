/**
 * logic/court_debate_resolve.js
 * 4B-5「廷議」拍板執行（採納／乾綱獨斷、忠誠影響力、派系怨氣連動叛變估計）、操作帶入與純感知視圖。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function CD() { return Game.CourtDebate.DEFAULT_CONST; }
  function Eng() { return Game.CourtDebate._engine; }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function applyOperationForDecision(ctx, debate, optionId, B, T, W) {
    var state = ctx.state;
    var world = ctx.world;
    var cid = ctx.playerCountryId;
    var c = debate.context || {};

    if (debate.topic === 'ULTIMATUM' && c.ultimatumId) {
      if (optionId === 'NEGOTIATE' && Game.Negotiation && Game.Negotiation._engine) {
        var nEv = Game.Negotiation._engine.evalStartNegotiation(world, state, cid, { kind: 'ULTIMATUM', ultimatumId: c.ultimatumId }, B, T, W);
        if (nEv.ok) { return nEv.apply(ctx); }
      }
      if ((optionId === 'ACCEPT' || optionId === 'REJECT') && Game.Pressure && Game.Pressure._ultimatum) {
        var uEv = Game.Pressure._ultimatum.evalRespondUltimatum(world, state, cid, { ultimatumId: c.ultimatumId, accept: optionId === 'ACCEPT' }, B, T, W);
        if (uEv.ok) { return uEv.apply(ctx); }
      }
    }

    if (debate.topic === 'DIPLOMACY_PROPOSAL' && c.proposalId) {
      if (optionId === 'NEGOTIATE' && Game.Negotiation && Game.Negotiation._engine) {
        var pNeg = Game.Negotiation._engine.evalStartNegotiation(world, state, cid, { kind: 'PEACE', proposalId: c.proposalId }, B, T, W);
        if (pNeg.ok) { return pNeg.apply(ctx); }
      }
      var pEv = Game.Diplomacy.evalDiplomacy(world, state, cid, { type: 'RESPOND_PROPOSAL', proposalId: c.proposalId, accept: optionId === 'ACCEPT' }, B, T, W);
      if (pEv.ok) { return pEv.apply(ctx); }
    }

    if (debate.topic === 'SUMMIT_INVITE' && Game.Summit && Game.Summit._resolve) {
      var sEv = Game.Summit._resolve.evalSummitCommand(world, state, cid, { type: 'RESPOND_SUMMIT_INVITE', accept: optionId === 'ATTEND' }, B, T, W);
      if (sEv.ok) { return sEv.apply(ctx); }
    }

    if (debate.topic === 'WAR_DECISION') {
      if (optionId === 'DECLARE_WAR' && c.targetCountryId) {
        var wEv = Game.Diplomacy.evalDiplomacy(world, state, cid, { type: 'DECLARE_WAR', targetCountryId: c.targetCountryId }, B, T, W);
        if (wEv.ok) { return wEv.apply(ctx); }
      }
      if (optionId === 'FORTIFY') {
        var fNode = c.nodeId || U().capitalOf(state, cid);
        var fEv = Game.War._domestic.evalDomestic(world, state, cid, { type: 'FORTIFY', nodeId: fNode }, B, T, W);
        if (fEv.ok) { return fEv.apply(); }
      }
      return '依廷議按兵不動，靜觀列國動向。';
    }

    if (debate.topic === 'CRISIS_REBEL_DISASTER') {
      if (optionId === 'RELIEF') {
        var rEv = Game.War._domestic.evalDomestic(world, state, cid, { type: 'RELIEF', mode: 'food' }, B, T, W);
        if (rEv.ok) { return rEv.apply(); }
      }
      if (optionId === 'SUPPRESS') {
        var tEv = Game.War._domestic.evalDomestic(world, state, cid, { type: 'TAX' }, B, T, W);
        if (tEv.ok) { return tEv.apply(); }
      }
      return '依廷議節用固本，整飭朝綱。';
    }

    return '已依廷議裁決執行。';
  }

  function applyMinisterCourtImpact(state, playerCid, debate, adoptedMinisterId, chosenOpt, CT) {
    var d = state.court.debate;
    var cd = CD();
    var cc = state.court.countries[playerCid];
    if (!cc || !Array.isArray(cc.ministers)) { return; }

    var activeMap = {};
    cc.ministers.forEach(function (m) {
      if (m.status === 'active') { activeMap[m.id] = m; }
    });

    var speakerStances = {};
    (debate.speakers || []).forEach(function (sp) {
      speakerStances[sp.stance] = true;
      var m = activeMap[sp.ministerId];
      if (!m) { return; }
      if (adoptedMinisterId && sp.ministerId === adoptedMinisterId) {
        m.loyalty = clamp(m.loyalty + cd.DEBATE_ADOPT_LOYALTY_GAIN, 0, 100);
        m.grievance = clamp(m.grievance - cd.DEBATE_ADOPT_GRIEVANCE_RELIEF, 0, 100);
        m.debateInfluence = (m.debateInfluence || 0) + cd.DEBATE_ADOPT_INFLUENCE_GAIN;
      } else if (sp.optionId !== chosenOpt.id) {
        m.loyalty = clamp(m.loyalty - cd.DEBATE_REJECT_LOYALTY_LOSS, 0, 100);
        m.grievance = clamp(m.grievance + cd.DEBATE_REJECT_GRIEVANCE_GAIN, 0, 100);
      }
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
    });

    // 同派系一再被駁回累積怨氣 → 連動 court_rebel_est
    var chosenStance = chosenOpt ? chosenOpt.stance : 'NEUTRAL';
    cd.STANCES.forEach(function (st) {
      if (st === chosenStance) {
        d.factionRejectStreak[st] = 0;
      } else if (speakerStances[st]) {
        d.factionRejectStreak[st] = (d.factionRejectStreak[st] || 0) + 1;
        if (d.factionRejectStreak[st] >= cd.DEBATE_FACTION_STREAK_THRESHOLD) {
          cc.ministers.forEach(function (m) {
            if (m.status === 'active' && Eng().getMinisterStance(m) === st) {
              m.grievance = clamp(m.grievance + cd.DEBATE_FACTION_STREAK_GRIEVANCE, 0, 100);
              m.loyalty = clamp(m.loyalty - cd.DEBATE_FACTION_STREAK_LOYALTY_LOSS, 0, 100);
              m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
            }
          });
        }
      }
    });

    // 更新玩家近期傾向（供佞臣迎合用）
    var tDelta = chosenStance === 'HAWK' ? 1 : (chosenStance === 'DOVE' ? -1 : 0);
    d.tendencyScore = clamp((d.tendencyScore || 0) + tDelta, -cd.TENDENCY_CLAMP, cd.TENDENCY_CLAMP);
    d.playerTendency = d.tendencyScore >= cd.TENDENCY_HAWK_THRESHOLD ? 'hawk'
      : (d.tendencyScore <= cd.TENDENCY_DOVE_THRESHOLD ? 'dove' : 'balanced');
  }

  function evalDebateCommand(world, state, cid, cmd, B, T, W, CT) {
    Eng().ensureDebateState(state);
    var d = state.court.debate;

    if (cmd.type === 'CONVENE_WAR_DEBATE') {
      var tid = cmd.targetCountryId;
      if (!tid || tid === cid || !state.countries[tid] || state.countries[tid].eliminated) {
        return { ok: false, code: 'BAD_TARGET', message: '無效的商戰對象。' };
      }
      var tNm = U().nameOf(world, state, tid);
      return {
        ok: true, code: 'OK',
        preview: '就「是否對' + tNm + '國興兵備戰」召開廷議',
        apply: function (ctx) {
          var rng = ctx.rootRng.fork('debate_war:' + ctx.settledAbsMonth + ':' + tid);
          var res = Eng().conveneCourtDebate(world, state, cid, {
            topic: 'WAR_DECISION',
            title: '對' + tNm + '國戰守廷議',
            summary: '君上召開廷議，商議是否對' + tNm + '國開戰或固守邊備。',
            context: { targetCountryId: tid },
            ignoreCap: Boolean(cmd.ignoreCap),
            replaceActive: true
          }, rng);
          if (!res.ok) { return '今年廷議次數已達上限，未能再召廷議。'; }
          return '已召開對' + tNm + '國戰守廷議，群臣各抒己見。';
        }
      };
    }

    if (cmd.type === 'DECIDE_COURT_DEBATE') {
      var act = d.active;
      if (!act || act.status !== 'pending') {
        return { ok: false, code: 'NO_DEBATE', message: '目前無待拍板的廷議。' };
      }
      var mode = cmd.mode === 'ADOPT' ? 'ADOPT' : 'AUTOCRAT';
      var chosenOpt = null;
      var adoptedSp = null;
      if (mode === 'ADOPT') {
        adoptedSp = act.speakers.filter(function (s) { return s.ministerId === cmd.ministerId; })[0] || null;
        if (!adoptedSp) { return { ok: false, code: 'NO_SPEAKER', message: '找不到該位發言大臣。' }; }
        chosenOpt = act.options.filter(function (o) { return o.id === adoptedSp.optionId; })[0];
      } else {
        chosenOpt = act.options.filter(function (o) { return o.id === cmd.optionId; })[0] || act.options[0];
      }
      if (!chosenOpt) { return { ok: false, code: 'BAD_OPTION', message: '無效的拍板選項。' }; }

      var previewMsg = adoptedSp
        ? ('採納' + adoptedSp.title + adoptedSp.name + '之議：【' + chosenOpt.label + '】')
        : ('乾綱獨斷裁定：【' + chosenOpt.label + '】');

      return {
        ok: true, code: 'OK',
        preview: previewMsg,
        apply: function (ctx) {
          applyMinisterCourtImpact(state, cid, act, adoptedSp ? adoptedSp.ministerId : null, chosenOpt, CT || Game.Court.DEFAULT_CONST);
          if (adoptedSp) { d.stats.adopted += 1; } else { d.stats.autocrat += 1; }

          var refId = (act.context && (act.context.ultimatumId || act.context.proposalId || act.context.summitId)) || act.id;
          var pCdNow = state.countries[cid];
          d.pendingRetro.push({
            debateId: act.id, topic: act.topic, title: act.title,
            absMonth: ctx.settledAbsMonth, refId: refId,
            chosenOptionId: chosenOpt.id,
            targetCountryId: (act.context && act.context.targetCountryId) || null,
            startCities: U().ownedNodes(state, cid).length,
            startOrder: pCdNow ? (pCdNow.publicOrder || 60) : 60,
            speakers: act.speakers.map(function (s) {
              return { ministerId: s.ministerId, name: s.name, optionId: s.optionId, optionLabel: s.optionLabel };
            })
          });
          var opRes = applyOperationForDecision(ctx, act, chosenOpt.id, B, T, W);
          d.active = null;
          return previewMsg + ' → ' + opRes;
        }
      };
    }

    return { ok: false, code: 'UNKNOWN_DEBATE_CMD', message: '未知的廷議命令。' };
  }

  /** B3/C2. 純感知廷議視圖（嚴格隔離真相，能力沿用 court_rebel_est） */
  function buildCourtDebateView(world, state, playerCid) {
    if (!state || !state.court || !state.court.debate) { return null; }
    var d = state.court.debate;
    var act = d.active;
    var activeView = null;

    if (act && act.status === 'pending') {
      var cc = state.court.countries[playerCid];
      var mMap = {};
      if (cc) { cc.ministers.forEach(function (m) { mMap[m.id] = m; }); }
      var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
      var estMod = Game.Exp4b15c && Game.Exp4b15c._rebelEst;

      var speakers = (act.speakers || []).map(function (sp) {
        var m = mMap[sp.ministerId] || null;
        var signs = (m && state.court.signs) ? state.court.signs.filter(function (s) {
          return s.countryId === playerCid && s.ministerId === m.id && s.arriveAbsMonth <= settledAbs;
        }) : [];
        var abRating = (m && estMod) ? estMod.computeAbilityRating(world, state, playerCid, m, signs) : '乙';
        var ds = (m && m.debateStats) ? m.debateStats : { provenRight: 0, provenWrong: 0 };
        return {
          ministerId: sp.ministerId,
          name: sp.name,
          title: sp.title,
          publicImage: sp.publicImage,
          stance: sp.stance,
          stanceLabel: sp.stanceLabel,
          abilityRating: abRating,
          debateStats: { provenRight: ds.provenRight, provenWrong: ds.provenWrong },
          optionId: sp.optionId,
          optionLabel: sp.optionLabel,
          line: sp.line
        };
      });

      activeView = {
        id: act.id,
        topic: act.topic,
        title: act.title,
        summary: act.summary,
        year: act.year,
        month: act.month,
        options: (act.options || []).slice(),
        speakers: speakers,
        rebuttals: (act.rebuttals || []).slice()
      };
    }

    return {
      active: activeView,
      yearDebateCount: d.yearCount ? d.yearCount.count : 0,
      yearDebateMax: CD().DEBATE_MAX_PER_YEAR,
      retroLogs: (d.retroLogs || []).slice(-4).reverse()
    };
  }

  function appendDebateHighlights(items, world, state, playerCid, EC) {
    if (!state || !state.court || !state.court.debate || !EC) { return; }
    var act = state.court.debate.active;
    if (!act || act.status !== 'pending') { return; }
    var Cal = Game.Turn._calendar;
    var B = Game.Balance.DEFAULT_CONST;
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var trunc = Game.Exp4ap._events.truncateHeadline;
    var maxC = EC.HEADLINE_MAX_CHARS || 24;
    items.push({
      id: 'HL_DEB_' + act.id,
      rankType: 'NEW_MEMORIAL',
      badge: '廷議',
      scope: 'player',
      levelLabel: '重大',
      needsDecision: true,
      headline: trunc(act.title, maxC),
      detail: act.summary,
      source: '朝堂廷議',
      asOf: Cal.fromAbsMonth(settledAbs, B),
      absMonth: settledAbs,
      actionTab: 'court',
      actionTargetId: act.id
    });
  }

  Game.CourtDebate._resolve = {
    evalDebateCommand: evalDebateCommand,
    buildCourtDebateView: buildCourtDebateView,
    appendDebateHighlights: appendDebateHighlights
  };
})(window.Game);
