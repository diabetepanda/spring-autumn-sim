/**
 * logic/turn_triggers.js
 * 1. 純函式：collectRedecisionTriggers(prevState, nextState, monthEvents, TURN_CONST, world)
 *    擴充為 A 類（立即重決，不受冷卻）與 B 類（受 REDECIDE_COOLDOWN_MONTHS 冷卻）。
 * 2. 快轉停下判定已拆出至 logic/turn_stops.js，本檔保留 Game.Turn._triggers.evaluateStopConditions 轉發。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function isNaturalDisasterType(type, ET) {
    return type === ET.FLOOD || type === ET.DROUGHT || type === ET.PLAGUE || type === ET.HARVEST_POOR;
  }

  function collectRedecisionTriggers(prevState, nextState, monthEvents, TURN_CONST, world) {
    var T = TURN_CONST || Game.Turn.DEFAULT_CONST;
    var W = Game.War && Game.War.DEFAULT_CONST ? Game.War.DEFAULT_CONST : null;
    var ET = T.EVENT_TYPES;
    var TT = T.TRIGGER_TYPES;
    var list = Array.isArray(monthEvents) ? monthEvents : [];
    var out = [];
    var seen = {};
    var i;

    function pushUnique(countryId, triggerType, evId, yr, mo, priority) {
      if (!countryId) { return; }
      var key = countryId + '|' + triggerType + '|' + evId;
      if (seen[key]) { return; }
      seen[key] = true;
      out.push({ countryId: countryId, triggerType: triggerType, eventId: evId, year: yr, month: mo, priority: priority || 'B' });
    }

    for (i = 0; i < list.length; i += 1) {
      var ev = list[i];
      if (!ev || !ev.id) { continue; }
      var td = ev.truthData || {};
      if (ev.type === ET.FAMINE) {
        var wasFamine = prevState && prevState.countries && prevState.countries[ev.countryId] && prevState.countries[ev.countryId].inFamine;
        if (!wasFamine) { pushUnique(ev.countryId, TT.FAMINE, ev.id, ev.year, ev.month, 'B'); }
      } else if (ev.type === ET.ALLIANCE_EXPIRED) {
        pushUnique(ev.countryId, TT.ALLIANCE_EXPIRED, ev.id, ev.year, ev.month, 'B');
        if (ev.secondaryCountryId) { pushUnique(ev.secondaryCountryId, TT.ALLIANCE_EXPIRED, ev.id, ev.year, ev.month, 'B'); }
      } else if (ev.type === ET.RULER_DEATH) {
        pushUnique(ev.countryId, TT.RULER_DEATH, ev.id, ev.year, ev.month, 'A');
      } else if (ev.type === ET.REBELLION) {
        pushUnique(ev.countryId, TT.REBELLION, ev.id, ev.year, ev.month, 'A');
        if (ev.secondaryCountryId) { pushUnique(ev.secondaryCountryId, TT.REBELLION, ev.id, ev.year, ev.month, 'A'); }
      } else if (isNaturalDisasterType(ev.type, ET) && ev.severity >= T.SEVERE_DISASTER_SEVERITY) {
        pushUnique(ev.countryId, TT.SEVERE_DISASTER, ev.id, ev.year, ev.month, 'B');
      } else if (ev.type === ET.WAR_DECLARED) {
        pushUnique(ev.secondaryCountryId, TT.WAR_DECLARED_ON_SELF, ev.id, ev.year, ev.month, 'A');
        if (td.wasBetrayal) { pushUnique(ev.secondaryCountryId, TT.ALLY_BETRAYED, ev.id, ev.year, ev.month, 'A'); }
      } else if (ev.type === ET.BATTLE_RESULT && W && (td.loserLossRate || 0) >= W.MAJOR_DEFEAT_LOSS_RATIO) {
        pushUnique(td.loserId || ev.secondaryCountryId, TT.MAJOR_DEFEAT, ev.id, ev.year, ev.month, 'B');
      } else if (ev.type === ET.CITY_CAPTURED) {
        var defId = td.defenderId || ev.secondaryCountryId;
        if (defId && !td.isMinor) { pushUnique(defId, TT.NODE_LOST, ev.id, ev.year, ev.month, 'B'); }
      }
    }

    if (world && nextState && nextState.war && W) {
      var U = Game.War._util;
      var g = Game.War._routes.getGraph(world, Game.Balance.DEFAULT_CONST);
      var cids = U.activeIds(world, nextState);
      var yr = nextState.year;
      var mo = nextState.month;
      for (i = 0; i < cids.length; i += 1) {
        var cid = cids[i];
        var cap = U.capitalOf(nextState, cid);
        if (!cap) { continue; }
        var adjIds = (g.adj[cap] || []).map(function (x) { return x.to; });
        adjIds.push(cap);
        var hasEnemyNear = nextState.war.armies.some(function (a) {
          return a.ownerCountryId !== cid && U.activeWar(nextState, cid, a.ownerCountryId) && adjIds.indexOf(a.nodeId) !== -1;
        });
        if (hasEnemyNear && !(prevState && prevState.war && prevState.war.prevEnemyNear && prevState.war.prevEnemyNear[cid])) {
          pushUnique(cid, TT.ENEMY_NEAR_CAPITAL, 'NEAR_' + cid + '_' + nextState.absMonth, yr, mo, 'A');
        }
      }
      var weakSet = {};
      for (i = 0; i < list.length; i += 1) {
        var e2 = list[i];
        if (e2.type === ET.REBELLION || (e2.type === ET.CITY_CAPTURED && e2.truthData && e2.truthData.wasCapital)) {
          weakSet[e2.type === ET.REBELLION ? e2.countryId : (e2.truthData.defenderId || e2.secondaryCountryId)] = e2.id;
        }
      }
      for (i = 0; i < cids.length; i += 1) {
        var wc = cids[i];
        var baseT = world.truth.countries[wc] ? world.truth.countries[wc].troops : 2000;
        var prevT = prevState && prevState.countries && prevState.countries[wc] ? prevState.countries[wc].troops : baseT;
        var nextT = nextState.countries[wc] ? nextState.countries[wc].troops : baseT;
        if (prevT >= baseT * W.OPPORTUNITY_WEAK_RATIO && nextT < baseT * W.OPPORTUNITY_WEAK_RATIO) {
          weakSet[wc] = 'WEAK_' + wc + '_' + nextState.absMonth;
        }
      }
      var weakKeys = Object.keys(weakSet).sort(compareIds);
      for (i = 0; i < weakKeys.length; i += 1) {
        var targetW = weakKeys[i];
        var nbrs = Game.Directive._score.findNeighborMajors(world, nextState, targetW, W.SIT_NEIGHBOR_REACH_MONTHS, Game.Balance.DEFAULT_CONST);
        var j;
        for (j = 0; j < nbrs.length; j += 1) {
          pushUnique(nbrs[j], TT.NEIGHBOR_OPPORTUNITY, weakSet[targetW], yr, mo, 'B');
        }
      }
    }

    out.sort(function (a, b) {
      var c1 = compareIds(a.countryId, b.countryId);
      if (c1 !== 0) { return c1; }
      var c2 = compareIds(a.triggerType, b.triggerType);
      return c2 !== 0 ? c2 : compareIds(a.eventId, b.eventId);
    });
    return out;
  }

  function evaluateStopConditions(params, T) {
    return Game.Turn._stops.evaluateStopConditions(params, T);
  }

  Game.Turn.collectRedecisionTriggers = collectRedecisionTriggers;
  Game.Turn._triggers = {
    collectRedecisionTriggers: collectRedecisionTriggers,
    evaluateStopConditions: evaluateStopConditions
  };
})(window.Game);
