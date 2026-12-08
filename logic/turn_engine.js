/**
 * logic/turn_engine.js
 * 回合引擎主流程（完全決定性、不呼叫 AI、不碰 DOM）：
 * - initDynamicState：建立開局動態狀態，派生盟約期限與第三階段朝廷（D-025）
 * - stepOneMonth：依 D-007 順序完成糧食人口、朝廷（繼承／調查／招募／徵兆／叛變／奏報／進言）、情報抵達、觸發點與原子驗證
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function cloneStateForStep(prevState, forceDeep) {
    return Game.Turn._engineHelpers.cloneStateForStep(prevState, forceDeep);
  }

  function pruneWarHistory(state, settledAbsMonth, W) {
    return Game.Turn._engineHelpers.pruneWarHistory(state, settledAbsMonth, W);
  }

  function initDynamicState(world, playerCountryId, B, T) {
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
    return dyn;
  }

  function stepOneMonth(world, prevState, playerCountryId, B, T, options) {
    var opts = options || {};
    var Cal = Game.Turn._calendar;
    var Ev = Game.Turn._events;
    var FP = Game.Turn._foodPop;
    var Intel = Game.Turn._intel;
    var Trig = Game.Turn._triggers;
    var Val = Game.Turn._validate;
    var CT = opts.courtConst || Game.Court.DEFAULT_CONST;
    var W = opts.warConst || (Game.War ? Game.War.DEFAULT_CONST : null);
    var prevTruthLen = prevState.truthEvents ? prevState.truthEvents.length : 0;
    var prevIntelLen = prevState.perception && prevState.perception.intel ? prevState.perception.intel.length : 0;

    var nextState = cloneStateForStep(prevState, Boolean(opts.forceFullClone));
    var settledYear = prevState.year;
    var settledMonth = prevState.month;
    var settledAbsMonth = prevState.absMonth;
    var monthFlags = Cal.getMonthFlags(settledMonth, B, T);
    var baseCache = opts.travelCache || Cal.buildPlayerTravelCache(world, playerCountryId, B);
    // 4A：每回合依當前動態歸屬同步國都快取複本，避免跨讀檔或重複測時污染共用 travelCache
    var capCopy = {};
    Object.keys(baseCache.capitalNodeByCountry || {}).forEach(function (k) { capCopy[k] = baseCache.capitalNodeByCountry[k]; });
    Object.keys(nextState.nodeTypes || {}).forEach(function (nid) {
      if (nextState.nodeTypes[nid] === '都' && nextState.nodeOwners[nid]) {
        capCopy[nextState.nodeOwners[nid]] = nid;
      }
    });
    var travelCache = {
      playerCountryId: baseCache.playerCountryId,
      playerCapitalNodeId: capCopy[playerCountryId] || baseCache.playerCapitalNodeId,
      distByNodeId: baseCache.distByNodeId,
      capitalNodeByCountry: capCopy,
      nodeById: baseCache.nodeById
    };
    var seqRef = { value: nextState.nextEventSeq };
    if (nextState.war && Game.War._economy) {
      Game.War._economy.beginPlayerLedger(nextState, playerCountryId, settledYear, settledMonth);
    }

    // 確保動態叛變新國之國都亦在 travelCache 中
    if (nextState.dynamicCountries) {
      var dynIds = Object.keys(nextState.dynamicCountries);
      var di;
      for (di = 0; di < dynIds.length; di += 1) {
        var dcid = dynIds[di];
        if (!travelCache.capitalNodeByCountry[dcid]) {
          travelCache.capitalNodeByCountry[dcid] = nextState.dynamicCountries[dcid].capitalNodeId;
        }
      }
    }

    var rootRng = Game.RNG.createRng(world.meta.actualSeed);
    var monthRng = rootRng.fork('turn:' + settledYear + ':' + settledMonth);

    // 1. 收成前天災、盟約到期與測試注入事件
    var preEvents = opts.suppressRandomEvents
      ? []
      : Ev.rollPreFoodEvents(
          world, nextState, settledYear, settledMonth, settledAbsMonth,
          monthFlags, playerCountryId, travelCache, monthRng, seqRef, B, T
        );
    var allianceEvents = Ev.collectAllianceExpiryEvents(
      world, nextState, settledYear, settledMonth, settledAbsMonth,
      playerCountryId, travelCache, seqRef, B, T
    );

    var injectedEvents = [];
    if (Array.isArray(opts.injectEvents)) {
      var idx;
      for (idx = 0; idx < opts.injectEvents.length; idx += 1) {
        var spec = opts.injectEvents[idx];
        injectedEvents.push(Ev.createTruthEvent({
          type: spec.type,
          year: settledYear, month: settledMonth, absMonth: settledAbsMonth,
          countryId: spec.countryId,
          secondaryCountryId: spec.secondaryCountryId || null,
          nodeId: spec.nodeId || null,
          severity: spec.severity || 1,
          cause: Array.isArray(spec.cause) && spec.cause.length ? spec.cause : ['測試構造事件'],
          truthData: spec.truthData || {},
          foodStatusHint: spec.foodStatusHint || null
        }, world, nextState, playerCountryId, travelCache, seqRef, B, T));
      }
    }

    var earlyEvents = preEvents.concat(allianceEvents, injectedEvents);
    var harvestAdjByCountry = FP.applyPreFoodDisasters(nextState, earlyEvents, T);

    // 2. D-007 固定順序糧食結算與糧荒判定
    FP.settleFoodAndPopMonth(world, nextState, monthFlags, harvestAdjByCountry, B, T, playerCountryId);
    var famineEvents = opts.suppressFamineCheck
      ? []
      : Ev.evaluateFamineEvents(
          world, nextState, settledYear, settledMonth, settledAbsMonth,
          playerCountryId, travelCache, seqRef, B, T
        );

    // 3. 人口月變動
    FP.settlePopulationMonth(world, nextState, B, T, playerCountryId);

    // 4. 第三階段朝廷月結算（年齡繼承、調查、招募、徵兆、叛變／政變、奏報、進言、AI 規則）
    var baseMonthEvents = earlyEvents.concat(famineEvents);
    var courtStep = nextState.court
      ? Game.Court.stepCourtsMonth({
          state: nextState,
          world: world,
          playerCountryId: playerCountryId,
          settledYear: settledYear,
          settledMonth: settledMonth,
          settledAbsMonth: settledAbsMonth,
          travelCache: travelCache,
          seqRef: seqRef,
          monthRng: monthRng.fork('court'),
          baseMonthEvents: baseMonthEvents,
          B: B,
          T: T,
          CT: CT,
          suppressRandom: Boolean(opts.suppressRandomEvents)
        })
      : { courtEvents: [], completedInvestigations: [], playerWarningMinisters: [] };

    // 4.5 第四階段 A：內政、外交、規則式戰略方針、行軍與戰鬥攻城、領兵戰報（D-030~D-034）
    var warEvents = [];
    var warStep = null;
    if (nextState.war && W) {
      Game.War._util.ensureAll(world, nextState, W);
      var wCtx = {
        world: world, state: nextState, playerCountryId: playerCountryId,
        settledYear: settledYear, settledMonth: settledMonth, settledAbsMonth: settledAbsMonth,
        travelCache: travelCache, seqRef: seqRef, rootRng: rootRng, B: B, T: T,
        events: warEvents, suppressRandom: Boolean(opts.suppressRandomEvents)
      };
      var completedCmds = Game.War._domestic.stepDomesticMonth(world, nextState, W, B, T, playerCountryId, wCtx);
      var dipStep = Game.Diplomacy.stepDiplomacyMonth(wCtx, W);
      if (!opts.suppressRandomEvents) {
        Game.Directive.stepDirectivesMonth(wCtx, W);
      }
      var armStep = Game.War._armies.stepArmiesMonth(wCtx, W);
      var pBattleReps = Game.War._reports.generateBattleReports(
        nextState, world, playerCountryId, armStep.playerBattleEvents, monthRng.fork('wrep'), CT
      );
      Game.War._economy.finalizePlayerLedger(nextState, playerCountryId);
      // 記錄玩家近 24 月國力快照供極簡折線圖
      var pCd = nextState.countries[playerCountryId];
      if (pCd) {
        nextState.war.playerHistory.push({
          y: settledYear, m: settledMonth, pop: pCd.population, food: pCd.foodStock,
          troops: pCd.troops, tre: pCd.treasury
        });
        if (nextState.war.playerHistory.length > W.PLAYER_HISTORY_KEEP_MONTHS) {
          nextState.war.playerHistory = nextState.war.playerHistory.slice(nextState.war.playerHistory.length - W.PLAYER_HISTORY_KEEP_MONTHS);
        }
      }
      pruneWarHistory(nextState, settledAbsMonth, W);
      warStep = {
        enemyEnteredPlayer: armStep.enemyEnteredPlayer,
        playerBattleReports: pBattleReps,
        playerSiegeAlerts: armStep.playerSiegeAlerts || [],
        pendingPlayerCalls: dipStep.pendingPlayerCalls,
        expiredPlayerTruces: dipStep.expiredPlayerTruces,
        completedCmds: completedCmds,
        playerFallen: Boolean(nextState.war.playerFallen)
      };
    }

    // 4.8 4A+：奏章（不寫入 truthEvents）、延遲／逾期後果與朝廷認知關係更新（D-036、D-037）
    var memStep = null;
    if (Game.Exp4ap && Game.Exp4ap._memEngine && W) {
      Game.Exp4ap._session.ensure4apState(world, nextState, playerCountryId);
      memStep = Game.Exp4ap._memEngine.stepMemorialsMonth(
        world, nextState, playerCountryId, settledYear, settledMonth, settledAbsMonth,
        monthRng.fork('memorial'), B, T, W, CT, Game.Exp4ap.DEFAULT_CONST, Boolean(opts.suppressRandomEvents)
      );
      Game.Exp4ap._rel.syncCourtRelationsFromMonth(
        nextState, playerCountryId, settledYear, settledMonth, settledAbsMonth, Game.Exp4ap.DEFAULT_CONST
      );
    }

    var monthEvents = baseMonthEvents.concat(courtStep.courtEvents, warEvents);
    var i;
    for (i = 0; i < monthEvents.length; i += 1) {
      nextState.truthEvents.push(monthEvents[i]);
    }
    nextState.nextEventSeq = seqRef.value;

    // 5. 派送本月抵達玩家之情報並驗證大臣奏報戰績
    var knownRelationsBeforeArrival = Game.Serialize.deepClone(nextState.perception.knownRelations);
    var delivery = Intel.deliverArrivingIntel(
      nextState, world, playerCountryId, settledYear, settledMonth, settledAbsMonth, B, T
    );

    // 6. 收集 AI 重新決策觸發點（純函式，含 A/B 類觸發與 4A 觸發）
    var newTriggers = Trig.collectRedecisionTriggers(prevState, nextState, monthEvents, T, world);
    for (i = 0; i < newTriggers.length; i += 1) {
      nextState.pendingTriggers.push(newTriggers[i]);
    }
    // 記錄敵軍靠近國都旗標供下月去重
    if (nextState.war && W) {
      var nearMap = {};
      var gMap = Game.War._routes.getGraph(world, B);
      Game.War._util.activeIds(world, nextState).forEach(function (cidN) {
        var cp = Game.War._util.capitalOf(nextState, cidN);
        if (!cp) { return; }
        var aList = (gMap.adj[cp] || []).map(function (x) { return x.to; });
        aList.push(cp);
        if (nextState.war.armies.some(function (ar) { return ar.ownerCountryId !== cidN && Game.War._util.activeWar(nextState, cidN, ar.ownerCountryId) && aList.indexOf(ar.nodeId) !== -1; })) {
          nearMap[cidN] = true;
        }
      });
      nextState.war.prevEnemyNear = nearMap;
    }

    // 7. 評估停下條件（含第三階段朝廷與 4A 戰爭／外交／命令停下、4B-1.5 首次敵軍斥候預警）
    var newScoutWarnings = opts.suppressRandomEvents ? []
      : ((nextState.perception && Array.isArray(nextState.perception.enemyScoutReports))
        ? nextState.perception.enemyScoutReports.filter(function (sr) {
            return sr && sr.arrivedAbsMonth === settledAbsMonth && sr.isFirstAlert;
          })
        : []);
    var stopReasons = Trig.evaluateStopConditions({
      playerCountryId: playerCountryId,
      settledAbsMonth: settledAbsMonth,
      arrivedIntel: delivery.arrivedIntel,
      arrivedTruthEvents: delivery.arrivedTruthEvents,
      monthEvents: monthEvents,
      allPendingTriggers: nextState.pendingTriggers,
      newTriggersThisMonth: newTriggers,
      knownRelationsBeforeArrival: knownRelationsBeforeArrival,
      consecutiveMonths: opts.consecutiveMonths || 1,
      isFastForward: Boolean(opts.isFastForward),
      courtStep: opts.suppressRandomEvents ? null : courtStep,
      warStep: opts.suppressRandomEvents ? null : warStep,
      memStep: opts.suppressRandomEvents ? null : memStep,
      newScoutWarnings: newScoutWarnings
    }, T);

    // 8. 推進時鐘至下個月月初
    var nextYM = Cal.nextYearMonth(settledYear, settledMonth, B);
    nextState.year = nextYM.year;
    nextState.month = nextYM.month;
    nextState.absMonth = Cal.toAbsMonth(nextYM.year, nextYM.month, B);
    nextState.turnIndex = prevState.turnIndex + 1;
    nextState.lastSettled = { year: settledYear, month: settledMonth, absMonth: settledAbsMonth };
    nextState.monthFlags = Cal.getMonthFlags(nextYM.month, B, T);
    nextState.lastStopReasons = stopReasons;

    if (typeof opts.afterStepMutator === 'function') {
      opts.afterStepMutator(nextState);
    }

    var valOpts = (opts.forceFullValidate || typeof opts.afterStepMutator === 'function')
      ? null
      : { incremental: true, prevTruthLen: prevTruthLen, prevIntelLen: prevIntelLen };
    var vRes = Val.validateDynamicState(nextState, world, B, T, valOpts);
    if (!vRes.ok) {
      return {
        ok: false,
        code: 'TURN_VALIDATION_FAILED',
        message: '回合狀態驗證失敗：' + vRes.errors.join('；'),
        validationErrors: vRes.errors,
        nextState: null,
        monthEvents: [],
        arrivedIntel: [],
        newTriggers: [],
        stopReasons: []
      };
    }

    return {
      ok: true,
      code: 'OK',
      message: '已完成第 ' + settledYear + ' 年 ' + settledMonth + ' 月結算。',
      validationErrors: [],
      nextState: nextState,
      monthEvents: monthEvents,
      arrivedIntel: delivery.arrivedIntel,
      newTriggers: newTriggers,
      stopReasons: stopReasons
    };
  }

  Game.Turn.initDynamicState = initDynamicState;
  Game.Turn.stepOneMonth = stepOneMonth;
  Game.Turn.getMonthFlags = function (month, B, T) {
    return Game.Turn._calendar.getMonthFlags(month, B || Game.Balance.DEFAULT_CONST, T || Game.Turn.DEFAULT_CONST);
  };
  Game.Turn.validateDynamicState = function (state, world, B, T) {
    return Game.Turn._validate.validateDynamicState(state, world, B || Game.Balance.DEFAULT_CONST, T || Game.Turn.DEFAULT_CONST);
  };
})(window.Game);
