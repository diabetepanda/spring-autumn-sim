/**
 * logic/negotiation_resolve.js
 * 4B-4 B5 談判結案後果執行與條款調整（從 negotiation_engine.js 拆出以保單檔 ≤ 340 行）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function NC() { return Game.Negotiation.DEFAULT_CONST; }

  function pickEnvoy(state, playerCid, ministerId) {
    var cc = state.court && state.court.countries ? state.court.countries[playerCid] : null;
    if (!cc || !Array.isArray(cc.ministers)) {
      return { id: null, name: '行人官', title: '行人', ability: 50 };
    }
    var actives = cc.ministers.filter(function (m) { return m.status === 'active'; });
    if (ministerId) {
      var found = actives.filter(function (m) { return m.id === ministerId; })[0];
      if (found) { return found; }
    }
    actives.sort(function (a, b) {
      var sa = (a.ability || 45) + (a.publicImage === '深謀之士' || a.publicImage === '圓滑老臣' ? 12 : 0);
      var sb = (b.ability || 45) + (b.publicImage === '深謀之士' || b.publicImage === '圓滑老臣' ? 12 : 0);
      if (sb !== sa) { return sb - sa; }
      return U().compareIds(a.id, b.id);
    });
    return actives[0] || { id: null, name: '行人官', title: '行人', ability: 50 };
  }

  function applyDealOutcome(ctx, sess, B, T, W) {
    var state = ctx.state;
    var u = U();
    var pCid = ctx.playerCountryId;
    var aiCid = sess.aiCountryId;
    var aiName = u.nameOf(ctx.world, state, aiCid);

    if (sess.kind === 'ULTIMATUM') {
      var ult = (state.war.pressure && state.war.pressure.ultimatums || []).filter(function (x) {
        return x.id === sess.ultimatumId;
      })[0];
      if (ult) {
        var scale = sess.concedeCount > 0 ? 1.0 : Math.max(0.6, 1.0 - sess.firmCount * 0.15);
        var txt = Game.Pressure._ultimatum.applyUltimatumTerms(ctx, ult, scale, B, T, W);
        return '談判成交！' + aiName + '國撤還大軍（' + txt + '）。';
      }
      return '談判成交，邊境解圍。';
    }

    if (sess.kind === 'PEACE') {
      var war = u.activeWar(state, aiCid, pCid);
      if (sess.proposalId) {
        (state.war.proposals || []).forEach(function (pr) {
          if (pr.id === sess.proposalId) { pr.status = 'accepted'; }
        });
      }
      if (!war) { return '雙方既無戰事，和議自然作罷。'; }
      var terms = sess.peaceTerms || { termType: 'WHITE_PEACE', direction: 'none', summary: '單純停戰' };
      var msg = Game.Exp4b15c._peace.executePeaceSettlement(ctx, sess.fromCountryId, sess.toCountryId, war, terms, B, T, W);
      if (Game.Exp4ap && Game.Exp4ap._rel) {
        Game.Exp4ap._rel.setDiplomacyEdge(state, pCid, aiCid, 'wary', '第' + ctx.settledYear + '年' + ctx.settledMonth + '月談判議和', ctx.settledYear, ctx.settledMonth);
      }
      return msg;
    }

    // ALLIANCE
    if (sess.proposalId) {
      (state.war.proposals || []).forEach(function (pr) {
        if (pr.id === sess.proposalId) { pr.status = 'accepted'; }
      });
    }
    if (!u.allianceBetween(state, pCid, aiCid) && !u.activeWar(state, pCid, aiCid)) {
      var expAbs = ctx.settledAbsMonth + W.NEW_ALLIANCE_TERM_MONTHS;
      var expYM = Game.Turn._calendar.fromAbsMonth(expAbs, B);
      state.alliances.push({
        id: 'AL_' + (state.alliances.length + 1),
        countryA: pCid, countryB: aiCid, effective: true,
        startAbsMonth: ctx.settledAbsMonth, expireYear: expYM.year, expireMonth: expYM.month,
        expireAbsMonth: expAbs, active: true
      });
      u.makeEvent(ctx, {
        type: T.EVENT_TYPES.ALLIANCE_FORMED,
        year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
        countryId: pCid, secondaryCountryId: aiCid, severity: 2,
        cause: ['談判締盟'], truthData: { expireAbsMonth: expAbs }
      });
      if (Game.Exp4ap && Game.Exp4ap._rel) {
        Game.Exp4ap._rel.setDiplomacyEdge(state, pCid, aiCid, 'allied', '第' + ctx.settledYear + '年' + ctx.settledMonth + '月談判締盟', ctx.settledYear, ctx.settledMonth);
      }
    }
    return '談判成交！已與' + aiName + '國締結盟約。';
  }

  function applyBrokenOutcome(ctx, sess, reasonCode, B, T, W) {
    var state = ctx.state;
    var u = U();
    var pCid = ctx.playerCountryId;
    var aiCid = sess.aiCountryId;
    var aiName = u.nameOf(ctx.world, state, aiCid);

    if (sess.kind === 'ULTIMATUM') {
      var ult = (state.war.pressure && state.war.pressure.ultimatums || []).filter(function (x) {
        return x.id === sess.ultimatumId;
      })[0];
      if (ult) {
        ult.status = 'rejected';
        Game.Pressure._ultimatum.launchWarFromMassing(ctx, ult.fromCountryId, pCid, ult.targetNodeId, ult.massingId, '勒索談判破裂開戰', W);
        Game.Pressure._ultimatum.syncPerceivedUltimatums(state);
      }
      return '談判破裂！' + aiName + '國怒而發兵宣戰！';
    }

    if (sess.kind === 'PEACE') {
      if (sess.proposalId) {
        (state.war.proposals || []).forEach(function (pr) {
          if (pr.id === sess.proposalId && pr.status === 'pending') { pr.status = 'rejected'; }
        });
      }
      return '和談破裂！與' + aiName + '國戰事仍將繼續。';
    }

    // ALLIANCE broken -> reduce favorability
    if (sess.proposalId) {
      (state.war.proposals || []).forEach(function (pr) {
        if (pr.id === sess.proposalId && pr.status === 'pending') { pr.status = 'rejected'; }
      });
    }
    if (!state.dynamicRelations[aiCid]) { state.dynamicRelations[aiCid] = {}; }
    state.dynamicRelations[aiCid][pCid] = { hostile: reasonCode === 'BLUFF_EXPOSED' };
    Game.Pressure._covet.recordGrudge(state, aiCid, pCid, ctx.settledAbsMonth, reasonCode === 'BLUFF_EXPOSED' ? 14 : 8, false);
    if (Game.Exp4ap && Game.Exp4ap._rel) {
      Game.Exp4ap._rel.setDiplomacyEdge(
        state, pCid, aiCid,
        reasonCode === 'BLUFF_EXPOSED' ? 'hostile' : 'wary',
        '第' + ctx.settledYear + '年' + ctx.settledMonth + '月結盟談判破裂',
        ctx.settledYear, ctx.settledMonth
      );
    }
    return '結盟談判破裂，' + aiName + '國使臣拂袖而去（好感下降）。';
  }

  function applyWithdrawnOutcome(ctx, sess) {
    var state = ctx.state;
    var u = U();
    var aiCid = sess.aiCountryId;
    var aiName = u.nameOf(ctx.world, state, aiCid);

    if (sess.kind === 'ULTIMATUM') {
      var ult = (state.war.pressure && state.war.pressure.ultimatums || []).filter(function (x) {
        return x.id === sess.ultimatumId;
      })[0];
      if (ult) {
        ult.status = 'withdrawn';
        Game.Pressure._ultimatum.clearMassingAndAlert(state, ult.massingId, 'withdrawn');
        state.war.truces.push({
          id: 'TR_' + state.war.nextSeq.prop, countryA: ult.fromCountryId, countryB: ctx.playerCountryId,
          startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + Game.Pressure.DEFAULT_CONST.ULTIMATUM_WITHDRAW_TRUCE_MONTHS, active: true
        });
        state.war.nextSeq.prop += 1;
        Game.Pressure._ultimatum.syncPerceivedUltimatums(state);
      }
      return aiName + '國忌憚我軍聲勢，主動撤回勒索並自邊境退兵！';
    }
    if (sess.proposalId) {
      (state.war.proposals || []).forEach(function (pr) {
        if (pr.id === sess.proposalId && pr.status === 'pending') { pr.status = 'rejected'; }
      });
    }
    return aiName + '國撤回此番交涉，各自罷手。';
  }

  function recordOutcome(state, sess, summary) {
    if (!state.war || !state.war.negotiation) { return; }
    var rec = {
      id: sess.id, kind: sess.kind, aiCountryId: sess.aiCountryId,
      status: sess.status, summary: summary,
      year: state.year, month: state.month
    };
    state.war.negotiation.recentOutcomes.push(rec);
    var cap = NC().MAX_RECENT_OUTCOMES;
    if (state.war.negotiation.recentOutcomes.length > cap) {
      state.war.negotiation.recentOutcomes = state.war.negotiation.recentOutcomes.slice(-cap);
    }
  }

  Game.Negotiation._resolve = {
    pickEnvoy: pickEnvoy,
    applyDealOutcome: applyDealOutcome,
    applyBrokenOutcome: applyBrokenOutcome,
    applyWithdrawnOutcome: applyWithdrawnOutcome,
    recordOutcome: recordOutcome
  };
})(window.Game);
