/**
 * logic/diplomacy.js
 * 4A 基礎外交：宣戰（背盟失信、和約禁戰）、求和（和約期限）、提議／回應結盟、盟友求援與回應、承認叛變新國。
 * 嚴禁聯姻／質子／陰謀類（留待 4B）；嚴禁非決定性來源與 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function Ec() { return Game.War._economy; }

  function isHostilePair(world, state, a, b) {
    if (U().activeWar(state, a, b)) { return true; }
    var dr = state.dynamicRelations || {};
    if ((dr[a] && dr[a][b] && dr[a][b].hostile) || (dr[b] && dr[b][a] && dr[b][a].hostile)) { return true; }
    var wr = world.truth.relations || {};
    var rAB = wr[a] && wr[a][b];
    var rBA = wr[b] && wr[b][a];
    return Boolean((rAB && (rAB.hostile || rAB.feud)) || (rBA && (rBA.hostile || rBA.feud)));
  }

  function hasSharedEnemy(world, state, a, b) {
    var ids = U().activeIds(world, state);
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var x = ids[i];
      if (x !== a && x !== b && isHostilePair(world, state, a, x) && isHostilePair(world, state, b, x)) { return true; }
    }
    return false;
  }

  function computeAllyAcceptProb(world, state, fromCid, toCid, W) {
    var fCd = state.countries[fromCid];
    var pers = U().personalityOf(world, state, toCid);
    var prob = W.ALLY_ACCEPT_BASE + ((fCd.credit - 50) / 100) * W.ALLY_ACCEPT_CREDIT_WEIGHT + (W.PERSONALITY_ALLY_MOD[pers] || 0);
    if (hasSharedEnemy(world, state, fromCid, toCid)) { prob += W.ALLY_ACCEPT_SHARED_ENEMY; }
    if (isHostilePair(world, state, fromCid, toCid)) { prob -= W.ALLY_ACCEPT_HOSTILE_PENALTY; }
    var rec = state.war.recognizedRebels[fromCid] || [];
    if (rec.indexOf(toCid) !== -1) { prob += 0.2; }
    return U().clamp(prob, 0.05, 0.92);
  }

  function computePeaceAcceptProb(world, state, fromCid, toCid, war, W) {
    var fCd = state.countries[fromCid];
    var tCd = state.countries[toCid];
    var pers = U().personalityOf(world, state, toCid);
    var ratio = (fCd.troops || 1) / Math.max(1, tCd.troops || 1);
    var dur = Math.max(0, state.absMonth - war.startAbsMonth);
    var prob = W.PEACE_ACCEPT_BASE + (ratio - 1) * W.PEACE_ACCEPT_CONF_WEIGHT + (W.PERSONALITY_PEACE_MOD[pers] || 0);
    if (dur >= W.WAR_FATIGUE_PEACE_MONTHS) { prob += W.PEACE_ACCEPT_FATIGUE_WEIGHT; }
    if (tCd.inFamine) { prob += 0.25; }
    return U().clamp(prob, W.PEACE_ACCEPT_MIN, W.PEACE_ACCEPT_MAX);
  }

  function createWarRecord(ctx, attackerCid, targetCid, reason, wasBetrayal, W) {
    var u = U();
    var state = ctx.state;
    var wid = 'W_' + state.war.nextSeq.war;
    state.war.nextSeq.war += 1;
    var war = { id: wid, sideA: attackerCid, sideB: targetCid, startAbsMonth: ctx.settledAbsMonth, active: true, endAbsMonth: null, reason: reason, battleCount: 0 };
    state.war.wars.push(war);
    state.war.stats.warsDeclared += 1;
    var invP = attackerCid === ctx.playerCountryId || targetCid === ctx.playerCountryId;
    var ev = u.makeEvent(ctx, {
      type: ctx.T.EVENT_TYPES.WAR_DECLARED,
      year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
      countryId: attackerCid, secondaryCountryId: targetCid, severity: invP ? 3 : 2,
      cause: [wasBetrayal ? '背盟宣戰' : (reason || '正式宣戰')],
      truthData: { warId: wid, wasBetrayal: Boolean(wasBetrayal) },
      extraPublicData: { wasBetrayal: Boolean(wasBetrayal) }
    });
    return { war: war, event: ev };
  }

  /** 評估外交命令可行性、預估與 apply(ctx) */
  function evalDiplomacy(world, state, cid, cmd, B, T, W) {
    var u = U();
    var cd = state.countries[cid];
    if (!cd || cd.eliminated) { return { ok: false, code: 'NO_COUNTRY', message: '該國已不存在。' }; }
    var tid = cmd.targetCountryId;
    var tCd = tid ? state.countries[tid] : null;

    if (cmd.type === 'DECLARE_WAR') {
      if (!tid || tid === cid || !tCd || tCd.eliminated) { return { ok: false, code: 'INVALID_TARGET', message: '無效的宣戰目標國。' }; }
      if (u.activeWar(state, cid, tid)) { return { ok: false, code: 'ALREADY_AT_WAR', message: '雙方已在交戰中。' }; }
      var tr = u.activeTruce(state, cid, tid);
      if (tr) { return { ok: false, code: 'TRUCE_ACTIVE', message: '和約尚未期滿（停戰期間不得宣戰）。' }; }
      var al = u.allianceBetween(state, cid, tid);
      var betray = Boolean(al);
      return {
        ok: true, code: 'OK', wasBetrayal: betray,
        preview: '向' + u.nameOf(world, state, tid) + '國宣戰' + (betray ? '（背盟宣戰：盟約即刻破裂，外交信用 -' + W.CREDIT_BETRAY_PENALTY + '）' : ''),
        apply: function (ctx) {
          if (al) {
            al.active = false;
            var pen = Math.min(cd.credit, W.CREDIT_BETRAY_PENALTY);
            cd.credit = u.r2(cd.credit - pen);
            Ec().recordLedger(state, cid, ctx.playerCountryId, 'credit', -pen, '背盟宣戰失信');
            if (Game.Pressure && Game.Pressure._covet) {
              Game.Pressure._covet.recordGrudge(state, tid, cid, ctx.settledAbsMonth, 20, true);
            }
          }
          createWarRecord(ctx, cid, tid, betray ? '背盟宣戰' : '宣戰', betray, W);
          if (Game.Summit && Game.Summit._resolve) {
            Game.Summit._resolve.onWarDeclared(ctx, cid, tid);
          }
          return '已向' + u.nameOf(world, state, tid) + '國宣戰' + (betray ? '（背盟失信）' : '') + '。';
        }
      };
    }

    if (cmd.type === 'PROPOSE_PEACE') {
      if (Game.Exp4b15c && Game.Exp4b15c._peace) {
        return Game.Exp4b15c._peace.evalProposePeace(world, state, cid, cmd, B, T, W);
      }
      var war = tid ? u.activeWar(state, cid, tid) : null;
      if (!war) { return { ok: false, code: 'NOT_AT_WAR', message: '雙方並未交戰，無須求和。' }; }
      var pProb = computePeaceAcceptProb(world, state, cid, tid, war, W);
      return {
        ok: true, code: 'OK', acceptProb: pProb,
        preview: '向' + u.nameOf(world, state, tid) + '國求和（預估對方接受率約 ' + Math.round(pProb * 100) + '%；成約則停戰 ' + W.TRUCE_DURATION_MONTHS + ' 月）',
        apply: function (ctx) {
          var rng = ctx.rootRng.fork('peace:' + ctx.settledAbsMonth + ':' + cid + ':' + tid);
          if (!rng.bool(pProb)) { return u.nameOf(world, state, tid) + '國拒絕求和。'; }
          war.active = false;
          war.endAbsMonth = ctx.settledAbsMonth;
          state.war.truces.push({ id: 'TR_' + state.war.nextSeq.prop, countryA: cid, countryB: tid, startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + W.TRUCE_DURATION_MONTHS, active: true });
          state.war.nextSeq.prop += 1;
          return '已與' + u.nameOf(world, state, tid) + '國簽訂和約，停戰 ' + W.TRUCE_DURATION_MONTHS + ' 月。';
        }
      };
    }

    if (cmd.type === 'PROPOSE_ALLIANCE') {
      if (!tid || tid === cid || !tCd || tCd.eliminated) { return { ok: false, code: 'INVALID_TARGET', message: '無效的結盟對象。' }; }
      if (u.allianceBetween(state, cid, tid)) { return { ok: false, code: 'ALREADY_ALLIED', message: '雙方已有盟約。' }; }
      if (u.activeWar(state, cid, tid)) { return { ok: false, code: 'AT_WAR', message: '交戰中無法結盟。' }; }
      if (u.alliesOf(state, cid).length >= W.MAX_ACTIVE_ALLIANCES) { return { ok: false, code: 'ALLY_CAP', message: '本國盟約已達上限（' + W.MAX_ACTIVE_ALLIANCES + '）。' }; }
      if (u.alliesOf(state, tid).length >= W.MAX_ACTIVE_ALLIANCES) { return { ok: false, code: 'TARGET_ALLY_CAP', message: '對方盟約已達上限。' }; }
      var aProb = computeAllyAcceptProb(world, state, cid, tid, W);
      return {
        ok: true, code: 'OK', acceptProb: aProb,
        preview: '向' + u.nameOf(world, state, tid) + '國提議結盟（預估接受率約 ' + Math.round(aProb * 100) + '%；期限 ' + W.NEW_ALLIANCE_TERM_MONTHS + ' 月）',
        apply: function (ctx) {
          if (tid === ctx.playerCountryId) {
            state.war.proposals.push({
              id: 'PR_' + state.war.nextSeq.prop, kind: 'ALLIANCE', fromCountryId: cid, toCountryId: tid,
              createdAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + W.PROPOSAL_EXPIRE_MONTHS, status: 'pending'
            });
            state.war.nextSeq.prop += 1;
            return u.nameOf(world, state, cid) + '國遣使求盟。';
          }
          var rng = ctx.rootRng.fork('ally:' + ctx.settledAbsMonth + ':' + cid + ':' + tid);
          if (!rng.bool(aProb)) { return u.nameOf(world, state, tid) + '國婉拒結盟。'; }
          var expAbs = ctx.settledAbsMonth + W.NEW_ALLIANCE_TERM_MONTHS;
          var expYM = Game.Turn._calendar.fromAbsMonth(expAbs, B);
          state.alliances.push({
            id: 'AL_' + (state.alliances.length + 1), countryA: cid, countryB: tid, effective: true,
            startAbsMonth: ctx.settledAbsMonth, expireYear: expYM.year, expireMonth: expYM.month, expireAbsMonth: expAbs, active: true
          });
          var invP = cid === ctx.playerCountryId || tid === ctx.playerCountryId;
          u.makeEvent(ctx, {
            type: T.EVENT_TYPES.ALLIANCE_FORMED,
            year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
            countryId: cid, secondaryCountryId: tid, severity: invP ? 2 : 1,
            cause: ['兩國締盟'], truthData: { expireAbsMonth: expAbs }
          });
          return '已與' + u.nameOf(world, state, tid) + '國締結盟約。';
        }
      };
    }

    if (cmd.type === 'RESPOND_PROPOSAL') {
      var pr = state.war.proposals.filter(function (p) { return p.id === cmd.proposalId && p.toCountryId === cid && p.status === 'pending'; })[0];
      if (!pr) { return { ok: false, code: 'NO_PROPOSAL', message: '找不到待回應之外交提議。' }; }
      var accept = Boolean(cmd.accept);
      var kindLbl = pr.kind === 'CALL_ALLY' ? '求援' : (pr.kind === 'PEACE' ? ('求和（' + (pr.termSummary || '單純停戰') + '）') : '結盟提議');
      return {
        ok: true, code: 'OK',
        preview: (accept ? '答應' : '婉拒') + u.nameOf(world, state, pr.fromCountryId) + '國之' + kindLbl,
        apply: function (ctx) {
          if (pr.kind === 'PEACE' && Game.Exp4b15c && Game.Exp4b15c._peace) {
            return Game.Exp4b15c._peace.respondPeaceProposal(ctx, pr, cid, accept, B, T, W);
          }
          pr.status = accept ? 'accepted' : 'rejected';
          if (pr.kind === 'ALLIANCE' && accept) {
            var expAbs = ctx.settledAbsMonth + W.NEW_ALLIANCE_TERM_MONTHS;
            var expYM = Game.Turn._calendar.fromAbsMonth(expAbs, B);
            state.alliances.push({
              id: 'AL_' + (state.alliances.length + 1), countryA: pr.fromCountryId, countryB: cid, effective: true,
              startAbsMonth: ctx.settledAbsMonth, expireYear: expYM.year, expireMonth: expYM.month, expireAbsMonth: expAbs, active: true
            });
            u.makeEvent(ctx, {
              type: T.EVENT_TYPES.ALLIANCE_FORMED, year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
              countryId: pr.fromCountryId, secondaryCountryId: cid, severity: 2, cause: ['兩國締盟'], truthData: { expireAbsMonth: expAbs }
            });
            return '已答應與' + u.nameOf(world, state, pr.fromCountryId) + '國結盟。';
          }
          if (pr.kind === 'CALL_ALLY') {
            if (accept && pr.enemyCountryId && !u.activeWar(state, cid, pr.enemyCountryId)) {
              var g = Math.min(100 - cd.credit, W.CREDIT_HONOR_AID_GAIN);
              cd.credit = u.r2(cd.credit + g);
              Ec().recordLedger(state, cid, ctx.playerCountryId, 'credit', g, '履約馳援盟友');
              createWarRecord(ctx, cid, pr.enemyCountryId, '馳援盟友', false, W);
              return '已答應馳援，並對' + u.nameOf(world, state, pr.enemyCountryId) + '國宣戰。';
            }
            if (!accept) {
              var pen = Math.min(cd.credit, W.CREDIT_REFUSE_AID_PENALTY);
              cd.credit = u.r2(cd.credit - pen);
              Ec().recordLedger(state, cid, ctx.playerCountryId, 'credit', -pen, '拒絕盟友求援');
              u.pushTrigger(state, pr.fromCountryId, T.TRIGGER_TYPES.ALLY_BETRAYED, pr.id, ctx.settledYear, ctx.settledMonth, 'A');
              return '已婉拒求援（外交信用 -' + pen + '）。';
            }
          }
          return '已婉拒提議。';
        }
      };
    }

    if (cmd.type === 'CALL_ALLY') {
      var allyAl = tid ? u.allianceBetween(state, cid, tid) : null;
      if (!allyAl) { return { ok: false, code: 'NOT_ALLIED', message: '對方並非本國盟友。' }; }
      var enemyId = cmd.enemyCountryId;
      if (!enemyId || !u.activeWar(state, cid, enemyId)) { return { ok: false, code: 'NO_WAR', message: '未與指定敵國交戰。' }; }
      if (u.activeWar(state, tid, enemyId)) { return { ok: false, code: 'ALREADY_IN_WAR', message: '盟友已在與該敵交戰。' }; }
      var cdKey = cid + '|' + tid + '|' + enemyId;
      var cdUntil = (state.war && state.war.playerAllyCallCooldowns) ? (state.war.playerAllyCallCooldowns[cdKey] || 0) : 0;
      if (cdUntil > state.absMonth) {
        return { ok: false, code: 'CALL_ALLY_COOLDOWN', message: '近期已遣使約盟共伐此敵，尚須待 ' + (cdUntil - state.absMonth) + ' 個月後方可再催。' };
      }
      var honorProb = U().clamp(W.AID_HONOR_BASE + (cd.credit - 50) / 100 * W.AID_HONOR_CREDIT_WEIGHT - (allyAl.effective ? 0 : 0.4), 0.1, 0.92);
      return {
        ok: true, code: 'OK', honorProb: honorProb,
        preview: '向盟友' + u.nameOf(world, state, tid) + '國求援攻打' + u.nameOf(world, state, enemyId) + '國',
        apply: function (ctx) {
          if (cid === ctx.playerCountryId) {
            var cdMonths = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST && Game.Exp4app.DEFAULT_CONST.CALL_ALLY_PLAYER_COOLDOWN_MONTHS) || 6;
            if (!state.war.playerAllyCallCooldowns) { state.war.playerAllyCallCooldowns = {}; }
            state.war.playerAllyCallCooldowns[cdKey] = ctx.settledAbsMonth + cdMonths;
          }
          if (tid === ctx.playerCountryId) {
            state.war.proposals.push({
              id: 'PR_' + state.war.nextSeq.prop, kind: 'CALL_ALLY', fromCountryId: cid, toCountryId: tid, enemyCountryId: enemyId,
              createdAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + W.PROPOSAL_EXPIRE_MONTHS, status: 'pending'
            });
            state.war.nextSeq.prop += 1;
            return '已向玩家盟友發送求援。';
          }
          var rng = ctx.rootRng.fork('aid:' + ctx.settledAbsMonth + ':' + cid + ':' + tid);
          if (rng.bool(honorProb) && !u.activeTruce(state, tid, enemyId)) {
            tCd.credit = Math.min(100, u.r2(tCd.credit + W.CREDIT_HONOR_AID_GAIN));
            createWarRecord(ctx, tid, enemyId, '應盟友求援宣戰', false, W);
            return u.nameOf(world, state, tid) + '國慨然應援，對敵宣戰！';
          }
          tCd.credit = Math.max(0, u.r2(tCd.credit - W.CREDIT_REFUSE_AID_PENALTY));
          u.pushTrigger(state, cid, T.TRIGGER_TYPES.ALLY_BETRAYED, 'REFUSE_' + tid, ctx.settledYear, ctx.settledMonth, 'A');
          return u.nameOf(world, state, tid) + '國藉故推託，拒絕出兵。';
        }
      };
    }

    if (cmd.type === 'RECOGNIZE_REBEL') {
      var dynC = state.dynamicCountries && tid ? state.dynamicCountries[tid] : null;
      if (!dynC || !tCd || tCd.eliminated) { return { ok: false, code: 'NOT_REBEL', message: '指定對象並非現存叛變新國。' }; }
      var recList = state.war.recognizedRebels[cid] || [];
      if (recList.indexOf(tid) !== -1) { return { ok: false, code: 'ALREADY_RECOGNIZED', message: '本國已承認該叛變新國。' }; }
      return {
        ok: true, code: 'OK',
        preview: '承認' + dynC.name + '國（提高與其結盟成功率，但會與其原宗主' + u.nameOf(world, state, dynC.parentCountryId) + '國交惡）',
        apply: function () {
          if (!state.war.recognizedRebels[cid]) { state.war.recognizedRebels[cid] = []; }
          state.war.recognizedRebels[cid].push(tid);
          if (dynC.parentCountryId && dynC.parentCountryId !== cid) {
            if (!state.dynamicRelations[dynC.parentCountryId]) { state.dynamicRelations[dynC.parentCountryId] = {}; }
            state.dynamicRelations[dynC.parentCountryId][cid] = { hostile: true };
          }
          return '已正式承認' + dynC.name + '國。';
        }
      };
    }

    if (cmd.type === 'PROPOSE_COALITION' && Game.Coalition && Game.Coalition._engine) {
      return Game.Coalition._engine.evalProposeCoalition(world, state, cid, cmd, B, T, W);
    }
    if (cmd.type === 'RESPOND_ULTIMATUM' && Game.Pressure && Game.Pressure._ultimatum) {
      return Game.Pressure._ultimatum.evalRespondUltimatum(world, state, cid, cmd, B, T, W);
    }
    if (cmd.type === 'START_NEGOTIATION' && Game.Negotiation && Game.Negotiation._engine) {
      return Game.Negotiation._engine.evalStartNegotiation(world, state, cid, cmd, B, T, W);
    }
    if (cmd.type === 'NEGOTIATION_ACTION' && Game.Negotiation && Game.Negotiation._engine) {
      return Game.Negotiation._engine.evalNegotiationAction(world, state, cid, cmd, B, T, W);
    }
    if (cmd.type === 'CLOSE_NEGOTIATION' && Game.Negotiation && Game.Negotiation._engine) {
      return Game.Negotiation._engine.evalCloseNegotiation(state);
    }
    if (['RESPOND_SUMMIT_INVITE', 'SUMMIT_DARK_DEAL', 'ENTER_SUMMIT_SESSION', 'SUMMIT_ADVANCE_SESSION', 'CLOSE_SUMMIT', 'HEGEMON_CALL_ARMS', 'BREAK_SUMMIT_PACT'].indexOf(cmd.type) !== -1 &&
        Game.Summit && Game.Summit._resolve) {
      return Game.Summit._resolve.evalSummitCommand(world, state, cid, cmd, B, T, W);
    }
    if ((cmd.type === 'DECIDE_COURT_DEBATE' || cmd.type === 'CONVENE_WAR_DEBATE') && Game.CourtDebate && Game.CourtDebate._resolve) {
      return Game.CourtDebate._resolve.evalDebateCommand(world, state, cid, cmd, B, T, W, Game.Court.DEFAULT_CONST);
    }

    return { ok: false, code: 'UNKNOWN_CMD', message: '不支援的外交命令。' };
  }

  /** 每月外交例行結算：和約到期、逾期提議清理、叛變新國自動與原宗主開戰（裁定 4） */
  function stepDiplomacyMonth(ctx, W) {
    var u = U();
    var state = ctx.state;
    var expiredPlayerTruces = [];
    var i;
    // 裁定 4：叛變新國一成立即自動與原宗主交戰
    var dynIds = Object.keys(state.dynamicCountries || {}).sort(u.compareIds);
    for (i = 0; i < dynIds.length; i += 1) {
      var dcid = dynIds[i];
      var dc = state.dynamicCountries[dcid];
      if (!state.war.rebelWarsDone[dcid] && dc && dc.parentCountryId && state.countries[dcid] && !state.countries[dcid].eliminated) {
        state.war.rebelWarsDone[dcid] = true;
        if (!u.activeWar(state, dc.parentCountryId, dcid)) {
          createWarRecord(ctx, dc.parentCountryId, dcid, '討伐叛變新國', false, W);
        }
      }
    }
    // 和約到期
    for (i = 0; i < state.war.truces.length; i += 1) {
      var tr = state.war.truces[i];
      if (tr.active && tr.expireAbsMonth <= ctx.settledAbsMonth) {
        tr.active = false;
        if (tr.countryA === ctx.playerCountryId || tr.countryB === ctx.playerCountryId) {
          expiredPlayerTruces.push(tr);
        }
      }
    }
    // 逾期外交提議
    var pendingPlayerCalls = [];
    for (i = 0; i < state.war.proposals.length; i += 1) {
      var pr = state.war.proposals[i];
      if (pr.status === 'pending' && pr.expireAbsMonth <= ctx.settledAbsMonth) {
        pr.status = 'expired';
      } else if (pr.status === 'pending' && pr.toCountryId === ctx.playerCountryId && pr.kind === 'CALL_ALLY' && pr.createdAbsMonth === ctx.settledAbsMonth) {
        pendingPlayerCalls.push(pr);
      }
    }
    return { expiredPlayerTruces: expiredPlayerTruces, pendingPlayerCalls: pendingPlayerCalls };
  }

  Game.Diplomacy = {
    evalDiplomacy: evalDiplomacy,
    stepDiplomacyMonth: stepDiplomacyMonth,
    createWarRecord: createWarRecord,
    isHostilePair: isHostilePair,
    computeAllyAcceptProb: computeAllyAcceptProb,
    computePeaceAcceptProb: computePeaceAcceptProb
  };
})(window.Game);
