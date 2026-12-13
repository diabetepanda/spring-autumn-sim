/**
 * logic/summit_resolve.js
 * 4B-5「諸侯會盟」三議程表決、退席、盟主號召出兵與背盟處理（保單檔 ≤ 340 行）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function SC() { return Game.Summit.DEFAULT_CONST; }
  function Eng() { return Game.Summit._engine; }
  function DD() { return Game.Summit._darkDeal; }

  function applyBetrayalPenalty(ctx, betrayerCid, victimCid, reason) {
    var state = ctx.state;
    var u = U();
    var sc = SC();
    var bCd = state.countries[betrayerCid];
    if (bCd) {
      var pen = Math.min(bCd.credit, sc.SUMMIT_BETRAY_CREDIT_PENALTY);
      bCd.credit = u.r2(bCd.credit - pen);
      if (Game.War._economy) {
        Game.War._economy.recordLedger(state, betrayerCid, ctx.playerCountryId, 'credit', -pen, reason || '背棄會盟盟約');
      }
    }
    if (victimCid && victimCid !== betrayerCid && Game.Pressure && Game.Pressure._covet) {
      Game.Pressure._covet.recordGrudge(state, victimCid, betrayerCid, ctx.settledAbsMonth, sc.SUMMIT_BETRAY_GRUDGE_DELTA, true);
    }
    if (Game.Coalition && Game.Coalition._engine && victimCid) {
      Game.Coalition._engine.setHostileFriction(state, betrayerCid, victimCid, ctx.settledYear, ctx.settledMonth, reason || '背棄盟約', ctx.playerCountryId);
    }
    if (state.war && state.war.summit && state.war.summit.stats) {
      state.war.summit.stats.betrayals += 1;
    }
    if (Game.Coalition && Game.Coalition._engine && (betrayerCid === ctx.playerCountryId || victimCid === ctx.playerCountryId)) {
      var bNm = u.nameOf(ctx.world, state, betrayerCid);
      var vNm = victimCid ? u.nameOf(ctx.world, state, victimCid) : '盟邦';
      Game.Coalition._engine.pushPlayerNotice(
        state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth,
        'COALITION_BETRAY', bNm + '國背棄會盟盟約',
        bNm + '國違反與' + vNm + '國之會盟約定（' + (reason || '擅背盟誓') + '），天下共嗤其失信。'
      );
    }
  }

  function advanceSummitSession(ctx, summit, cid, cmd, W) {
    var state = ctx.state;
    var world = ctx.world;
    var sc = SC();
    var u = U();
    var stance = cmd.stance || 'SUPPORT';

    if (stance === 'WALK_OUT') {
      var pCd = state.countries[cid];
      if (pCd) { pCd.credit = Math.max(0, u.r2(pCd.credit - sc.WALK_OUT_CREDIT_PENALTY)); }
      if (Game.Pressure && Game.Pressure._covet) {
        summit.inviteeIds.forEach(function (oid) {
          if (oid !== cid) { Game.Pressure._covet.recordGrudge(state, oid, cid, ctx.settledAbsMonth, sc.WALK_OUT_GRUDGE_DELTA, false); }
        });
      }
      summit.playerAttending = false;
      var bg = Eng().resolveBackgroundSummit(ctx, summit, W);
      summit.phase = 'SUMMARY';
      summit.summaryText = '我國當場退席（外交信譽 -' + sc.WALK_OUT_CREDIT_PENALTY + '，與會國生怨）。' + bg.summary;
      return { ok: true, msg: summit.summaryText };
    }

    if (summit.stage === 1) {
      var candId = cmd.candidateId || cid;
      if (stance === 'OPPOSE' && candId === summit.convenerId) { candId = cid; }
      if (stance === 'OBJECT') { summit.voteMods[cid] = (summit.voteMods[cid] || 0) + 0.5; }
      var votes = DD().computeHegemonVotes(world, state, summit, candId);
      summit.hegemonId = votes[0] ? votes[0].countryId : summit.convenerId;
      summit.stage = 2;
      DD().prepareStageContent(world, state, summit, cid);
      return { ok: true, msg: '議程一結束：眾諸侯推舉' + u.nameOf(world, state, summit.hegemonId) + '國為盟主。' };
    }

    if (summit.stage === 2) {
      var clause = sc.PACT_CLAUSES.indexOf(cmd.clause) !== -1 ? cmd.clause : 'NON_AGGRESSION';
      var wTgt = cmd.warTargetId || null;
      if (clause === 'JOINT_WAR' && (!wTgt || !state.countries[wTgt] || state.countries[wTgt].eliminated || wTgt === cid)) {
        var foes = u.activeIds(world, state).filter(function (x) { return summit.inviteeIds.indexOf(x) === -1; });
        wTgt = foes[0] || null;
        if (!wTgt) { clause = 'NON_AGGRESSION'; }
      }
      if (stance === 'OPPOSE') { clause = 'NON_AGGRESSION'; wTgt = null; }
      summit.chosenClause = clause;
      summit.warTargetId = wTgt;
      summit.stage = 3;
      DD().prepareStageContent(world, state, summit, cid);
      return { ok: true, msg: '議程二議定條款：「' + sc.PACT_CLAUSE_LABELS[clause] + '」。' };
    }

    var sigs = summit.inviteeIds.filter(function (x) { return x !== cid || stance !== 'OPPOSE'; });
    if (sigs.indexOf(summit.hegemonId) === -1) { sigs.unshift(summit.hegemonId); }
    summit.signatories = sigs;
    var res = Eng().finalizePactAndRecord(
      ctx, summit, summit.hegemonId || summit.convenerId,
      summit.chosenClause || 'NON_AGGRESSION', summit.warTargetId, sigs, W
    );
    summit.phase = 'SUMMARY';
    summit.summaryText = res.summary;
    return { ok: true, msg: res.summary };
  }

  function evalSummitCommand(world, state, cid, cmd, B, T, W) {
    Eng().ensureSummitState(state);
    var s = state.war.summit;
    var u = U();
    var sc = SC();
    var act = s.active;

    if (cmd.type === 'RESPOND_SUMMIT_INVITE') {
      if (!act || act.phase !== 'INVITE') { return { ok: false, code: 'NO_INVITE', message: '目前無待回覆的會盟邀請。' }; }
      var accept = Boolean(cmd.accept);
      return {
        ok: true, code: 'OK',
        preview: accept ? ('赴「' + act.place + '之會」，進入會前暗盤籌備') : ('辭卻' + act.convenerName + '國會盟邀請（使對方不滿）'),
        apply: function (ctx) {
          if (accept) {
            act.phase = 'PREP';
            act.playerAttending = true;
            s.stats.playerAttended += 1;
            return '已應邀赴「' + act.place + '之會」，可於會前展開暗盤折衝。';
          }
          act.playerAttending = false;
          var pCd = state.countries[cid];
          if (pCd) { pCd.credit = Math.max(0, u.r2(pCd.credit - sc.SUMMIT_DECLINE_CREDIT_PENALTY)); }
          if (Game.Pressure && Game.Pressure._covet) {
            Game.Pressure._covet.recordGrudge(state, act.convenerId, cid, ctx.settledAbsMonth, sc.SUMMIT_DECLINE_GRUDGE_DELTA, false);
          }
          var bg = Eng().resolveBackgroundSummit(ctx, act, W);
          s.active = null;
          return '已謝絕赴會（召集國生怨）。' + bg.summary;
        }
      };
    }

    if (cmd.type === 'SUMMIT_DARK_DEAL') {
      if (!act || act.phase !== 'PREP') { return { ok: false, code: 'NO_PREP', message: '目前不在會前暗盤階段。' }; }
      return {
        ok: true, code: 'OK',
        preview: (sc.DARK_DEAL_LABELS[cmd.action] || '暗盤') + '：' + u.nameOf(world, state, cmd.targetCountryId) + '國',
        apply: function (ctx) {
          var r = DD().resolveDarkDealAction(ctx, act, cid, cmd);
          if (!r.ok) { throw new Error(r.message); }
          return r.msg;
        }
      };
    }

    if (cmd.type === 'ENTER_SUMMIT_SESSION') {
      if (!act || act.phase !== 'PREP') { return { ok: false, code: 'NO_PREP', message: '目前無法開議。' }; }
      return {
        ok: true, code: 'OK', preview: '結束會前折衝，立即登壇開議',
        apply: function () {
          act.phase = 'SESSION';
          act.stage = 1;
          DD().prepareStageContent(world, state, act, cid);
          return '諸侯登壇，「' + act.place + '之會」正式開議！';
        }
      };
    }

    if (cmd.type === 'SUMMIT_ADVANCE_SESSION') {
      if (!act || act.phase !== 'SESSION') { return { ok: false, code: 'NO_SESSION', message: '目前不在會盟議程中。' }; }
      return {
        ok: true, code: 'OK',
        preview: '於會盟第 ' + act.stage + ' 議程表決：' + (sc.STANCE_LABELS[cmd.stance] || '表態'),
        apply: function (ctx) { return advanceSummitSession(ctx, act, cid, cmd, W).msg; }
      };
    }

    if (cmd.type === 'CLOSE_SUMMIT') {
      return {
        ok: true, code: 'OK', preview: '結束會盟總覽',
        apply: function () { if (s.active && s.active.phase === 'SUMMARY') { s.active = null; } return '已結束會盟總覽。'; }
      };
    }

    if (cmd.type === 'HEGEMON_CALL_ARMS') {
      var pact = s.pacts.filter(function (p) { return p.active && p.hegemonId === cid; })[0];
      var tid = cmd.targetCountryId;
      if (!pact) { return { ok: false, code: 'NOT_HEGEMON', message: '本國目前並非有效會盟之盟主。' }; }
      if (!tid || tid === cid || !state.countries[tid] || state.countries[tid].eliminated) {
        return { ok: false, code: 'BAD_TARGET', message: '無效的討伐目標國。' };
      }
      if ((pact.callCooldownUntil || 0) > state.absMonth) {
        return { ok: false, code: 'COOLDOWN', message: '近期已號召過盟軍出兵，尚須待冷卻期滿。' };
      }
      var tNm = u.nameOf(world, state, tid);
      return {
        ok: true, code: 'OK',
        preview: '以盟主之名號召盟約諸侯出兵共伐' + tNm + '國',
        apply: function (ctx) {
          pact.callCooldownUntil = ctx.settledAbsMonth + sc.HEGEMON_CALL_COOLDOWN_MONTHS;
          if (!u.activeWar(state, cid, tid) && !u.activeTruce(state, cid, tid)) {
            Game.Diplomacy.createWarRecord(ctx, cid, tid, '盟主奉辭伐罪', false, W);
          }
          var joined = [], betrayed = [];
          var rng = ctx.rootRng.fork('heg_call:' + pact.id + ':' + ctx.settledAbsMonth + ':' + tid);
          pact.memberIds.forEach(function (mid) {
            if (mid === cid || mid === tid) { return; }
            var mCd = state.countries[mid];
            if (!mCd || mCd.eliminated) { return; }
            var pers = u.personalityOf(world, state, mid);
            var prob = u.clamp(0.68 - (sc.SUMMIT_BETRAY_PERSONALITY_MOD[pers] || 0) * 2.5, 0.25, 0.90);
            if (!u.activeTruce(state, mid, tid) && rng.bool(prob)) { joined.push(mid); }
            else { betrayed.push(mid); applyBetrayalPenalty(ctx, mid, cid, '違抗盟主徵兵號召'); }
          });
          if (joined.length > 0 && Game.Coalition && Game.Coalition._engine) {
            Game.Coalition._engine.createCoalitionRecord(ctx, cid, tid, joined, 'KEEP_CAPTURED', {}, false, W);
          }
          return '盟主傳檄討伐' + tNm + '國！應召出兵 ' + joined.length + ' 國' +
            (betrayed.length ? ('，背盟抗命 ' + betrayed.length + ' 國（已扣其信譽）') : '') + '。';
        }
      };
    }

    if (cmd.type === 'BREAK_SUMMIT_PACT') {
      var bp = s.pacts.filter(function (p) { return p.id === cmd.pactId && p.active && p.memberIds.indexOf(cid) !== -1; })[0];
      if (!bp) { return { ok: false, code: 'NO_PACT', message: '找不到現行會盟盟約。' }; }
      return {
        ok: true, code: 'OK',
        preview: '主動撕毀會盟盟約（外交信用 -' + sc.SUMMIT_BETRAY_CREDIT_PENALTY + '，盟友記仇）',
        apply: function (ctx) {
          bp.memberIds = bp.memberIds.filter(function (x) { return x !== cid; });
          if (bp.hegemonId === cid || bp.memberIds.length < 2) { bp.active = false; }
          bp.memberIds.forEach(function (oid) { applyBetrayalPenalty(ctx, cid, oid, '主動撕毀會盟盟約'); });
          return '已片面撕毀會盟盟約，外交信譽重挫！';
        }
      };
    }

    return { ok: false, code: 'UNKNOWN_SUMMIT_CMD', message: '未知的會盟命令。' };
  }

  function onWarDeclared(ctx, attackerCid, targetCid) {
    var state = ctx.state;
    if (!state || !state.war || !state.war.summit) { return; }
    (state.war.summit.pacts || []).forEach(function (p) {
      if (!p.active || p.clause !== 'NON_AGGRESSION') { return; }
      if (p.memberIds.indexOf(attackerCid) !== -1 && p.memberIds.indexOf(targetCid) !== -1) {
        p.memberIds = p.memberIds.filter(function (x) { return x !== attackerCid; });
        if (p.memberIds.length < 2) { p.active = false; }
        applyBetrayalPenalty(ctx, attackerCid, targetCid, '違背互不侵犯會盟開戰');
      }
    });
  }

  Game.Summit._resolve = {
    applyBetrayalPenalty: applyBetrayalPenalty,
    computeHegemonVotes: function (w, s, sum, pVote) { return DD().computeHegemonVotes(w, s, sum, pVote); },
    prepareStageContent: function (w, s, sum, pCid) { return DD().prepareStageContent(w, s, sum, pCid); },
    evalSummitCommand: evalSummitCommand,
    onWarDeclared: onWarDeclared
  };
})(window.Game);
