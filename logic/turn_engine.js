/**
 * logic/turn_engine.js
 * 回合引擎主流程（完全決定性、不呼叫 AI、不碰 DOM；D-056 拆出 initDynamicState 與 stepWarMonth 至 turn_engine_helpers.js）：
 * - initDynamicState：建立開局動態狀態，派生盟約期限與第三階段朝廷（D-025）
 * - stepOneMonth：依 D-007 順序完成糧食人口、朝廷、戰爭外交、奏章、情報抵達、觸發點與原子驗證
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function initDynamicState(world, playerCountryId, B, T, opts) {
    return Game.Turn._engineHelpers.initDynamicState(world, playerCountryId, B, T, opts);
  }

  function stepOneMonth(world, prevState, playerCountryId, B, T, options) {
    var opts = options || {};
    var Cal = Game.Turn._calendar;
    var Ev = Game.Turn._events;
    var FP = Game.Turn._foodPop;
    var Intel = Game.Turn._intel;
    var Trig = Game.Turn._triggers;
    var Val = Game.Turn._validate;
    var H = Game.Turn._engineHelpers;
    var CT = opts.courtConst || Game.Court.DEFAULT_CONST;
    var W = opts.warConst || (Game.War ? Game.War.DEFAULT_CONST : null);
    var prevTruthLen = prevState.truthEvents ? prevState.truthEvents.length : 0;
    var prevIntelLen = prevState.perception && prevState.perception.intel ? prevState.perception.intel.length : 0;

    var nextState = H.cloneStateForStep(prevState, Boolean(opts.forceFullClone));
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

    // 4. 第三階段朝廷月結算
    var baseMonthEvents = earlyEvents.concat(famineEvents);
    var courtStep = nextState.court
      ? Game.Court.stepCourtsMonth({
          state: nextState, world: world, playerCountryId: playerCountryId,
          settledYear: settledYear, settledMonth: settledMonth, settledAbsMonth: settledAbsMonth,
          travelCache: travelCache, seqRef: seqRef, monthRng: monthRng.fork('court'),
          baseMonthEvents: baseMonthEvents, B: B, T: T, CT: CT,
          suppressRandom: Boolean(opts.suppressRandomEvents)
        })
      : { courtEvents: [], completedInvestigations: [], playerWarningMinisters: [] };

    // 4.5 第四階段 A/B：內政、外交、規則方針、合縱聯軍、行軍攻城、領兵戰報
    var warEvents = [];
    var warStep = H.stepWarMonth({
      world: world, state: nextState, playerCountryId: playerCountryId,
      settledYear: settledYear, settledMonth: settledMonth, settledAbsMonth: settledAbsMonth,
      travelCache: travelCache, seqRef: seqRef, rootRng: rootRng, monthRng: monthRng,
      B: B, T: T, W: W, CT: CT, warEvents: warEvents,
      baseMonthEvents: baseMonthEvents,
      courtEvents: courtStep.courtEvents || [],
      suppressRandomEvents: Boolean(opts.suppressRandomEvents)
    });

    // 4.8 4A+：奏章、延遲／逾期後果與朝廷認知關係更新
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
    if (!opts.suppressRandomEvents && Game.Coalition && Game.Coalition._view && Game.Coalition._view.stepCoalitionRumors) {
      Game.Coalition._view.stepCoalitionRumors(world, nextState, playerCountryId);
    }

    // 6. 收集 AI 重新決策觸發點
    var newTriggers = Trig.collectRedecisionTriggers(prevState, nextState, monthEvents, T, world);
    for (i = 0; i < newTriggers.length; i += 1) {
      nextState.pendingTriggers.push(newTriggers[i]);
    }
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

    // 7. 評估停下條件
    var newScoutWarnings = opts.suppressRandomEvents ? []
      : ((nextState.perception && Array.isArray(nextState.perception.enemyScoutReports))
        ? nextState.perception.enemyScoutReports.filter(function (sr) {
            return sr && sr.arrivedAbsMonth === settledAbsMonth && sr.isFirstAlert;
          })
        : []);
    var negAct = (nextState.war && nextState.war.negotiation && nextState.war.negotiation.active && nextState.war.negotiation.active.status === 'active')
      ? nextState.war.negotiation.active : null;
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
      newScoutWarnings: newScoutWarnings,
      negotiationWaiting: Boolean(negAct),
      negotiationId: negAct ? negAct.id : null,
      wasAlreadyFallen: Boolean(prevState.war && prevState.war.playerFallen)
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
        ok: false, code: 'TURN_VALIDATION_FAILED',
        message: '回合狀態驗證失敗：' + vRes.errors.join('；'),
        validationErrors: vRes.errors,
        nextState: null, monthEvents: [], arrivedIntel: [], newTriggers: [], stopReasons: []
      };
    }

    return {
      ok: true, code: 'OK',
      message: '已完成第 ' + settledYear + ' 年 ' + settledMonth + ' 月結算。',
      validationErrors: [], nextState: nextState, monthEvents: monthEvents,
      arrivedIntel: delivery.arrivedIntel, newTriggers: newTriggers, stopReasons: stopReasons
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
