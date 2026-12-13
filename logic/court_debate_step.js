/**
 * logic/court_debate_step.js
 * 從 court_debate_engine.js 拆出：月度廷議觸發、事後回饋結算與歷史修剪（保單檔 ≤ 340 行）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function CD() { return Game.CourtDebate.DEFAULT_CONST; }
  function Tpl() { return Game.CourtDebate._templates; }

  function evaluateRealizedBestOption(state, pCid, pr, absMonth) {
    var cd = CD();
    var pCd = state.countries[pCid];
    var nowCities = U().ownedNodes(state, pCid).length;
    var nowOrder = pCd ? (pCd.publicOrder || 60) : 60;
    var cityDelta = nowCities - (pr.startCities || nowCities);

    if (pr.topic === 'ULTIMATUM' && state.war && state.war.pressure) {
      var ul = (state.war.pressure.ultimatums || []).filter(function (x) { return x.id === pr.refId; })[0];
      if (ul && ul.status !== 'pending' && ul.status !== 'negotiating') {
        var negWon = (ul.status === 'withdrawn');
        var noWar = !pr.targetCountryId || !U().activeWar(state, pCid, pr.targetCountryId);
        return {
          done: true,
          bestOpt: negWon ? 'NEGOTIATE' : (ul.status === 'accepted' ? 'ACCEPT' : (noWar ? 'NEGOTIATE' : (cityDelta >= 0 ? 'REJECT' : 'NEGOTIATE')))
        };
      }
      return { done: false, bestOpt: pr.chosenOptionId };
    }

    if (pr.topic === 'SUMMIT_INVITE' && state.war && state.war.summit) {
      if (!state.war.summit.active || state.war.summit.active.id !== pr.refId) {
        var hasPact = (state.war.summit.pacts || []).some(function (p) { return p.summitId === pr.refId && p.memberIds.indexOf(pCid) !== -1; });
        return { done: true, bestOpt: hasPact ? 'ATTEND' : 'DECLINE' };
      }
      return { done: false, bestOpt: pr.chosenOptionId };
    }

    if (pr.topic === 'WAR_DECISION') {
      if ((absMonth - pr.absMonth) < cd.DEBATE_RETRO_WAR_MONTHS) { return { done: false, bestOpt: pr.chosenOptionId }; }
      var inWar = pr.targetCountryId && U().activeWar(state, pCid, pr.targetCountryId);
      var bestWar = cityDelta > 0 ? 'DECLARE_WAR' : (cityDelta < 0 || inWar ? 'FORTIFY' : 'HOLD');
      return { done: true, bestOpt: bestWar };
    }

    if ((absMonth - pr.absMonth) < cd.DEBATE_RETRO_CRISIS_MONTHS) { return { done: false, bestOpt: pr.chosenOptionId }; }
    var orderDelta = nowOrder - (pr.startOrder || nowOrder);
    return { done: true, bestOpt: orderDelta >= 0 ? 'RELIEF' : 'CONSERVE' };
  }

  /** B5. 事後事實回饋檢查（僅依已發生的結果回顧，不預洩未來真相） */
  function settleRetrospectives(ctx, d) {
    var state = ctx.state;
    var keep = [];
    var i;
    for (i = 0; i < d.pendingRetro.length; i += 1) {
      var pr = d.pendingRetro[i];
      var evalRes = evaluateRealizedBestOption(state, ctx.playerCountryId, pr, ctx.settledAbsMonth);
      if (!evalRes.done) { keep.push(pr); continue; }
      var bestActualOpt = evalRes.bestOpt;

      var cc = state.court.countries[ctx.playerCountryId];
      var mMap = {};
      if (cc) { cc.ministers.forEach(function (m) { mMap[m.id] = m; }); }

      (pr.speakers || []).forEach(function (sp) {
        var isRight = sp.optionId === bestActualOpt;
        var m = mMap[sp.ministerId];
        if (m) {
          if (!m.debateStats) { m.debateStats = { provenRight: 0, provenWrong: 0 }; }
          if (isRight) { m.debateStats.provenRight += 1; } else { m.debateStats.provenWrong += 1; }
        }
      });

      var leadSp = pr.speakers && pr.speakers[0];
      if (leadSp) {
        var rightFlag = leadSp.optionId === bestActualOpt;
        var text = Tpl().formatRetro(rightFlag, {
          minister: leadSp.name, topic: pr.title, optLabel: leadSp.optionLabel
        });
        d.retroLogs.push({
          id: 'RET_' + pr.debateId, year: ctx.settledYear, month: ctx.settledMonth,
          absMonth: ctx.settledAbsMonth, ministerName: leadSp.name, isRight: rightFlag, text: text
        });
        if (Game.Coalition && Game.Coalition._engine) {
          Game.Coalition._engine.pushPlayerNotice(
            state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth,
            'MEMORIAL_DELAYED', '廷議事後驗證', text
          );
        }
      }
    }
    d.pendingRetro = keep;
  }

  function stepCourtDebateMonth(ctx, warStep, summitStep, baseEvents, courtEvents) {
    var state = ctx.state;
    var eng = Game.CourtDebate._engine;
    eng.ensureDebateState(state);
    var d = state.court.debate;
    var out = { debateOpened: false, debateId: null, title: '' };

    if (d.active && d.active.status === 'pending' && ctx.settledAbsMonth > d.active.absMonth) {
      d.active = null;
    }

    settleRetrospectives(ctx, d);

    if (d.active) { return out; }
    var pCid = ctx.playerCountryId;
    var rng = ctx.rootRng.fork('debate_m:' + ctx.settledAbsMonth + ':' + pCid);
    var spec = null;

    var ults = (warStep && warStep.pressureStep && warStep.pressureStep.newUltimatums) || [];
    if (ults.length > 0) {
      spec = {
        topic: 'ULTIMATUM',
        title: ults[0].fromName + '國遣使勒索・廷議應對',
        summary: ults[0].fromName + '國勒索「' + ults[0].termSummary + '」，請朝堂議決對策。',
        context: { ultimatumId: ults[0].id, targetCountryId: ults[0].fromCountryId }
      };
    } else if (summitStep && summitStep.invited) {
      spec = {
        topic: 'SUMMIT_INVITE',
        title: summitStep.convenerName + '國邀赴會盟・朝堂議決',
        summary: summitStep.convenerName + '國發檄召會，群臣議定赴會或辭卻。',
        context: { summitId: summitStep.inviteId, targetCountryId: state.war.summit.active ? state.war.summit.active.convenerId : null }
      };
    } else if (warStep && ((warStep.pendingPlayerPeaceProposals && warStep.pendingPlayerPeaceProposals.length > 0) ||
        (warStep.pendingPlayerCalls && warStep.pendingPlayerCalls.length > 0))) {
      var pr = (warStep.pendingPlayerPeaceProposals && warStep.pendingPlayerPeaceProposals[0]) || warStep.pendingPlayerCalls[0];
      var fNm = U().nameOf(ctx.world, state, pr.fromCountryId);
      spec = {
        topic: 'DIPLOMACY_PROPOSAL',
        title: fNm + '國遣使求議・朝堂斟酌',
        summary: fNm + '國使節至朝，請諸卿議決應允、議和或堅拒。',
        context: { proposalId: pr.id, targetCountryId: pr.fromCountryId }
      };
    } else {
      var hasCrisis = (courtEvents || []).some(function (e) { return e.countryId === pCid && e.type === 'REBELLION'; }) ||
        (baseEvents || []).some(function (e) { return e.countryId === pCid && (e.severity >= 3 || e.type === 'FAMINE'); });
      if (hasCrisis) {
        spec = {
          topic: 'CRISIS_REBEL_DISASTER',
          title: '境內變故災荒・弭患廷議',
          summary: '國境新遭變故／災荒，朝臣共議賑撫、節用或嚴令彈壓之策。',
          context: {}
        };
      } else if (warStep && warStep.pressureStep && warStep.pressureStep.newMassingWarnings && warStep.pressureStep.newMassingWarnings.length > 0) {
        var mw = warStep.pressureStep.newMassingWarnings[0];
        spec = {
          topic: 'WAR_DECISION',
          title: mw.aggressorName + '軍屯邊・戰守廷議',
          summary: mw.aggressorName + '國屯兵邊境，群臣議定興兵迎擊或固守備戰。',
          context: { targetCountryId: mw.aggressorId, nodeId: mw.targetNodeId }
        };
      }
    }

    if (spec) {
      var res = eng.conveneCourtDebate(ctx.world, state, pCid, spec, rng);
      if (res.ok && res.debate) {
        out.debateOpened = true;
        out.debateId = res.debate.id;
        out.title = res.debate.title;
      }
    }
    return out;
  }

  function pruneDebateHistory(state) {
    if (!state || !state.court || !state.court.debate) { return; }
    var cd = CD();
    var d = state.court.debate;
    if (d.pendingRetro.length > cd.DEBATE_PENDING_RETRO_MAX) {
      d.pendingRetro = d.pendingRetro.slice(d.pendingRetro.length - cd.DEBATE_PENDING_RETRO_MAX);
    }
    if (d.retroLogs.length > cd.DEBATE_RETRO_LOG_MAX) {
      d.retroLogs = d.retroLogs.slice(d.retroLogs.length - cd.DEBATE_RETRO_LOG_MAX);
    }
  }

  Game.CourtDebate._step = {
    settleRetrospectives: settleRetrospectives,
    stepCourtDebateMonth: stepCourtDebateMonth,
    pruneDebateHistory: pruneDebateHistory
  };
})(window.Game);
