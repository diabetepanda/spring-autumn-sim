/**
 * logic/summit_dark_deal.js
 * 從 summit_resolve.js 拆出：盟主加權計票、三議程發言準備與會前暗盤四行動（保單檔 ≤ 340 行）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function SC() { return Game.Summit.DEFAULT_CONST; }
  function Tpl() { return Game.Summit._templates; }

  function computeHegemonVotes(world, state, summit, playerVoteCid) {
    var u = U();
    var sc = SC();
    var vm = summit.voteMods || {};
    var rows = (summit.inviteeIds || []).map(function (cid) {
      var cd = state.countries[cid];
      if (!cd || cd.eliminated) { return { countryId: cid, votes: 0 }; }
      var nodes = u.ownedNodes(state, cid).length;
      var ag = (summit.trueAgendas && summit.trueAgendas[cid]) || [];
      var score = (cd.troops || 0) * sc.HEGEMON_VOTE_TROOP_WEIGHT +
        nodes * sc.HEGEMON_VOTE_CITY_WEIGHT +
        (cd.credit || 50) * sc.HEGEMON_VOTE_CREDIT_WEIGHT +
        (ag.indexOf('SEEK_HEGEMONY') !== -1 ? sc.HEGEMON_VOTE_AGENDA_BONUS : 0) +
        (vm[cid] || 0);
      if (playerVoteCid && cid === playerVoteCid) { score += 1.6; }
      return { countryId: cid, name: u.nameOf(world, state, cid), votes: Number(Math.max(0.1, score).toFixed(2)) };
    });
    rows.sort(function (a, b) {
      if (Math.abs(b.votes - a.votes) > 1e-6) { return b.votes - a.votes; }
      return u.compareIds(a.countryId, b.countryId);
    });
    return rows;
  }

  function prepareStageContent(world, state, summit, playerCid) {
    var u = U();
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('sum_stage:' + summit.id + ':' + summit.stage);
    var speakers = (summit.inviteeIds || []).filter(function (x) { return x !== playerCid; }).slice(0, 4);
    var speeches = [];

    if (summit.stage === 1) {
      speakers.forEach(function (sid) {
        var ags = (summit.trueAgendas && summit.trueAgendas[sid]) || ['SEEK_PROTECTION'];
        var tId = (summit.trueAgendaTargets && summit.trueAgendaTargets[sid]) || playerCid;
        speeches.push({
          speakerId: sid, speakerName: u.nameOf(world, state, sid),
          line: Tpl().pickLine('STAGE1_BY_AGENDA', ags[0], {
            speaker: u.nameOf(world, state, sid), target: u.nameOf(world, state, tId)
          }, rng)
        });
      });
    } else if (summit.stage === 2) {
      var clauses = SC().PACT_CLAUSES;
      speakers.forEach(function (sid, idx) {
        var cl = clauses[idx % clauses.length];
        var tId = (summit.trueAgendaTargets && summit.trueAgendaTargets[sid]) ||
          (U().activeIds(world, state).filter(function (x) { return summit.inviteeIds.indexOf(x) === -1; })[0] || sid);
        speeches.push({
          speakerId: sid, speakerName: u.nameOf(world, state, sid),
          line: Tpl().pickLine('STAGE2_BY_CLAUSE', cl, {
            speaker: u.nameOf(world, state, sid), target: u.nameOf(world, state, tId)
          }, rng)
        });
      });
    } else if (summit.stage === 3) {
      speakers.forEach(function (sid) {
        var isOpp = (summit.voteMods && (summit.voteMods[sid] || 0) < 0);
        speeches.push({
          speakerId: sid, speakerName: u.nameOf(world, state, sid),
          line: Tpl().pickLine('STAGE3_SIGN_OR_WALK', isOpp ? 'SIGN_RELUCTANT' : 'SIGN_SUPPORT', {
            speaker: u.nameOf(world, state, sid)
          }, rng)
        });
      });
    }
    summit.speeches = speeches;
  }

  function resolveDarkDealAction(ctx, summit, cid, cmd) {
    var state = ctx.state;
    var world = ctx.world;
    var sc = SC();
    var u = U();
    var action = cmd.action;
    var tid = cmd.targetCountryId;
    if (sc.DARK_DEAL_ACTIONS.indexOf(action) === -1) {
      return { ok: false, code: 'BAD_ACTION', message: '無效的會前暗盤行動。' };
    }
    if (!tid || tid === cid || summit.inviteeIds.indexOf(tid) === -1) {
      return { ok: false, code: 'BAD_TARGET', message: '目標並非本屆與會諸侯。' };
    }
    if ((summit.apLeft || 0) <= 0) {
      return { ok: false, code: 'NO_AP', message: '本屆會前暗盤行動點數已耗盡。' };
    }

    var pCd = state.countries[cid];
    if (action === 'BRIBE') {
      if ((pCd.treasury || 0) < sc.DARK_DEAL_BRIBE_GOLD || (pCd.foodStock || 0) < sc.DARK_DEAL_BRIBE_FOOD) {
        return { ok: false, code: 'NO_RES', message: '府庫或存糧不足以行重金收買（需 ' + sc.DARK_DEAL_BRIBE_GOLD + ' 金、' + sc.DARK_DEAL_BRIBE_FOOD + ' 石糧）。' };
      }
      pCd.treasury -= sc.DARK_DEAL_BRIBE_GOLD;
      pCd.foodStock -= sc.DARK_DEAL_BRIBE_FOOD;
      if (Game.War._economy) {
        Game.War._economy.recordLedger(state, cid, ctx.playerCountryId, 'treasury', -sc.DARK_DEAL_BRIBE_GOLD, '會盟收買使節');
        Game.War._economy.recordLedger(state, cid, ctx.playerCountryId, 'foodStock', -sc.DARK_DEAL_BRIBE_FOOD, '會盟收買禮糧');
      }
    }

    summit.apLeft -= 1;
    var envoy = Game.Negotiation && Game.Negotiation._resolve
      ? Game.Negotiation._resolve.pickEnvoy(state, cid, cmd.envoyId)
      : { ability: 55, name: '行人' };
    var envoyNorm = u.clamp(((envoy.ability || 50) - 50) / 50, -0.5, 0.5);
    var relMod = u.allianceBetween(state, cid, tid) ? sc.DARK_DEAL_REL_BONUS
      : (Game.Diplomacy.isHostilePair(world, state, cid, tid) ? sc.DARK_DEAL_REL_PENALTY : 0);
    var tAgs = (summit.trueAgendas && summit.trueAgendas[tid]) || [];
    var agendaMod = (action === 'LOBBY' && tAgs.indexOf('WEAKEN_PLAYER') !== -1) ? -0.22 : 0;
    var prob = u.clamp((sc.DARK_DEAL_BASE_PROB[action] || 0.5) + envoyNorm * sc.DARK_DEAL_ENVOY_WEIGHT + relMod + agendaMod, 0.12, 0.92);

    var rng = ctx.rootRng.fork('sum_deal:' + summit.id + ':' + (summit.darkDeals.length + 1) + ':' + action + ':' + tid);
    var tName = u.nameOf(world, state, tid);
    var ok = rng.bool(prob);
    var exposed = false;
    var line = '';

    if (action === 'BRIBE') {
      var pers = u.personalityOf(world, state, tid);
      var expProb = u.clamp(sc.DARK_DEAL_BRIBE_EXPOSE_BASE - envoyNorm * 0.15 + (pers === '仁厚守禮' ? 0.12 : 0), 0.08, 0.60);
      if (rng.bool(expProb)) {
        exposed = true;
        ok = false;
        var pen = Math.min(pCd.credit, sc.SUMMIT_BRIBE_EXPOSE_CREDIT_PENALTY);
        pCd.credit = u.r2(pCd.credit - pen);
        if (Game.Pressure && Game.Pressure._covet) {
          Game.Pressure._covet.recordGrudge(state, tid, cid, ctx.settledAbsMonth, sc.SUMMIT_BRIBE_EXPOSE_GRUDGE_DELTA, false);
        }
        summit.voteMods[cid] = (summit.voteMods[cid] || 0) - 1.2;
        line = Tpl().pickLine('DARK_DEAL_LINES', 'BRIBE_EXPOSED', { target: tName }, rng);
      } else if (ok) {
        summit.voteMods[cid] = (summit.voteMods[cid] || 0) + sc.DARK_DEAL_VOTE_WEIGHT_BRIBE;
        line = Tpl().pickLine('DARK_DEAL_LINES', 'BRIBE_OK', { target: tName }, rng);
      } else {
        line = Tpl().pickLine('DARK_DEAL_LINES', 'BRIBE_FAIL', { target: tName }, rng);
      }
    } else if (action === 'LOBBY') {
      if (ok) { summit.voteMods[cid] = (summit.voteMods[cid] || 0) + sc.DARK_DEAL_VOTE_WEIGHT_LOBBY; }
      line = Tpl().pickLine('DARK_DEAL_LINES', ok ? 'LOBBY_OK' : 'LOBBY_FAIL', { target: tName }, rng);
    } else if (action === 'SOW_DISCORD') {
      if (ok) {
        summit.voteMods[tid] = (summit.voteMods[tid] || 0) - sc.DARK_DEAL_DISCORD_PENALTY;
        var otherCid = cmd.secondaryCountryId || (summit.convenerId !== tid && summit.convenerId !== cid ? summit.convenerId : null);
        if (!otherCid) {
          otherCid = (summit.inviteeIds || []).filter(function (x) { return x !== tid && x !== cid; })[0] || null;
        }
        if (otherCid) {
          if (!state.dynamicRelations) { state.dynamicRelations = {}; }
          if (!state.dynamicRelations[tid]) { state.dynamicRelations[tid] = {}; }
          if (!state.dynamicRelations[otherCid]) { state.dynamicRelations[otherCid] = {}; }
          state.dynamicRelations[tid][otherCid] = { hostile: true };
          state.dynamicRelations[otherCid][tid] = { hostile: true };
          if (Game.Pressure && Game.Pressure._covet) {
            Game.Pressure._covet.recordGrudge(state, tid, otherCid, ctx.settledAbsMonth, 8, false);
            Game.Pressure._covet.recordGrudge(state, otherCid, tid, ctx.settledAbsMonth, 8, false);
          }
        }
      }
      line = Tpl().pickLine('DARK_DEAL_LINES', ok ? 'DISCORD_OK' : 'DISCORD_FAIL', { target: tName }, rng);
    } else if (action === 'PROBE') {
      if (ok) { summit.probedTargets[tid] = true; }
      var agLabel = sc.AGENDA_LABELS[tAgs[0]] || '靜觀其變';
      line = Tpl().pickLine('DARK_DEAL_LINES', ok ? 'PROBE_OK' : 'PROBE_FAIL', { target: tName, agenda: agLabel }, rng);
    }

    summit.darkDeals.push({
      action: action, actionLabel: sc.DARK_DEAL_LABELS[action],
      targetCountryId: tid, targetName: tName, ok: ok, exposed: exposed, line: line
    });
    return { ok: true, msg: line };
  }

  Game.Summit._darkDeal = {
    computeHegemonVotes: computeHegemonVotes,
    prepareStageContent: prepareStageContent,
    resolveDarkDealAction: resolveDarkDealAction
  };
})(window.Game);
