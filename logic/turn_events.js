/**
 * logic/turn_events.js
 * 決定性天災、經濟、糧荒與盟約到期事件引擎（支援原主要國與第三階段動態叛變新國）。
 * 所有亂數皆由 actualSeed 加年月經 rng.fork 派生；所有事件皆附 cause 與結構化資料來源（D-023）。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function rollPreFoodEvents(world, state, year, month, absMonth, monthFlags, playerCountryId, travelCache, monthRng, seqRef, B, T) {
    var H = Game.Turn._eventsHelpers;
    var ET = T.EVENT_TYPES;
    var majorIds = H.getAllMajorCountryIds(world, state);
    var riverFordMap = H.buildRiverFordNodesByCountry(world.map, state);
    var events = [];
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var cRng = monthRng.fork('pre:' + cid);
      var hadFlood = false;

      if (monthFlags.isHarvest) {
        var hRoll = cRng.next();
        if (hRoll < T.EVENT_PROB_HARVEST_BUMPER) {
          var bSev = H.pickSeverity(cRng, T);
          events.push(H.createTruthEvent({
            type: ET.HARVEST_BUMPER,
            year: year, month: month, absMonth: absMonth, countryId: cid, severity: bSev,
            cause: ['秋收月（' + month + '月）', '豐收基礎機率命中'],
            truthData: { harvestBonus: T.HARVEST_BUMPER_BONUS[bSev] },
            foodStatusHint: 'ABUNDANT'
          }, world, state, playerCountryId, travelCache, seqRef, B, T));
        } else if (hRoll < T.EVENT_PROB_HARVEST_BUMPER + T.EVENT_PROB_HARVEST_POOR) {
          var pSev = H.pickSeverity(cRng, T);
          events.push(H.createTruthEvent({
            type: ET.HARVEST_POOR,
            year: year, month: month, absMonth: absMonth, countryId: cid, severity: pSev,
            cause: ['秋收月（' + month + '月）', '歉收基礎機率命中'],
            truthData: { harvestPenalty: T.HARVEST_POOR_PENALTY[pSev] },
            foodStatusHint: 'TIGHT'
          }, world, state, playerCountryId, travelCache, seqRef, B, T));
        }
      }

      if (monthFlags.isRainy && riverFordMap[cid] && riverFordMap[cid].length > 0) {
        if (cRng.bool(T.EVENT_PROB_FLOOD)) {
          var fNode = cRng.pick(riverFordMap[cid]);
          var fSev = H.pickSeverity(cRng, T);
          hadFlood = true;
          events.push(H.createTruthEvent({
            type: ET.FLOOD,
            year: year, month: month, absMonth: absMonth, countryId: cid, nodeId: fNode.nodeId, severity: fSev,
            cause: [
              '雨季（' + T.RAINY_MONTHS.join('、') + '月）',
              '境內具河川／渡口連線（' + fNode.edgeId + '）',
              '水患基礎機率命中'
            ],
            truthData: {
              foodLossRate: T.FLOOD_FOOD_LOSS_RATE[fSev],
              harvestPenalty: T.FLOOD_HARVEST_PENALTY[fSev],
              edgeId: fNode.edgeId
            }
          }, world, state, playerCountryId, travelCache, seqRef, B, T));
        }
      }

      if (monthFlags.season === '夏' && !hadFlood) {
        if (cRng.bool(T.EVENT_PROB_DROUGHT)) {
          var dSev = H.pickSeverity(cRng, T);
          events.push(H.createTruthEvent({
            type: ET.DROUGHT,
            year: year, month: month, absMonth: absMonth, countryId: cid, severity: dSev,
            cause: ['夏季（' + T.SEASON_MONTHS['夏'].join('、') + '月）', '旱災基礎機率命中'],
            truthData: {
              foodLossRate: T.DROUGHT_FOOD_LOSS_RATE[dSev],
              harvestPenalty: T.DROUGHT_HARVEST_PENALTY[dSev]
            }
          }, world, state, playerCountryId, travelCache, seqRef, B, T));
        }
      }

      if (cRng.bool(T.EVENT_PROB_PLAGUE)) {
        var plSev = H.pickSeverity(cRng, T);
        events.push(H.createTruthEvent({
          type: ET.PLAGUE,
          year: year, month: month, absMonth: absMonth, countryId: cid, severity: plSev,
          cause: ['全年常態判定', '疫病基礎機率命中'],
          truthData: { popLossRate: T.PLAGUE_POP_LOSS_RATE[plSev] }
        }, world, state, playerCountryId, travelCache, seqRef, B, T));
      }
    }

    return events;
  }

  function collectAllianceExpiryEvents(world, state, year, month, absMonth, playerCountryId, travelCache, seqRef, B, T) {
    var H = Game.Turn._eventsHelpers;
    var ET = T.EVENT_TYPES;
    var events = [];
    var i;
    for (i = 0; i < state.alliances.length; i += 1) {
      var al = state.alliances[i];
      if (al.active && al.expireAbsMonth === absMonth) {
        al.active = false;
        events.push(H.createTruthEvent({
          type: ET.ALLIANCE_EXPIRED,
          year: year, month: month, absMonth: absMonth,
          countryId: al.countryA,
          secondaryCountryId: al.countryB,
          severity: T.ALLIANCE_EXPIRE_SEVERITY,
          cause: ['既有盟約期滿', '締約期限屆至（' + year + '年' + month + '月）'],
          truthData: { allianceId: al.id, wasEffective: Boolean(al.effective) }
        }, world, state, playerCountryId, travelCache, seqRef, B, T));
      }
    }
    return events;
  }

  function evaluateFamineEvents(world, state, year, month, absMonth, playerCountryId, travelCache, seqRef, B, T) {
    var H = Game.Turn._eventsHelpers;
    var ET = T.EVENT_TYPES;
    var majorIds = H.getAllMajorCountryIds(world, state);
    var events = [];
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var cd = state.countries[cid];
      if (!cd) { continue; }
      var monthlyConsume = cd.population * B.FOOD_PER_CAPITA;
      var remMonths = monthlyConsume > 0 ? cd.foodStock / monthlyConsume : 0;

      if (remMonths >= T.FAMINE_MONTHS) {
        cd.inFamine = false;
        cd.famineSeverity = 0;
        continue;
      }

      var famSev = 1;
      if (cd.foodStock <= 0) {
        famSev = 3;
      } else if (remMonths < T.FAMINE_SEVERE_MONTHS) {
        famSev = 2;
      }

      var newlyEntered = !cd.inFamine;
      var escalated = cd.inFamine && famSev > cd.famineSeverity;
      var cooldownDone = cd.inFamine && (
        cd.lastFamineEventAbsMonth === null ||
        (absMonth - cd.lastFamineEventAbsMonth) >= T.FAMINE_REPEAT_INTERVAL_MONTHS
      );

      cd.inFamine = true;
      cd.famineSeverity = famSev;

      if (newlyEntered || escalated || cooldownDone) {
        cd.lastFamineEventAbsMonth = absMonth;
        var reasonTag = newlyEntered ? '存糧跌破糧荒線' : (escalated ? '糧荒嚴重度升級' : '持續糧荒達復報冷卻期');
        events.push(H.createTruthEvent({
          type: ET.FAMINE,
          year: year, month: month, absMonth: absMonth, countryId: cid, severity: famSev,
          cause: ['月底結算口糧不足（低於 ' + T.FAMINE_MONTHS + ' 個月口糧）', reasonTag],
          truthData: { remainingMonths: remMonths, monthEndFoodStock: cd.foodStock },
          foodStatusHint: cd.foodStock <= 0 ? 'EMPTY' : 'CRITICAL'
        }, world, state, playerCountryId, travelCache, seqRef, B, T));
      }
    }

    return events;
  }

  Game.Turn._events = {
    compareIds: function (a, b) { return Game.Turn._eventsHelpers.compareIds(a, b); },
    buildRiverFordNodesByCountry: function (map, state) {
      return Game.Turn._eventsHelpers.buildRiverFordNodesByCountry(map, state);
    },
    createTruthEvent: function (params, world, state, playerCountryId, travelCache, seqRef, B, T) {
      return Game.Turn._eventsHelpers.createTruthEvent(params, world, state, playerCountryId, travelCache, seqRef, B, T);
    },
    rollPreFoodEvents: rollPreFoodEvents,
    collectAllianceExpiryEvents: collectAllianceExpiryEvents,
    evaluateFamineEvents: evaluateFamineEvents
  };
})(window.Game);
