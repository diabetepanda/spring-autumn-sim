/**
 * logic/negotiation_engine.js
 * 4B-4 B1～B6 通用談判引擎：
 * - 支援勒索（ULTIMATUM）、議和（PEACE）、結盟（ALLIANCE）三場合、2–4 回合。
 * - 五大玩家行動：讓步／強硬／拖延／威脅（含虛張聲勢與識破扣信）／利誘。
 * - AI 真實耐心與底線隱藏於 truth 子物件，絕不直接曝光給感知層。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function NC() { return Game.Negotiation.DEFAULT_CONST; }
  function Tpl() { return Game.Negotiation._templates; }
  function Res() { return Game.Negotiation._resolve; }

  function ensureNegotiationState(state) {
    if (!state || !state.war) { return; }
    if (!state.war.negotiation || typeof state.war.negotiation !== 'object') {
      state.war.negotiation = { nextSeq: 1, active: null, recentOutcomes: [] };
    }
    var n = state.war.negotiation;
    if (typeof n.nextSeq !== 'number') { n.nextSeq = 1; }
    if (!Array.isArray(n.recentOutcomes)) { n.recentOutcomes = []; }
    if (n.active === undefined) { n.active = null; }
  }

  function computeBribeCost(state, playerCid) {
    var nc = NC();
    var pCd = state.countries[playerCid] || { treasury: 0, foodStock: 0 };
    var gold = Math.min(Math.max(0, Math.round(pCd.treasury || 0)),
      U().clamp(Math.round((pCd.treasury || 0) * nc.BRIBE_GOLD_RATIO), nc.BRIBE_GOLD_MIN, nc.BRIBE_GOLD_MAX));
    var food = Math.min(Math.max(0, Math.round(pCd.foodStock || 0)),
      U().clamp(Math.round((pCd.foodStock || 0) * nc.BRIBE_FOOD_RATIO), nc.BRIBE_FOOD_MIN, nc.BRIBE_FOOD_MAX));
    return { gold: gold, food: food, ok: gold >= 20 || food >= 100 };
  }

  function buildInitialTruth(world, state, playerCid, aiCid, kind, envoy, rng) {
    var nc = NC();
    var u = U();
    var pers = u.personalityOf(world, state, aiCid);
    var aiCd = state.countries[aiCid] || { troops: 1000, credit: 75 };
    var pCd = state.countries[playerCid] || { troops: 1000, credit: 75 };
    var ratio = (aiCd.troops || 1) / Math.max(1, pCd.troops || 1);
    var pCredit = typeof pCd.credit === 'number' ? pCd.credit : 75;
    var grudge = (state.war.pressure && state.war.pressure.grudges && state.war.pressure.grudges[aiCid] && state.war.pressure.grudges[aiCid][playerCid])
      ? state.war.pressure.grudges[aiCid][playerCid].score : 0;

    var maxPatience = nc.PATIENCE_BASE + (nc.PATIENCE_PERSONALITY_MOD[pers] || 0) +
      Math.round((pCredit - 65) * nc.PATIENCE_CREDIT_WEIGHT) -
      Math.round((ratio - 1) * nc.PATIENCE_POWER_WEIGHT) -
      (grudge > 10 ? nc.PATIENCE_GRUDGE_PENALTY : 0);
    maxPatience = u.clamp(Math.round(maxPatience), nc.PATIENCE_MIN, nc.PATIENCE_MAX);

    var bottomLine = nc.BOTTOM_LINE_BASE + (nc.BOTTOM_LINE_PERSONALITY_MOD[pers] || 0) +
      Math.round((ratio - 1) * 14) - Math.round((pCredit - 65) * 0.18) + (grudge > 10 ? 8 : 0);
    if (kind === 'PEACE' && u.activeWar(state, aiCid, playerCid)) {
      var war = u.activeWar(state, aiCid, playerCid);
      var dur = Math.max(0, state.absMonth - (war.startAbsMonth || state.absMonth));
      if (dur >= 8) { bottomLine -= 8; }
    }
    bottomLine = u.clamp(Math.round(bottomLine), nc.BOTTOM_LINE_MIN, nc.BOTTOM_LINE_MAX);
    var maxRounds = rng.int(nc.MIN_ROUNDS, nc.MAX_ROUNDS);
    var intelQ = Game.Pressure && Game.Pressure._engine
      ? Game.Pressure._engine.computeIntelQuality(world, state, playerCid, aiCid, u.capitalOf(state, aiCid))
      : 0.35;

    return {
      patience: maxPatience,
      maxPatience: maxPatience,
      bottomLine: bottomLine,
      maxRounds: maxRounds,
      powerRatio: Number(ratio.toFixed(3)),
      envoyAbility: envoy ? (envoy.ability || 50) : 50,
      intelQuality: intelQ,
      personality: pers
    };
  }

  function evalStartNegotiation(world, state, playerCid, cmd, B, T, W) {
    ensureNegotiationState(state);
    Game.Pressure._engine.ensurePressureState(state);
    var u = U();
    var nc = NC();
    if (state.war.negotiation.active && state.war.negotiation.active.status === 'active') {
      return { ok: false, code: 'NEGOTIATION_BUSY', message: '尚有進行中之談判，請先決斷。' };
    }
    var kind = cmd.kind || 'PEACE';
    if (nc.KINDS.indexOf(kind) === -1) { return { ok: false, code: 'INVALID_KIND', message: '不支援的談判場合。' }; }

    var aiCid = cmd.targetCountryId || null;
    var proposalId = cmd.proposalId || null;
    var ultimatumId = cmd.ultimatumId || null;
    var fromCid = playerCid;
    var toCid = aiCid;
    var termSummary = '';
    var peaceTerms = null;
    var openingLine = '';
    var initVal = nc.INIT_TERM_VALUE_PEACE;

    if (kind === 'ULTIMATUM') {
      var ul = state.war.pressure.ultimatums.filter(function (x) {
        return x.id === ultimatumId && x.toCountryId === playerCid && x.status === 'pending';
      })[0];
      if (!ul) { return { ok: false, code: 'NO_ULTIMATUM', message: '找不到待談判之勒索文書。' }; }
      aiCid = ul.fromCountryId; fromCid = ul.fromCountryId; toCid = playerCid;
      termSummary = ul.termSummary; openingLine = ul.openingQuote; initVal = nc.INIT_TERM_VALUE_ULTIMATUM;
    } else if (kind === 'PEACE') {
      var prP = proposalId ? (state.war.proposals || []).filter(function (x) {
        return x.id === proposalId && x.kind === 'PEACE' && x.toCountryId === playerCid && x.status === 'pending';
      })[0] : null;
      if (prP) {
        aiCid = prP.fromCountryId; fromCid = prP.fromCountryId; toCid = playerCid;
        peaceTerms = { termType: prP.termType || 'WHITE_PEACE', direction: prP.direction || 'offer', cedeNodeId: prP.cedeNodeId || null, cedeNodeName: prP.cedeNodeName || null, indemnityAmount: prP.indemnityAmount || 0, summary: prP.termSummary || '單純停戰' };
        termSummary = peaceTerms.summary;
      } else {
        if (!aiCid || !u.activeWar(state, playerCid, aiCid)) { return { ok: false, code: 'NOT_AT_WAR', message: '雙方未交戰，無法進行議和談判。' }; }
        peaceTerms = Game.Exp4b15c && Game.Exp4b15c._peace
          ? Game.Exp4b15c._peace.normalizeTerms(world, state, playerCid, aiCid, cmd)
          : { ok: true, termType: 'WHITE_PEACE', direction: 'none', summary: '單純停戰' };
        if (!peaceTerms.ok) { return { ok: false, code: peaceTerms.code, message: peaceTerms.message }; }
        termSummary = peaceTerms.summary;
      }
      initVal = nc.INIT_TERM_VALUE_PEACE;
    } else {
      var prA = proposalId ? (state.war.proposals || []).filter(function (x) {
        return x.id === proposalId && x.kind === 'ALLIANCE' && x.toCountryId === playerCid && x.status === 'pending';
      })[0] : null;
      if (prA) { aiCid = prA.fromCountryId; fromCid = prA.fromCountryId; toCid = playerCid; }
      else {
        if (!aiCid || aiCid === playerCid || !state.countries[aiCid] || state.countries[aiCid].eliminated) {
          return { ok: false, code: 'INVALID_TARGET', message: '無效的結盟談判對象。' };
        }
        if (u.allianceBetween(state, playerCid, aiCid)) { return { ok: false, code: 'ALREADY_ALLIED', message: '雙方已有盟約。' }; }
        if (u.activeWar(state, playerCid, aiCid)) { return { ok: false, code: 'AT_WAR', message: '交戰中無法談判結盟。' }; }
        if (u.alliesOf(state, playerCid).length >= W.MAX_ACTIVE_ALLIANCES || u.alliesOf(state, aiCid).length >= W.MAX_ACTIVE_ALLIANCES) {
          return { ok: false, code: 'ALLY_CAP', message: '盟約數已達上限。' };
        }
      }
      termSummary = '締結同盟（期限 ' + W.NEW_ALLIANCE_TERM_MONTHS + ' 月）';
      initVal = nc.INIT_TERM_VALUE_ALLIANCE;
    }

    var aiName = u.nameOf(world, state, aiCid);
    var envoy = Res().pickEnvoy(state, playerCid, cmd.envoyMinisterId);
    return {
      ok: true, code: 'OK',
      preview: '遣使 ' + envoy.name + ' 與' + aiName + '國進行【' + nc.KIND_LABELS[kind] + '】（' + termSummary + '）',
      apply: function (ctx) {
        var negId = 'NEG_' + state.war.negotiation.nextSeq;
        state.war.negotiation.nextSeq += 1;
        var rng = ctx.rootRng.fork('neg_init:' + ctx.settledAbsMonth + ':' + negId + ':' + aiCid);
        var truth = buildInitialTruth(world, state, playerCid, aiCid, kind, envoy, rng);
        if (!openingLine) {
          openingLine = Tpl().pickLine(truth.personality, kind, 'opening', { targetCity: '' }, rng);
        }
        if (kind === 'ULTIMATUM' && ultimatumId) {
          state.war.pressure.ultimatums.forEach(function (x) { if (x.id === ultimatumId) { x.status = 'negotiating'; } });
          Game.Pressure._ultimatum.syncPerceivedUltimatums(state);
        }
        state.war.negotiation.active = {
          id: negId, kind: kind, status: 'active',
          fromCountryId: fromCid, toCountryId: toCid, aiCountryId: aiCid, aiName: aiName,
          proposalId: proposalId, ultimatumId: ultimatumId,
          round: 1, stalledOnce: false, concedeCount: 0, firmCount: 0,
          envoyId: envoy.id, envoyName: envoy.name, envoyTitle: envoy.title || '大夫',
          termSummary: termSummary, peaceTerms: peaceTerms, termValue: initVal,
          truth: truth, lastAiLine: openingLine,
          history: [{ round: 0, speaker: aiName + '使臣', actionLabel: '開議', text: openingLine }]
        };
        return '已與' + aiName + '國開啟' + nc.KIND_LABELS[kind] + '。';
      }
    };
  }

  function evalNegotiationAction(world, state, playerCid, cmd, B, T, W) {
    ensureNegotiationState(state);
    var sess = state.war.negotiation.active;
    var nc = NC();
    var u = U();
    if (!sess || sess.status !== 'active') {
      return { ok: false, code: 'NO_NEGOTIATION', message: '目前沒有進行中的談判。' };
    }
    var act = cmd.action;
    if (nc.ACTIONS.indexOf(act) === -1) { return { ok: false, code: 'INVALID_ACTION', message: '不支援的談判舉措。' }; }
    if (act === 'BRIBE') {
      var bcCheck = computeBribeCost(state, playerCid);
      if (!bcCheck.ok) { return { ok: false, code: 'NO_RESOURCES', message: '府庫與存糧皆不足，難以行厚禮利誘。' }; }
    }

    return {
      ok: true, code: 'OK',
      preview: '於與' + sess.aiName + '國談判中選擇「' + nc.ACTION_LABELS[act] + '」：' + nc.ACTION_HINTS[act],
      apply: function (ctx) {
        var rng = ctx.rootRng.fork('neg_step:' + sess.id + ':' + sess.round + ':' + act);
        var tr = sess.truth;
        var pCd = state.countries[playerCid];
        var aiCd = state.countries[sess.aiCountryId];
        var phase = 'concede';
        var reasonCode = '';
        var pActText = nc.ACTION_LABELS[act];

        if (act === 'CONCEDE') {
          sess.concedeCount += 1;
          sess.termValue += nc.EFFECTS.CONCEDE.termDelta;
          tr.patience += nc.EFFECTS.CONCEDE.patienceDelta;
          tr.bottomLine += nc.EFFECTS.CONCEDE.bottomDelta;
          phase = 'concede';
        } else if (act === 'FIRM') {
          sess.firmCount += 1;
          sess.termValue += nc.EFFECTS.FIRM.termDelta;
          tr.patience += nc.EFFECTS.FIRM.patienceDelta;
          tr.bottomLine += nc.EFFECTS.FIRM.bottomDelta;
          phase = 'firm';
        } else if (act === 'STALL') {
          if (!sess.stalledOnce) {
            sess.stalledOnce = true;
            tr.maxRounds += 1;
            if (sess.ultimatumId) {
              state.war.pressure.ultimatums.forEach(function (ul) { if (ul.id === sess.ultimatumId) { ul.expireAbsMonth += 1; } });
              Game.Pressure._ultimatum.syncPerceivedUltimatums(state);
            } else if (sess.proposalId) {
              (state.war.proposals || []).forEach(function (pr) { if (pr.id === sess.proposalId) { pr.expireAbsMonth += 1; } });
            }
          }
          sess.termValue += nc.EFFECTS.STALL.termDelta;
          tr.patience += nc.EFFECTS.STALL.patienceDelta;
          tr.bottomLine += nc.EFFECTS.STALL.bottomDelta;
          phase = 'stall';
        } else if (act === 'BRIBE') {
          var cost = computeBribeCost(state, playerCid);
          pCd.treasury = Math.max(0, Math.round(pCd.treasury - cost.gold));
          pCd.foodStock = Math.max(0, Math.round(pCd.foodStock - cost.food));
          aiCd.treasury = Math.round(aiCd.treasury + cost.gold);
          aiCd.foodStock = Math.round(aiCd.foodStock + cost.food);
          Game.War._economy.recordLedger(state, playerCid, playerCid, 'treasury', -cost.gold, '談判行禮利誘');
          Game.War._economy.recordLedger(state, playerCid, playerCid, 'foodStock', -cost.food, '談判贈糧利誘');
          sess.termValue += nc.EFFECTS.BRIBE.termDelta;
          tr.patience += nc.EFFECTS.BRIBE.patienceDelta;
          tr.bottomLine += nc.EFFECTS.BRIBE.bottomDelta;
          pActText += '（贈 ' + cost.gold + ' 金 ' + cost.food + ' 石）';
          phase = 'bribe';
        } else if (act === 'THREATEN') {
          var realRatio = (pCd.troops || 1) / Math.max(1, aiCd.troops || 1);
          var isBluff = realRatio < nc.THREAT_REAL_STRENGTH_RATIO;
          if (!isBluff) {
            sess.termValue += nc.EFFECTS.THREATEN_REAL.termDelta;
            tr.patience += nc.EFFECTS.THREATEN_REAL.patienceDelta;
            tr.bottomLine += nc.EFFECTS.THREATEN_REAL.bottomDelta;
            if (realRatio >= nc.THREAT_INTIMIDATE_POWER_RATIO && rng.bool(nc.THREAT_INTIMIDATE_BASE_PROB)) {
              sess.status = 'withdrawn';
              phase = 'withdrawn';
            } else {
              phase = 'threaten_ok';
            }
          } else {
            var bProb = u.clamp(
              nc.BLUFF_BASE_PROB + ((tr.envoyAbility || 50) / 100) * nc.BLUFF_ENVOY_WEIGHT - (1 - realRatio) * nc.BLUFF_GAP_PENALTY,
              nc.BLUFF_PROB_MIN, nc.BLUFF_PROB_MAX
            );
            if (rng.bool(bProb)) {
              sess.termValue += nc.EFFECTS.THREATEN_BLUFF_OK.termDelta;
              tr.patience += nc.EFFECTS.THREATEN_BLUFF_OK.patienceDelta;
              tr.bottomLine += nc.EFFECTS.THREATEN_BLUFF_OK.bottomDelta;
              if (sess.kind === 'ULTIMATUM' && rng.bool(0.45)) {
                sess.status = 'withdrawn';
                phase = 'withdrawn';
              } else {
                phase = 'threaten_ok';
              }
            } else {
              sess.status = 'broken';
              reasonCode = 'BLUFF_EXPOSED';
              phase = 'threaten_bluff_fail';
              var pen = Math.min(pCd.credit || 0, nc.BLUFF_EXPOSED_CREDIT_PENALTY);
              pCd.credit = u.r2((pCd.credit || 0) - pen);
              Game.War._economy.recordLedger(state, playerCid, playerCid, 'credit', -pen, '談判虛張聲勢被識破');
              Game.Pressure._covet.recordGrudge(state, sess.aiCountryId, playerCid, ctx.settledAbsMonth, 12, false);
            }
          }
        }

        tr.patience = Math.max(0, Math.min(tr.maxPatience, tr.patience));
        tr.bottomLine = u.clamp(tr.bottomLine, 10, 95);

        if (sess.status === 'active') {
          if (tr.patience <= 0) {
            sess.status = 'broken';
            phase = 'broken';
          } else if (sess.termValue >= tr.bottomLine) {
            sess.status = 'deal';
            phase = 'deal';
          } else if (sess.round >= tr.maxRounds) {
            sess.status = (sess.termValue >= tr.bottomLine - 4) ? 'deal' : 'broken';
            phase = sess.status;
          } else {
            sess.round += 1;
          }
        }

        var aiReply = Tpl().pickLine(tr.personality, sess.kind, phase, {}, rng);
        sess.lastAiLine = aiReply;
        sess.history.push({ round: sess.round, speaker: '我方（' + sess.envoyName + '）', actionLabel: pActText, text: '我方以「' + pActText + '」回應。' });
        sess.history.push({ round: sess.round, speaker: sess.aiName + '使臣', actionLabel: phase, text: aiReply });
        if (sess.history.length > 12) { sess.history = sess.history.slice(-12); }

        if (sess.status === 'deal') {
          var dMsg = Res().applyDealOutcome(ctx, sess, B, T, W);
          Res().recordOutcome(state, sess, dMsg);
          return dMsg;
        }
        if (sess.status === 'broken') {
          var bMsg = Res().applyBrokenOutcome(ctx, sess, reasonCode, B, T, W);
          Res().recordOutcome(state, sess, bMsg);
          return (reasonCode === 'BLUFF_EXPOSED' ? '虛張聲勢被識破（信用 -' + nc.BLUFF_EXPOSED_CREDIT_PENALTY + '）！' : '') + bMsg;
        }
        if (sess.status === 'withdrawn') {
          var wMsg = Res().applyWithdrawnOutcome(ctx, sess);
          Res().recordOutcome(state, sess, wMsg);
          return wMsg;
        }
        return '談判進入第 ' + sess.round + ' 回合（對方回話：「' + aiReply + '」）。';
      }
    };
  }

  function evalCloseNegotiation(state) {
    ensureNegotiationState(state);
    var sess = state.war.negotiation.active;
    if (!sess) { return { ok: false, code: 'NO_NEGOTIATION', message: '目前無談判紀錄。' }; }
    if (sess.status === 'active') { return { ok: false, code: 'STILL_ACTIVE', message: '談判尚在進行中，無法逕行關閉。' }; }
    return {
      ok: true, code: 'OK', preview: '結束此次談判視窗',
      apply: function () {
        state.war.negotiation.active = null;
        return '已收起談判紀錄。';
      }
    };
  }

  Game.Negotiation._engine = {
    ensureNegotiationState: ensureNegotiationState,
    computeBribeCost: computeBribeCost,
    evalStartNegotiation: evalStartNegotiation,
    evalNegotiationAction: evalNegotiationAction,
    evalCloseNegotiation: evalCloseNegotiation
  };
})(window.Game);
