/**
 * tests/test_turn_stops_and_cal.js
 * 第二階段自動化測試 17、18：
 * - 測試 17：停下條件 (a)~(e) 專屬構造情境驗證（含持續糧荒不連停、條件 (d) 嚴守抵達時點與玩家公開關係）
 * - 測試 18：12 個月季節與旗標全表驗證、D-007 收成先於口糧邊界、collectRedecisionTriggers 純函式驗證
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function findCountryWithMinDelay(world, playerId, minDelay, excludeMap, B, T) {
    var Cal = Game.Turn._calendar;
    var cache = Cal.buildPlayerTravelCache(world, playerId, B);
    var majorIds = Object.keys(world.truth.countries).sort();
    var i;
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      if (cid === playerId || (excludeMap && excludeMap[cid])) {
        continue;
      }
      var d = Cal.computeIntelDelayMonths(playerId, cid, null, null, cache, T);
      if (d >= minDelay) {
        return { countryId: cid, delay: d, cache: cache };
      }
    }
    return null;
  }

  function hasCode(reasons, code) {
    return (reasons || []).some(function (r) { return r.code === code; });
  }

  function runTest17StopRules() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var ET = T.EVENT_TYPES;
    var SC = T.STOP_REASON_CODES;
    var Cal = Game.Turn._calendar;
    var world = Game.WorldGen.generatePlayableWorld('PHASE2_STOPS_SEED', B).world;
    var majorIds = Object.keys(world.truth.countries).sort();
    var playerId = majorIds[0];
    var travelCache = Cal.buildPlayerTravelCache(world, playerId, B);

    // 情境 (a)：遠方嚴重度 >= STOP_SEVERITY 事件，在抵達月才觸發 SEVERE_INTEL
    var stA = Game.Turn.initDynamicState(world, playerId, B, T);
    stA.perception.knownRelations = { allyIds: [], enemyIds: [] };
    var remoteA = findCountryWithMinDelay(world, playerId, 2, null, B, T);
    var stepA0 = Game.Turn.stepOneMonth(world, stA, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      isFastForward: true,
      consecutiveMonths: 1,
      injectEvents: [{
        type: ET.DROUGHT,
        countryId: remoteA.countryId,
        severity: T.STOP_SEVERITY,
        cause: ['測試構造條件(a)']
      }]
    });
    var aSilentBefore = !hasCode(stepA0.stopReasons, SC.SEVERE_INTEL);
    stA = stepA0.nextState;
    var k;
    for (k = 1; k < remoteA.delay; k += 1) {
      var midA = Game.Turn.stepOneMonth(world, stA, playerId, B, T, {
        travelCache: travelCache,
        suppressRandomEvents: true,
        suppressFamineCheck: true,
        isFastForward: true,
        consecutiveMonths: k + 1
      });
      if (hasCode(midA.stopReasons, SC.SEVERE_INTEL)) {
        aSilentBefore = false;
      }
      stA = midA.nextState;
    }
    var arrA = Game.Turn.stepOneMonth(world, stA, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      isFastForward: true,
      consecutiveMonths: remoteA.delay + 1
    });
    var condAOk = aSilentBefore && hasCode(arrA.stopReasons, SC.SEVERE_INTEL);

    // 情境 (b)：本國事件抵達停下＋本國新糧荒停下，但持續糧荒在冷卻期內不每個月都停
    var stB1 = Game.Turn.initDynamicState(world, playerId, B, T);
    var stepB1 = Game.Turn.stepOneMonth(world, stB1, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      isFastForward: true,
      consecutiveMonths: 1,
      injectEvents: [{
        type: ET.HARVEST_BUMPER,
        countryId: playerId,
        severity: 1,
        cause: ['測試構造本國一般事件']
      }]
    });
    var bEventOk = hasCode(stepB1.stopReasons, SC.PLAYER_EVENT_OR_FAMINE);

    var stB2 = Game.Turn.initDynamicState(world, playerId, B, T);
    stB2.alliances = [];
    // 設定本國存糧為 0，使連續兩月皆處於嚴重度 3 糧荒：第 1 月新進入必停，第 2 月冷卻中不停
    stB2.countries[playerId].foodStock = 0;
    var famMonth1 = Game.Turn.stepOneMonth(world, stB2, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      isFastForward: true,
      consecutiveMonths: 1
    });
    var famMonth2 = Game.Turn.stepOneMonth(world, famMonth1.nextState, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      isFastForward: true,
      consecutiveMonths: 2
    });
    var bFamineCooldownOk = hasCode(famMonth1.stopReasons, SC.PLAYER_EVENT_OR_FAMINE) &&
      !hasCode(famMonth2.stopReasons, SC.PLAYER_EVENT_OR_FAMINE);
    var condBOk = bEventOk && bFamineCooldownOk;

    // 情境 (c)：本國盟約到期停下
    var stC = Game.Turn.initDynamicState(world, playerId, B, T);
    var partnerC = majorIds[1];
    stC.alliances = [{
      id: 'AL_TEST_C',
      countryA: playerId,
      countryB: partnerC,
      effective: true,
      startAbsMonth: stC.absMonth,
      expireYear: stC.year,
      expireMonth: stC.month,
      expireAbsMonth: stC.absMonth,
      active: true
    }];
    var stepC = Game.Turn.stepOneMonth(world, stC, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      isFastForward: true,
      consecutiveMonths: 1
    });
    var condCOk = hasCode(stepC.stopReasons, SC.PLAYER_ALLIANCE_EXPIRED);

    // 情境 (d)：遠方「玩家認知敵國」與「認知盟國」觸發點於情報抵達月停下；暗中敵視（不在認知內）不觸發
    var stD = Game.Turn.initDynamicState(world, playerId, B, T);
    var remoteEnemy = findCountryWithMinDelay(world, playerId, 2, null, B, T);
    var exclude1 = {};
    exclude1[remoteEnemy.countryId] = true;
    var remoteSecret = findCountryWithMinDelay(world, playerId, 2, exclude1, B, T);
    stD.perception.knownRelations = {
      allyIds: [],
      enemyIds: [remoteEnemy.countryId]
    };
    stD.alliances = [];

    // 注入嚴重度 2（< STOP_SEVERITY）的 FAMINE，避免條件 (a) 干擾，專測條件 (d)
    var d0 = Game.Turn.stepOneMonth(world, stD, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      isFastForward: true,
      consecutiveMonths: 1,
      injectEvents: [
        { type: ET.FAMINE, countryId: remoteEnemy.countryId, severity: 2, cause: ['測試認知敵國糧荒'] }
      ]
    });
    var dSilentBefore = !hasCode(d0.stopReasons, SC.RELEVANT_REDECISION_TRIGGER);
    stD = d0.nextState;
    for (k = 1; k < remoteEnemy.delay; k += 1) {
      var midD = Game.Turn.stepOneMonth(world, stD, playerId, B, T, {
        travelCache: travelCache,
        suppressRandomEvents: true,
        suppressFamineCheck: true,
        isFastForward: true,
        consecutiveMonths: k + 1
      });
      if (hasCode(midD.stopReasons, SC.RELEVANT_REDECISION_TRIGGER)) {
        dSilentBefore = false;
      }
      stD = midD.nextState;
    }
    var arrD = Game.Turn.stepOneMonth(world, stD, playerId, B, T, {
      travelCache: travelCache,
      suppressRandomEvents: true,
      suppressFamineCheck: true,
      isFastForward: true,
      consecutiveMonths: remoteEnemy.delay + 1
    });
    var dArrivedTriggers = hasCode(arrD.stopReasons, SC.RELEVANT_REDECISION_TRIGGER);

    // 驗證認知盟國（allyIds）觸發點於情報抵達月亦會觸發 (d)
    var dAllyArrivedOk = true;
    if (remoteEnemy) {
      var stDAlly = Game.Turn.initDynamicState(world, playerId, B, T);
      stDAlly.perception.knownRelations = { allyIds: [remoteEnemy.countryId], enemyIds: [] };
      stDAlly.alliances = [];
      var daStep = Game.Turn.stepOneMonth(world, stDAlly, playerId, B, T, {
        travelCache: travelCache,
        suppressRandomEvents: true,
        suppressFamineCheck: true,
        isFastForward: true,
        consecutiveMonths: 1,
        injectEvents: [
          { type: ET.FAMINE, countryId: remoteEnemy.countryId, severity: 2, cause: ['測試認知盟國糧荒'] }
        ]
      });
      if (hasCode(daStep.stopReasons, SC.RELEVANT_REDECISION_TRIGGER)) {
        dAllyArrivedOk = false;
      }
      stDAlly = daStep.nextState;
      for (k = 1; k <= remoteEnemy.delay; k += 1) {
        var daNext = Game.Turn.stepOneMonth(world, stDAlly, playerId, B, T, {
          travelCache: travelCache,
          suppressRandomEvents: true,
          suppressFamineCheck: true,
          isFastForward: true,
          consecutiveMonths: k + 1
        });
        if (k < remoteEnemy.delay && hasCode(daNext.stopReasons, SC.RELEVANT_REDECISION_TRIGGER)) {
          dAllyArrivedOk = false;
        }
        if (k === remoteEnemy.delay && !hasCode(daNext.stopReasons, SC.RELEVANT_REDECISION_TRIGGER)) {
          dAllyArrivedOk = false;
        }
        stDAlly = daNext.nextState;
      }
    }

    // 驗證非認知敵盟國（即便在真相敵視）不觸發 (d)
    var dSecretSilent = true;
    if (remoteSecret) {
      var stDSec = Game.Turn.initDynamicState(world, playerId, B, T);
      stDSec.perception.knownRelations = { allyIds: [], enemyIds: [] };
      stDSec.alliances = [];
      var ds0 = Game.Turn.stepOneMonth(world, stDSec, playerId, B, T, {
        travelCache: travelCache,
        suppressRandomEvents: true,
        suppressFamineCheck: true,
        isFastForward: true,
        consecutiveMonths: 1,
        injectEvents: [
          { type: ET.FAMINE, countryId: remoteSecret.countryId, severity: 2, cause: ['測試非認知敵國不應觸發d'] }
        ]
      });
      stDSec = ds0.nextState;
      for (k = 1; k <= remoteSecret.delay; k += 1) {
        var dsNext = Game.Turn.stepOneMonth(world, stDSec, playerId, B, T, {
          travelCache: travelCache,
          suppressRandomEvents: true,
          suppressFamineCheck: true,
          isFastForward: true,
          consecutiveMonths: k + 1
        });
        if (hasCode(dsNext.stopReasons, SC.RELEVANT_REDECISION_TRIGGER)) {
          dSecretSilent = false;
        }
        stDSec = dsNext.nextState;
      }
    }
    var condDOk = dSilentBefore && dArrivedTriggers && dAllyArrivedOk && dSecretSilent;

    // 情境 (e)：無事連續快轉滿 FAST_FORWARD_MAX_MONTHS 個月一律停下
    var stE = Game.Turn.initDynamicState(world, playerId, B, T);
    stE.alliances = [];
    var monthsRun = 0;
    var stoppedReasonsE = [];
    for (k = 1; k <= T.FAST_FORWARD_MAX_MONTHS; k += 1) {
      var stepE = Game.Turn.stepOneMonth(world, stE, playerId, B, T, {
        travelCache: travelCache,
        suppressRandomEvents: true,
        suppressFamineCheck: true,
        isFastForward: true,
        consecutiveMonths: k
      });
      stE = stepE.nextState;
      monthsRun += 1;
      if (stepE.stopReasons.length > 0) {
        stoppedReasonsE = stepE.stopReasons;
        break;
      }
    }
    var condEOk = monthsRun === T.FAST_FORWARD_MAX_MONTHS &&
      hasCode(stoppedReasonsE, SC.MAX_MONTHS_REACHED);

    return {
      pass: condAOk && condBOk && condCOk && condDOk && condEOk,
      a: condAOk,
      b: condBOk,
      bEvent: bEventOk,
      bFamineCooldown: bFamineCooldownOk,
      c: condCOk,
      d: condDOk,
      dSecretSilent: dSecretSilent,
      e: condEOk,
      eMonths: monthsRun
    };
  }

  function runTest18CalendarAndPureTriggers() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var expected = {
      1:  { season: '冬', isWinter: true,  isRainy: false, isFarmBusy: false, isHarvest: false },
      2:  { season: '春', isWinter: false, isRainy: false, isFarmBusy: false, isHarvest: false },
      3:  { season: '春', isWinter: false, isRainy: false, isFarmBusy: false, isHarvest: false },
      4:  { season: '春', isWinter: false, isRainy: false, isFarmBusy: true,  isHarvest: false },
      5:  { season: '夏', isWinter: false, isRainy: true,  isFarmBusy: true,  isHarvest: false },
      6:  { season: '夏', isWinter: false, isRainy: true,  isFarmBusy: false, isHarvest: false },
      7:  { season: '夏', isWinter: false, isRainy: false, isFarmBusy: false, isHarvest: false },
      8:  { season: '秋', isWinter: false, isRainy: false, isFarmBusy: false, isHarvest: false },
      9:  { season: '秋', isWinter: false, isRainy: false, isFarmBusy: true,  isHarvest: true  },
      10: { season: '秋', isWinter: false, isRainy: false, isFarmBusy: false, isHarvest: false },
      11: { season: '冬', isWinter: true,  isRainy: false, isFarmBusy: false, isHarvest: false },
      12: { season: '冬', isWinter: true,  isRainy: false, isFarmBusy: false, isHarvest: false }
    };

    var monthRows = [];
    var calOk = true;
    var m;
    for (m = 1; m <= B.MONTHS_PER_YEAR; m += 1) {
      var actual = Game.Turn.getMonthFlags(m, B, T);
      var exp = expected[m];
      var match = actual.season === exp.season &&
        actual.isWinter === exp.isWinter &&
        actual.isRainy === exp.isRainy &&
        actual.isFarmBusy === exp.isFarmBusy &&
        actual.isHarvest === exp.isHarvest &&
        typeof B.SEASON_COEF[actual.season] === 'number';
      if (!match) {
        calOk = false;
      }
      monthRows.push({ month: m, actual: actual, pass: match });
    }

    // 驗證 D-007：收成月（9月）存糧為 0 時，先收成入倉再扣口糧，月底應剩 foodYield - ration > 0
    var world = Game.WorldGen.generatePlayableWorld('PHASE2_D007_SEED', B).world;
    var majorIds = Object.keys(world.truth.countries).sort();
    var pid = majorIds[0];
    var stD007 = Game.Turn.initDynamicState(world, pid, B, T);
    stD007.month = B.HARVEST_MONTH;
    stD007.absMonth = Game.Turn._calendar.toAbsMonth(stD007.year, stD007.month, B);
    stD007.monthFlags = Game.Turn.getMonthFlags(B.HARVEST_MONTH, B, T);
    stD007.countries[pid].foodStock = 0;
    var expectedAfterHarvest = Math.round(world.truth.countries[pid].foodYield) -
      Math.round(stD007.countries[pid].population * B.FOOD_PER_CAPITA);
    var resD007 = Game.Turn.stepOneMonth(world, stD007, pid, B, T, {
      suppressRandomEvents: true,
      suppressFamineCheck: true
    });
    var d007Ok = resD007.ok && resD007.nextState.countries[pid].foodStock === expectedAfterHarvest &&
      expectedAfterHarvest > 0;

    // 驗證 collectRedecisionTriggers 純函式與三種觸發類型
    var mockEvents = [
      { id: 'E_1', type: T.EVENT_TYPES.FAMINE, countryId: 'C01', severity: 1, year: 1, month: 4 },
      { id: 'E_2', type: T.EVENT_TYPES.FLOOD, countryId: 'C02', severity: T.SEVERE_DISASTER_SEVERITY, year: 1, month: 5 },
      { id: 'E_3', type: T.EVENT_TYPES.FLOOD, countryId: 'C03', severity: T.SEVERE_DISASTER_SEVERITY - 1, year: 1, month: 5 },
      { id: 'E_4', type: T.EVENT_TYPES.ALLIANCE_EXPIRED, countryId: 'C01', secondaryCountryId: 'C04', severity: 2, year: 1, month: 6 }
    ];
    var beforeMock = Game.Serialize.canonicalStringify(mockEvents);
    var triggers = Game.Turn.collectRedecisionTriggers({}, {}, mockEvents, T);
    var pureOk = Game.Serialize.canonicalStringify(mockEvents) === beforeMock;
    var trigTypesOk = triggers.length === 4 &&
      triggers.some(function (x) { return x.countryId === 'C01' && x.triggerType === T.TRIGGER_TYPES.FAMINE; }) &&
      triggers.some(function (x) { return x.countryId === 'C02' && x.triggerType === T.TRIGGER_TYPES.SEVERE_DISASTER; }) &&
      triggers.some(function (x) { return x.countryId === 'C01' && x.triggerType === T.TRIGGER_TYPES.ALLIANCE_EXPIRED; }) &&
      triggers.some(function (x) { return x.countryId === 'C04' && x.triggerType === T.TRIGGER_TYPES.ALLIANCE_EXPIRED; });

    return {
      pass: calOk && d007Ok && pureOk && trigTypesOk,
      calOk: calOk,
      d007Ok: d007Ok,
      pureOk: pureOk,
      trigTypesOk: trigTypesOk,
      monthRows: monthRows
    };
  }

  globalScope.GameTestTurnStopsAndCal = {
    runTest17StopRules: runTest17StopRules,
    runTest18CalendarAndPureTriggers: runTest18CalendarAndPureTriggers
  };
})(window);
