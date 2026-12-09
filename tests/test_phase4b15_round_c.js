/**
 * tests/test_phase4b15_round_c.js
 * 4B-1.5 C 回合自動化測試 70～72（上篇，D-057～D-059）：
 * - 測試 70（C-1）：AI 求和不再替玩家決定（建 pending 提議、快轉停下一次、接受／拒絕／逾期、AI 間不變）
 * - 測試 71（C-2）：附條件和談（單純停戰／割讓一城／賠款、接受率順序、AI 戰敗附條件、條款執行）
 * - 測試 72（C-3）：破城戰利品數字正確、玩家戰後結算卡（安撫 vs 劫掠）、AI 固定預設
 * 測試 73～75 見 tests/test_phase4b15_round_c_b.js。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function boot(seed) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T);
    return { world: world, pid: pid, state: state, B: B, T: T, W: W, CT: CT };
  }

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    Game.Storage.setDriver({
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    });
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function hasAnyTruthLeak(obj) {
    var CT = Game.Court.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    return Boolean(
      Game.Balance._public.scanObjectForTruthLeaks(obj, []) ||
      Game.Turn._validate.scanCourtKeys(obj, CT.COURT_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, W.WAR_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, EC.MEMORIAL_TRUTH_ONLY_KEYS)
    );
  }

  function makeDipCtx(world, state, pid, B, T) {
    return {
      world: world, state: state, playerCountryId: pid,
      settledYear: state.year, settledMonth: state.month, settledAbsMonth: state.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(world, pid, B),
      seqRef: { value: state.nextEventSeq },
      rootRng: Game.RNG.createRng(world.meta.actualSeed),
      B: B, T: T, events: []
    };
  }

  function runTest70PeaceProposalNoAutoDecide() {
    var ctx = boot('ROUND_C_PEACE_70');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var ai1 = ids[1];
    var ai2 = ids[2];
    var st = Game.Serialize.deepClone(ctx.state);
    var dCtx = makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
    Game.Diplomacy.createWarRecord(dCtx, ai1, pid, '測試宣戰', false, ctx.W);
    st.war.wars[st.war.wars.length - 1].startAbsMonth = st.absMonth - 12;

    st.war.directives[ai1] = {
      type: 'DEFEND', targetCountryId: pid,
      startAbsMonth: st.absMonth - 5, maxEndAbsMonth: st.absMonth + 12, reasonCodes: []
    };
    st.countries[ai1].lastDirectiveDecideAbsMonth = st.absMonth;
    var step1 = Game.Turn.stepOneMonth(ctx.world, st, pid, ctx.B, ctx.T, { isFastForward: true, consecutiveMonths: 1 });
    var st1 = step1.nextState;
    var warStillActive = Boolean(Game.War._util.activeWar(st1, ai1, pid));
    var peaceProp = (st1.war.proposals || []).filter(function (p) {
      return p.kind === 'PEACE' && p.fromCountryId === ai1 && p.toCountryId === pid && p.status === 'pending';
    })[0];
    var stopOk = step1.stopReasons.some(function (r) { return r.code === ctx.T.STOP_REASON_CODES.PEACE_PROPOSAL_RECEIVED; });

    var stRej = Game.Serialize.deepClone(st1);
    var rEv = Game.Diplomacy.evalDiplomacy(ctx.world, stRej, pid, { type: 'RESPOND_PROPOSAL', proposalId: peaceProp ? peaceProp.id : '', accept: false }, ctx.B, ctx.T, ctx.W);
    if (rEv.ok) { rEv.apply(makeDipCtx(ctx.world, stRej, pid, ctx.B, ctx.T)); }
    var rejectKeepsWar = Boolean(rEv.ok && Game.War._util.activeWar(stRej, ai1, pid));

    var stExp = Game.Serialize.deepClone(st1);
    var m;
    for (m = 0; m < 4; m += 1) {
      stExp = Game.Turn.stepOneMonth(ctx.world, stExp, pid, ctx.B, ctx.T, { suppressRandomEvents: true }).nextState;
    }
    var expStillWar = Boolean(Game.War._util.activeWar(stExp, ai1, pid)) &&
      !stExp.war.proposals.some(function (p) { return p.id === (peaceProp && peaceProp.id) && p.status === 'pending'; });

    var stAcc = Game.Serialize.deepClone(st1);
    var aEv = Game.Diplomacy.evalDiplomacy(ctx.world, stAcc, pid, { type: 'RESPOND_PROPOSAL', proposalId: peaceProp ? peaceProp.id : '', accept: true }, ctx.B, ctx.T, ctx.W);
    if (aEv.ok) { aEv.apply(makeDipCtx(ctx.world, stAcc, pid, ctx.B, ctx.T)); }
    var acceptEndsWar = Boolean(aEv.ok && !Game.War._util.activeWar(stAcc, ai1, pid) && Game.War._util.activeTruce(stAcc, ai1, pid));

    var stAi = Game.Serialize.deepClone(ctx.state);
    var aiCtx = makeDipCtx(ctx.world, stAi, pid, ctx.B, ctx.T);
    Game.Diplomacy.createWarRecord(aiCtx, ai1, ai2, '測試互戰', false, ctx.W);
    var wAi = Game.War._util.activeWar(stAi, ai1, ai2);
    var probBase = Game.Diplomacy.computePeaceAcceptProb(ctx.world, stAi, ai1, ai2, wAi, ctx.W);
    var aiEval = Game.Diplomacy.evalDiplomacy(ctx.world, stAi, ai1, { type: 'PROPOSE_PEACE', targetCountryId: ai2 }, ctx.B, ctx.T, ctx.W);
    if (aiEval.ok) { aiEval.apply(aiCtx); }
    var aiNoPending = !stAi.war.proposals.some(function (p) { return p.kind === 'PEACE' && p.fromCountryId === ai1 && p.toCountryId === ai2; });
    var aiProbUnchanged = Math.abs(aiEval.acceptProb - probBase) < 1e-9;

    return {
      pass: Boolean(warStillActive && peaceProp && stopOk && rejectKeepsWar && expStillWar && acceptEndsWar && aiNoPending && aiProbUnchanged),
      detail: 'active=' + warStillActive + ' prop=' + Boolean(peaceProp) + ' stop=' + stopOk +
        ' rej=' + rejectKeepsWar + ' exp=' + expStillWar + ' acc=' + acceptEndsWar + ' aiSame=' + (aiNoPending && aiProbUnchanged)
    };
  }

  function runTest71ConditionalPeaceTerms() {
    var ctx = boot('ROUND_C_COND_71');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var foe = ids.filter(function (c) { return c !== pid && Game.War._util.ownedNodes(ctx.state, c).length >= 3; })[0] || ids[1];
    var st = Game.Serialize.deepClone(ctx.state);
    st.countries[pid].treasury = 500;
    st.countries[foe].treasury = 500;
    var dCtx = makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
    Game.Diplomacy.createWarRecord(dCtx, pid, foe, '條件測試戰', false, ctx.W);

    var evWhite = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_PEACE', targetCountryId: foe, termType: 'WHITE_PEACE' }, ctx.B, ctx.T, ctx.W);
    var evOfferInd = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_PEACE', targetCountryId: foe, termType: 'INDEMNITY', direction: 'offer' }, ctx.B, ctx.T, ctx.W);
    var evOfferCede = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_PEACE', targetCountryId: foe, termType: 'CEDE_CITY', direction: 'offer' }, ctx.B, ctx.T, ctx.W);
    var evDemInd = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_PEACE', targetCountryId: foe, termType: 'INDEMNITY', direction: 'demand' }, ctx.B, ctx.T, ctx.W);
    var evDemCede = Game.Diplomacy.evalDiplomacy(ctx.world, st, pid, { type: 'PROPOSE_PEACE', targetCountryId: foe, termType: 'CEDE_CITY', direction: 'demand' }, ctx.B, ctx.T, ctx.W);
    var probOrderOk = evOfferCede.ok && evOfferInd.ok && evWhite.ok && evDemInd.ok && evDemCede.ok &&
      evOfferCede.acceptProb >= evOfferInd.acceptProb &&
      evOfferInd.acceptProb > evWhite.acceptProb &&
      evWhite.acceptProb > evDemInd.acceptProb &&
      evDemInd.acceptProb >= evDemCede.acceptProb;

    var stCede = Game.Serialize.deepClone(st);
    var warC = Game.War._util.activeWar(stCede, pid, foe);
    var cedeNode = evDemCede.terms.cedeNodeId;
    var prevPlayerCities = Game.War._util.ownedNodes(stCede, pid).length;
    Game.Exp4b15c._peace.executePeaceSettlement(makeDipCtx(ctx.world, stCede, pid, ctx.B, ctx.T), pid, foe, warC, evDemCede.terms, ctx.B, ctx.T, ctx.W);
    var cedeExecOk = stCede.nodeOwners[cedeNode] === pid &&
      Game.War._util.ownedNodes(stCede, pid).length === prevPlayerCities + 1 &&
      !Game.War._util.activeWar(stCede, pid, foe) &&
      Boolean(Game.War._util.activeTruce(stCede, pid, foe));

    var stInd = Game.Serialize.deepClone(st);
    var warI = Game.War._util.activeWar(stInd, pid, foe);
    var amt = evDemInd.terms.indemnityAmount;
    Game.Exp4b15c._peace.executePeaceSettlement(makeDipCtx(ctx.world, stInd, pid, ctx.B, ctx.T), pid, foe, warI, evDemInd.terms, ctx.B, ctx.T, ctx.W);
    var indExecOk = stInd.countries[pid].treasury === 500 + amt && stInd.countries[foe].treasury === 500 - amt;

    var stDefeat = Game.Serialize.deepClone(st);
    stDefeat.countries[foe].troops = Math.round(stDefeat.countries[pid].troops * 0.4);
    var aiCmd = Game.Exp4b15c._peace.buildAiPeaceCmdToPlayer(ctx.world, stDefeat, foe, pid);
    var aiDefeatTermsOk = aiCmd.termType === 'CEDE_CITY' || aiCmd.termType === 'INDEMNITY';

    return {
      pass: Boolean(probOrderOk && cedeExecOk && indExecOk && aiDefeatTermsOk),
      detail: 'order=' + probOrderOk + ' cede=' + cedeExecOk + ' ind=' + indExecOk + ' aiDefeat=' + aiDefeatTermsOk
    };
  }

  function runTest72PostBattleLootAndSettlement() {
    var ctx = boot('ROUND_C_LOOT_72');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ids[0];
    var foe = ids.filter(function (c) { return c !== pid && Game.War._util.ownedNodes(ctx.state, c).length >= 2; })[0] || ids[1];
    var targetNode = Game.War._util.ownedNodes(ctx.state, foe).filter(function (nid) { return ctx.state.nodeTypes[nid] !== '都'; })[0];
    if (!targetNode) { return { pass: false, detail: '找不到非國都敵城' }; }

    var st = Game.Serialize.deepClone(ctx.state);
    var c15 = Game.Exp4b15c.DEFAULT_CONST;
    var ne = st.war.nodeEconomy[targetNode];
    var preGar = 1200;
    var expected = Game.Exp4b15c._warLoot.computeCityLootNumbers(st.nodeTypes[targetNode], ne.pop, ne.foodYield, preGar);
    var formulaOk = expected.plunder.food > expected.pacify.food &&
      expected.plunder.treasury > expected.pacify.treasury &&
      expected.plunder.troops > expected.pacify.troops &&
      expected.pacify.food === Math.round(expected.base.food * c15.LOOT_PACIFY_MULT) &&
      expected.plunder.food === Math.round(expected.base.food * c15.LOOT_PLUNDER_MULT);

    var dCtx = makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
    Game.War._conquest.captureNode(dCtx, targetNode, pid, ctx.W, { preGarrison: preGar });
    var card = st.war.pendingLootCards[0];
    var cardCreated = Boolean(card && card.nodeId === targetNode && card.status === 'pending' &&
      card.pacify.food === expected.pacify.food && card.plunder.treasury === expected.plunder.treasury);

    var stPac = Game.Serialize.deepClone(st);
    var stPlu = Game.Serialize.deepClone(st);
    stPac.countries[pid].publicOrder = 70;
    stPlu.countries[pid].publicOrder = 70;
    var beforeFood = stPac.countries[pid].foodStock;
    var beforeTre = stPac.countries[pid].treasury;
    var beforeDef = stPlu.war.nodeDefenses[targetNode];
    var evPac = Game.Exp4b15c._warLoot.evalResolveBattleLoot(ctx.world, stPac, pid, { cardId: card.id, mode: 'pacify' }, ctx.T, ctx.W);
    var evPlu = Game.Exp4b15c._warLoot.evalResolveBattleLoot(ctx.world, stPlu, pid, { cardId: card.id, mode: 'plunder' }, ctx.T, ctx.W);
    evPac.apply();
    evPlu.apply();

    var choiceDiffOk = (stPlu.countries[pid].foodStock - beforeFood) > (stPac.countries[pid].foodStock - beforeFood) &&
      (stPlu.countries[pid].treasury - beforeTre) > (stPac.countries[pid].treasury - beforeTre) &&
      stPac.countries[pid].publicOrder >= 70 &&
      stPlu.countries[pid].publicOrder < 62 &&
      stPlu.war.nodeDefenses[targetNode] <= beforeDef;

    var stAi = Game.Serialize.deepClone(ctx.state);
    var aiCid = ids[2] || foe;
    var aiTarget = Game.War._util.ownedNodes(stAi, foe).filter(function (nid) { return stAi.nodeTypes[nid] !== '都'; })[0];
    var aiBeforeTre = stAi.countries[aiCid].treasury;
    Game.War._conquest.captureNode(makeDipCtx(ctx.world, stAi, pid, ctx.B, ctx.T), aiTarget, aiCid, ctx.W, { preGarrison: 1000 });
    var aiDefaultOk = stAi.war.pendingLootCards.length === 0 && stAi.countries[aiCid].treasury > aiBeforeTre;

    return {
      pass: Boolean(formulaOk && cardCreated && choiceDiffOk && aiDefaultOk),
      detail: 'formula=' + formulaOk + ' card=' + cardCreated + ' choice=' + choiceDiffOk + ' aiDef=' + aiDefaultOk
    };
  }

  globalScope.GameTestPhase4b15RoundC = {
    _helpers: {
      boot: boot,
      withMemDriver: withMemDriver,
      hasAnyTruthLeak: hasAnyTruthLeak,
      makeDipCtx: makeDipCtx
    },
    runTest70PeaceProposalNoAutoDecide: runTest70PeaceProposalNoAutoDecide,
    runTest71ConditionalPeaceTerms: runTest71ConditionalPeaceTerms,
    runTest72PostBattleLootAndSettlement: runTest72PostBattleLootAndSettlement
  };
})(window);
