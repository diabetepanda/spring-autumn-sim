/**
 * logic/turn_engine_helpers.js
 * 從 turn_engine.js 拆出（D-056）：開局動態狀態初始化、結構共享複製、
 * 4A/4B 月度戰爭與外交結算、以及 4A 歷史修剪輔助，確保單檔 ≤ 340 行。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function initDynamicState(world, playerCountryId, B, T, opts) {
    var Cal = Game.Turn._calendar;
    var Intel = Game.Turn._intel;
    var FP = Game.Turn._foodPop;
    var CT = Game.Court.DEFAULT_CONST;
    var majorIds = Object.keys(world.truth.countries).sort(compareIds);
    var countries = {};
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var tc = world.truth.countries[cid];
      countries[cid] = {
        foodStock: Math.max(0, Math.round(tc.foodStock)),
        population: Math.max(T.POP_MIN, Math.round(tc.population)),
        popFrac: 0,
        troops: Math.max(1, Math.round(tc.troops)),
        foodYield: Math.max(0, Math.round(tc.foodYield)),
        pendingHarvestPenalty: 0,
        inFamine: false,
        famineSeverity: 0,
        lastFamineEventAbsMonth: null
      };
    }

    var nodeOwners = {};
    var nodeTypes = {};
    for (i = 0; i < world.map.nodes.length; i += 1) {
      nodeOwners[world.map.nodes[i].id] = world.map.nodes[i].owner;
      nodeTypes[world.map.nodes[i].id] = world.map.nodes[i].type;
    }

    var alliances = FP.initAlliances(world, B, T);
    var perception = Intel.initPlayerPerception(world, playerCountryId, alliances, B, T);
    var court = Game.Court._init.initCourts(world, B, CT);
    var startAbs = Cal.toAbsMonth(1, B.START_MONTH, B);

    var dyn = {
      year: 1,
      month: B.START_MONTH,
      absMonth: startAbs,
      turnIndex: 0,
      lastSettled: null,
      monthFlags: Cal.getMonthFlags(B.START_MONTH, B, T),
      countries: countries,
      dynamicCountries: {},
      dynamicCountriesTruth: {},
      dynamicRelations: {},
      nodeOwners: nodeOwners,
      nodeTypes: nodeTypes,
      alliances: alliances,
      court: court,
      truthEvents: [],
      perception: perception,
      pendingTriggers: [],
      lastStopReasons: [],
      nextEventSeq: 1
    };
    if (Game.War && Game.War._util) {
      Game.War._util.initWarState(world, dyn, B, T, Game.War.DEFAULT_CONST);
    }
    if (Game.Exp4ap && Game.Exp4ap._session) {
      Game.Exp4ap._session.ensure4apState(world, dyn, playerCountryId);
    }
    if (Game.Pressure && Game.Pressure._engine) {
      var initDiff = (opts && opts.difficulty) ? opts.difficulty : Game.Pressure._engine.consumeInitDifficultyOnce();
      dyn.difficulty = initDiff;
      Game.Pressure._engine.ensurePressureState(dyn, initDiff);
    }
    if (Game.Negotiation && Game.Negotiation._engine) {
      Game.Negotiation._engine.ensureNegotiationState(dyn);
    }
    if (Game.Summit && Game.Summit._engine) {
      Game.Summit._engine.ensureSummitState(dyn);
    }
    if (Game.CourtDebate && Game.CourtDebate._engine) {
      Game.CourtDebate._engine.ensureDebateState(dyn);
    }
    return dyn;
  }

  function cloneStateForStep(prevState, forceDeep) {
    if (forceDeep) { return Game.Serialize.deepClone(prevState); }
    var out = {};
    var ks = Object.keys(prevState);
    var i;
    for (i = 0; i < ks.length; i += 1) {
      var k = ks[i];
      if (k === 'truthEvents') {
        out.truthEvents = prevState.truthEvents.slice();
      } else if (k === 'perception') {
        var pOut = {};
        var pks = Object.keys(prevState.perception);
        var pi;
        for (pi = 0; pi < pks.length; pi += 1) {
          var pk = pks[pi];
          pOut[pk] = (pk === 'intel' && Array.isArray(prevState.perception.intel))
            ? prevState.perception.intel.slice()
            : Game.Serialize.deepClone(prevState.perception[pk]);
        }
        out.perception = pOut;
      } else {
        out[k] = Game.Serialize.deepClone(prevState[k]);
      }
    }
    return out;
  }

  function pruneWarHistory(state, settledAbsMonth, W) {
    if (!state.war) { return; }
    var cutoff = settledAbsMonth - W.WAR_RECORD_KEEP_MONTHS;
    if (cutoff > 0) {
      state.war.wars = state.war.wars.filter(function (w) { return w.active || (w.endAbsMonth || 0) >= cutoff; });
      state.war.truces = state.war.truces.filter(function (tr) { return tr.active || tr.expireAbsMonth >= cutoff; });
      state.war.proposals = state.war.proposals.filter(function (p) { return p.status === 'pending'; });
      state.war.directiveHistory = state.war.directiveHistory.filter(function (h) { return h.absMonth >= cutoff; });
      if (Array.isArray(state.war.coalitions)) {
        var cCut = settledAbsMonth - 12;
        state.war.coalitions = state.war.coalitions.filter(function (c) { return c.active || (c.endAbsMonth || 0) >= cCut; });
      }
    }
    var sumCap = (Game.Exp4b15c && Game.Exp4b15c.DEFAULT_CONST) ? Game.Exp4b15c.DEFAULT_CONST.WAR_SUMMARY_MAX_KEEP : 12;
    if (Array.isArray(state.war.warSummaries) && state.war.warSummaries.length > sumCap) {
      state.war.warSummaries = state.war.warSummaries.slice(state.war.warSummaries.length - sumCap);
    }
    if (state.perception && Array.isArray(state.perception.warSummaries) && state.perception.warSummaries.length > sumCap) {
      state.perception.warSummaries = state.perception.warSummaries.slice(state.perception.warSummaries.length - sumCap);
    }
    if (state.pendingTriggers.length > 250 && state.war.triggerCursor > 150) {
      var drop = state.war.triggerCursor - 100;
      state.pendingTriggers = state.pendingTriggers.slice(drop);
      state.war.triggerCursor -= drop;
    }
    if (Game.Summit && Game.Summit._engine && Game.Summit._engine.pruneSummitHistory) {
      Game.Summit._engine.pruneSummitHistory(state);
    }
    if (Game.CourtDebate && Game.CourtDebate._engine && Game.CourtDebate._engine.pruneDebateHistory) {
      Game.CourtDebate._engine.pruneDebateHistory(state);
    }
  }

  function stepWarMonth(params) {
    var nextState = params.state;
    var world = params.world;
    var playerCountryId = params.playerCountryId;
    var W = params.W;
    var CT = params.CT;
    var warEvents = params.warEvents;
    if (!nextState.war || !W) { return null; }

    Game.War._util.ensureAll(world, nextState, W);
    var wCtx = {
      world: world, state: nextState, playerCountryId: playerCountryId,
      settledYear: params.settledYear, settledMonth: params.settledMonth, settledAbsMonth: params.settledAbsMonth,
      travelCache: params.travelCache, seqRef: params.seqRef, rootRng: params.rootRng,
      B: params.B, T: params.T, events: warEvents, suppressRandom: Boolean(params.suppressRandomEvents)
    };
    var completedCmds = Game.War._domestic.stepDomesticMonth(world, nextState, W, params.B, params.T, playerCountryId, wCtx);
    var dipStep = Game.Diplomacy.stepDiplomacyMonth(wCtx, W);
    if (!params.suppressRandomEvents) {
      Game.Directive.stepDirectivesMonth(wCtx, W);
    }
    if (Game.Coalition && Game.Coalition._engine && Game.Coalition._engine.stepCoalitionsMonth) {
      Game.Coalition._engine.stepCoalitionsMonth(wCtx, W);
    }
    var pressureStep = { newMassingWarnings: [], newUltimatums: [] };
    if (!params.suppressRandomEvents && Game.Pressure && Game.Pressure._engine) {
      pressureStep = Game.Pressure._engine.stepPressureMonth(wCtx, W);
      if (Array.isArray(wCtx.newMassingsFromDirectives) && wCtx.newMassingsFromDirectives.length > 0) {
        pressureStep.newMassingWarnings = wCtx.newMassingsFromDirectives.concat(pressureStep.newMassingWarnings);
      }
    }
    // 方針與合縱可能於本月新增對玩家求和／求援提議，彙整本月新建之玩家待回應提議
    var peaceProps = [];
    var allProps = Array.isArray(nextState.war.proposals) ? nextState.war.proposals : [];
    var i;
    for (i = 0; i < allProps.length; i += 1) {
      var pr = allProps[i];
      if (pr && pr.status === 'pending' && pr.toCountryId === playerCountryId && pr.createdAbsMonth === params.settledAbsMonth) {
        if (pr.kind === 'PEACE' && pr.stopFastForward !== false) { peaceProps.push(pr); }
        else if (pr.kind === 'CALL_ALLY' && dipStep.pendingPlayerCalls.indexOf(pr) === -1) {
          dipStep.pendingPlayerCalls.push(pr);
        }
      }
    }

    var armStep = Game.War._armies.stepArmiesMonth(wCtx, W);
    var summitStep = { invited: false, sessionStarted: false };
    if (!params.suppressRandomEvents && Game.Summit && Game.Summit._engine) {
      summitStep = Game.Summit._engine.stepSummitMonth(wCtx, W);
    }
    var debateStep = { debateOpened: false };
    var preDebateWarStep = {
      pressureStep: pressureStep,
      pendingPlayerCalls: dipStep.pendingPlayerCalls,
      pendingPlayerPeaceProposals: peaceProps
    };
    if (!params.suppressRandomEvents && Game.CourtDebate && Game.CourtDebate._engine) {
      debateStep = Game.CourtDebate._engine.stepCourtDebateMonth(wCtx, preDebateWarStep, summitStep, params.baseMonthEvents || [], params.courtEvents || []);
    }
    var pBattleReps = Game.War._reports.generateBattleReports(
      nextState, world, playerCountryId, armStep.playerBattleEvents, params.monthRng.fork('wrep'), CT
    );
    Game.War._economy.finalizePlayerLedger(nextState, playerCountryId);
    var pCd = nextState.countries[playerCountryId];
    if (pCd) {
      nextState.war.playerHistory.push({
        y: params.settledYear, m: params.settledMonth, pop: pCd.population, food: pCd.foodStock,
        troops: pCd.troops, tre: pCd.treasury
      });
      if (nextState.war.playerHistory.length > W.PLAYER_HISTORY_KEEP_MONTHS) {
        nextState.war.playerHistory = nextState.war.playerHistory.slice(nextState.war.playerHistory.length - W.PLAYER_HISTORY_KEEP_MONTHS);
      }
    }
    pruneWarHistory(nextState, params.settledAbsMonth, W);
    return {
      enemyEnteredPlayer: armStep.enemyEnteredPlayer,
      playerBattleReports: pBattleReps,
      playerSiegeAlerts: armStep.playerSiegeAlerts || [],
      pendingPlayerCalls: dipStep.pendingPlayerCalls,
      pendingPlayerPeaceProposals: peaceProps,
      expiredPlayerTruces: dipStep.expiredPlayerTruces,
      completedCmds: completedCmds,
      pressureStep: pressureStep,
      summitStep: summitStep,
      debateStep: debateStep,
      playerFallen: Boolean(nextState.war.playerFallen)
    };
  }

  Game.Turn._engineHelpers = {
    initDynamicState: initDynamicState,
    cloneStateForStep: cloneStateForStep,
    pruneWarHistory: pruneWarHistory,
    stepWarMonth: stepWarMonth
  };
})(window.Game);
