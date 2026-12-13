/**
 * logic/directive_engine.js
 * 4A 規則式戰略方針引擎（D-009、D-031）：
 * - 消化 pendingTriggers（A 類立即重決不受冷卻；B 類受 REDECIDE_COOLDOWN_MONTHS 冷卻；同國同月最多一次）。
 * - 檢查方針完成／失敗／到期，並將每次重決原因寫入 directiveHistory（4B 用來打包 AI 請求）。
 * - 規則模式下，AI 國每月依當前方針自動執行內政、外交與軍事行動（玩家國不受方針控制）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }

  /** 判斷某國方針是否已達完成、失敗或最長期限 */
  function isDirectiveEnded(world, state, cid, dir, B, W) {
    if (!dir) { return 'INIT'; }
    if (state.absMonth >= dir.maxEndAbsMonth) { return 'EXPIRED'; }
    var cd = state.countries[cid];
    var u = U();
    if (dir.type === 'EXPAND' || dir.type === 'SUPPRESS_REBEL') {
      var tid = dir.targetCountryId;
      if (!tid) { return 'NO_TARGET'; }
      if (u.isMinor(world, tid)) {
        if (!state.war.minors[tid] || state.war.minors[tid].eliminated) { return 'COMPLETED'; }
      } else {
        if (!state.countries[tid] || state.countries[tid].eliminated) { return 'COMPLETED'; }
        if (u.activeTruce(state, cid, tid)) { return 'COMPLETED'; }
      }
      var initT = world.truth.countries[cid] ? world.truth.countries[cid].troops : 2000;
      if (cd.troops < initT * W.EXPAND_FAIL_TROOP_RATIO || cd.inFamine) { return 'FAILED'; }
    } else if (dir.type === 'RECOVER') {
      var fm = cd.population > 0 ? cd.foodStock / (cd.population * B.FOOD_PER_CAPITA) : 0;
      if (!cd.inFamine && fm >= W.RECOVER_DONE_FOOD_MONTHS && cd.publicOrder >= W.RECOVER_DONE_ORDER) { return 'COMPLETED'; }
    } else if (dir.type === 'SEEK_ALLY') {
      if (!dir.targetCountryId || u.allianceBetween(state, cid, dir.targetCountryId) || u.alliesOf(state, cid).length >= W.MAX_ACTIVE_ALLIANCES) {
        return 'COMPLETED';
      }
    } else if (dir.type === 'DEFEND') {
      if (u.warsOf(state, cid).length === 0 && (state.absMonth - dir.startAbsMonth) >= W.DEFEND_DONE_QUIET_MONTHS) {
        return 'COMPLETED';
      }
    }
    return null;
  }

  /** 為 AI 國挑選合適在職領兵大臣（避開已在領兵者） */
  function pickGeneral(state, cid) {
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc) { return null; }
    var cands = cc.ministers.filter(function (m) { return m.status === 'active' && !m.commandingArmyId; });
    if (!cands.length) { return null; }
    cands.sort(function (a, b) { return b.ability !== a.ability ? (b.ability - a.ability) : U().compareIds(a.id, b.id); });
    return cands[0];
  }

  /** AI 國依當前方針執行單月動作（內政 + 外交 + 軍事） */
  function executeDirectiveForCountry(ctx, cid, dir, W) {
    var u = U();
    var state = ctx.state;
    var world = ctx.world;
    var cd = state.countries[cid];
    var Dom = Game.War._domestic;
    var Arm = Game.War._armies;
    var Dip = Game.Diplomacy;
    var myArmies = u.armiesOf(state, cid);

    function tryDom(cmd) {
      var ev = Dom.evalDomestic(world, state, cid, cmd, ctx.B, ctx.T, W);
      if (ev.ok && ev.apply) { ev.apply(); return true; }
      return false;
    }

    // 緊急民生：糧荒時優先賑災
    if (cd.inFamine) { tryDom({ type: 'RELIEF', mode: 'treasury' }); }

    if (dir.type === 'RECOVER') {
      if (cd.publicOrder < 55) { tryDom({ type: 'RELIEF', mode: 'treasury' }); }
      else { tryDom({ type: 'ENCOURAGE_FARM' }); }
      if (cd.treasury < 60 && cd.publicOrder >= 55) { tryDom({ type: 'TAX' }); }
      // 休養期求和脫戰（C-1：對象是玩家時建立 pending 提議，AI 間維持原流程與機率）
      var rWars = u.warsOf(state, cid);
      if (rWars.length > 0 && ctx.settledAbsMonth - rWars[0].startAbsMonth >= 6) {
        var foe = rWars[0].sideA === cid ? rWars[0].sideB : rWars[0].sideA;
        var rCmd = (foe === ctx.playerCountryId && Game.Exp4b15c && Game.Exp4b15c._peace)
          ? Game.Exp4b15c._peace.buildAiPeaceCmdToPlayer(world, state, cid, foe)
          : { type: 'PROPOSE_PEACE', targetCountryId: foe };
        var pEv = Dip.evalDiplomacy(world, state, cid, rCmd, ctx.B, ctx.T, W);
        if (pEv.ok) { pEv.apply(ctx); }
      }
      return;
    }

    if (dir.type === 'SEEK_ALLY' && dir.targetCountryId) {
      if ((dir.allyAttempts || 0) >= W.SEEK_ALLY_MAX_ATTEMPTS) { return; }
      dir.allyAttempts = (dir.allyAttempts || 0) + 1;
      var aEv = Dip.evalDiplomacy(world, state, cid, { type: 'PROPOSE_ALLIANCE', targetCountryId: dir.targetCountryId }, ctx.B, ctx.T, W);
      if (aEv.ok) { aEv.apply(ctx); }
      return;
    }

    if (dir.type === 'DEFEND') {
      var cap = u.capitalOf(state, cid);
      if (cap) { tryDom({ type: 'FORTIFY', nodeId: cap }); }
      if (cd.treasury >= 120 && !state.monthFlags.isFarmBusy) { tryDom({ type: 'CONSCRIPT' }); }
      // 每場戰爭最多向盟友求援一次（防每月連環拉盟友宣戰）
      var dWars = u.warsOf(state, cid);
      if (dWars.length > 0) {
        var w0 = dWars[0];
        var enemy = w0.sideA === cid ? w0.sideB : w0.sideA;
        var allies = u.alliesOf(state, cid);
        if (allies.length > 0 && !w0.allyCalled && (ctx.settledAbsMonth - w0.startAbsMonth) >= 2) {
          w0.allyCalled = true;
          var cEv = Dip.evalDiplomacy(world, state, cid, { type: 'CALL_ALLY', targetCountryId: allies[0], enemyCountryId: enemy }, ctx.B, ctx.T, W);
          if (cEv.ok) { cEv.apply(ctx); }
        }
        // 久戰則求和（C-1：對象是玩家時建立 pending 提議，AI 間維持原流程與機率）
        if (ctx.settledAbsMonth - w0.startAbsMonth >= W.WAR_FATIGUE_PEACE_MONTHS) {
          var dCmd = (enemy === ctx.playerCountryId && Game.Exp4b15c && Game.Exp4b15c._peace)
            ? Game.Exp4b15c._peace.buildAiPeaceCmdToPlayer(world, state, cid, enemy)
            : { type: 'PROPOSE_PEACE', targetCountryId: enemy };
          var dp = Dip.evalDiplomacy(world, state, cid, dCmd, ctx.B, ctx.T, W);
          if (dp.ok) { dp.apply(ctx); }
        }
      }
      return;
    }

    if (dir.type === 'EXPAND' || dir.type === 'SUPPRESS_REBEL') {
      var tid = dir.targetCountryId;
      if (!tid) { return; }
      var isMin = u.isMinor(world, tid);
      var targetTroops = isMin ? (state.war.minors[tid] ? state.war.minors[tid].troops : 0) : (state.countries[tid] ? state.countries[tid].troops : 0);
      // 兵力不足先徵兵（避開農忙月）
      if (cd.troops < targetTroops * W.EXPAND_MIN_TROOP_RATIO) {
        if (!state.monthFlags.isFarmBusy) { tryDom({ type: 'CONSCRIPT' }); }
        return;
      }
      if (myArmies.length >= 1) { return; } // 已有偏師在外，不再重複出兵
      // A2：攻打玩家國須先經 2–4 月邊境屯兵預警，不直接突襲宣戰
      if (!isMin && tid === ctx.playerCountryId && !u.activeWar(state, cid, tid) && Game.Pressure && Game.Pressure._engine) {
        if (u.warsOf(state, cid).length > 0 || u.allianceBetween(state, cid, tid) || u.activeTruce(state, cid, tid)) { return; }
        if (Game.Pressure._covet.canThreatenPlayer(state, cid, tid)) {
          var mRes = Game.Pressure._engine.startBorderMassing(ctx, cid, tid, null, W);
          if (mRes && mRes.warning && mRes.stoppedNow) {
            ctx.newMassingsFromDirectives = ctx.newMassingsFromDirectives || [];
            ctx.newMassingsFromDirectives.push(mRes.warning);
          }
        }
        return;
      }
      // 攻打主要國前先宣戰（不背盟、不違約，且已在交戰他國時不另開戰線）
      if (!isMin && !u.activeWar(state, cid, tid)) {
        if (u.warsOf(state, cid).length > 0 || u.allianceBetween(state, cid, tid) || u.activeTruce(state, cid, tid)) { return; }
        var wEv = Dip.evalDiplomacy(world, state, cid, { type: 'DECLARE_WAR', targetCountryId: tid }, ctx.B, ctx.T, W);
        if (!wEv.ok) { return; }
        wEv.apply(ctx);
      }
      var targetNode = isMin ? world.truth.minorStates[tid].capitalNodeId : u.capitalOf(state, tid);
      var gen = pickGeneral(state, cid);
      var sendTroops = Math.round(u.homeTroops(state, cid) * W.EXPAND_SEND_RATIO);
      if (targetNode && gen && sendTroops >= W.MIN_DISPATCH_TROOPS) {
        var mEv = Arm.evalMilitary(world, state, cid, {
          type: 'DISPATCH_ARMY', generalMinisterId: gen.id, targetNodeId: targetNode, troops: sendTroops
        }, ctx.B, ctx.T, W);
        if (mEv.ok) { mEv.apply(); }
      }
      return;
    }

    // WAIT_OPPORTUNITY：平時微幅勸農或儲蓄
    if (cd.treasury >= 150 && !cd.inFamine) { tryDom({ type: 'ENCOURAGE_FARM' }); }
  }

  /**
   * 每月方針總調度：處理上月與本月觸發點（A 類立即、B 類受冷卻、單國同月最多重決一次），
   * 然後對所有非玩家活動國執行當前方針。
   */
  function stepDirectivesMonth(ctx, W) {
    var u = U();
    var state = ctx.state;
    var world = ctx.world;
    var ids = u.activeIds(world, state);

    // 1. 消化尚未處理之 pendingTriggers（用游標避免重掃）
    var byCountry = {};
    var cursor = state.war.triggerCursor || 0;
    var i;
    for (i = cursor; i < state.pendingTriggers.length; i += 1) {
      var tr = state.pendingTriggers[i];
      if (!byCountry[tr.countryId]) { byCountry[tr.countryId] = { hasA: false, reasons: [] }; }
      if (tr.priority === 'A') { byCountry[tr.countryId].hasA = true; }
      if (byCountry[tr.countryId].reasons.indexOf(tr.triggerType) === -1) {
        byCountry[tr.countryId].reasons.push(tr.triggerType);
      }
    }
    state.war.triggerCursor = state.pendingTriggers.length;

    // 2. 逐國檢查重決並執行方針（玩家國不受方針控制）
    for (i = 0; i < ids.length; i += 1) {
      var cid = ids[i];
      if (cid === ctx.playerCountryId) { continue; }
      var cd = state.countries[cid];
      if (!cd || cd.eliminated) { continue; }

      var curDir = state.war.directives[cid] || null;
      var endReason = isDirectiveEnded(world, state, cid, curDir, ctx.B, W);
      var trig = byCountry[cid] || { hasA: false, reasons: [] };
      if (endReason && trig.reasons.indexOf('DIRECTIVE_' + endReason) === -1) {
        trig.reasons.push('DIRECTIVE_' + endReason);
      }

      var mustInit = !curDir;
      var cooldownOk = cd.lastDirectiveDecideAbsMonth === null || (ctx.settledAbsMonth - cd.lastDirectiveDecideAbsMonth) >= W.REDECIDE_COOLDOWN_MONTHS;
      var shouldRedecide = mustInit || trig.hasA || (trig.reasons.length > 0 && cooldownOk);

      if (shouldRedecide) {
        var dRng = ctx.rootRng.fork('directive:' + ctx.settledYear + ':' + ctx.settledMonth + ':' + cid);
        var res = Game.Directive._score.chooseDirective(world, state, cid, dRng, ctx.B, W, ctx.playerCountryId);
        var prevType = curDir ? curDir.type : null;
        var nextDir = {
          type: res.type,
          targetCountryId: res.targetCountryId,
          startAbsMonth: ctx.settledAbsMonth,
          maxEndAbsMonth: ctx.settledAbsMonth + W.DIRECTIVE_MAX_MONTHS,
          reasonCodes: trig.reasons.slice(0, 4)
        };
        state.war.directives[cid] = nextDir;
        cd.lastDirectiveDecideAbsMonth = ctx.settledAbsMonth;
        if (!mustInit) {
          state.war.stats.redecisions += 1;
          state.war.directiveHistory.push({
            countryId: cid, absMonth: ctx.settledAbsMonth,
            category: trig.hasA ? 'A' : 'B', reasons: nextDir.reasonCodes,
            prevType: prevType, nextType: nextDir.type, target: nextDir.targetCountryId
          });
        }
        curDir = nextDir;
      }

      if (curDir && !ctx.suppressRandom) {
        executeDirectiveForCountry(ctx, cid, curDir, W);
      }
    }
  }

  Game.Directive.stepDirectivesMonth = stepDirectivesMonth;
  Game.Directive.isDirectiveEnded = isDirectiveEnded;
})(window.Game);
