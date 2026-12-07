/**
 * logic/garrison_advice.js
 * D-044 守城建議兵力。純函式：不改狀態、不消耗主亂數、不讀敵軍真實兵力。
 * 兵力數字只取 perception.nodeIntel.gEst（斥候與已抵達戰報刷新後的感知守軍）。
 * 已抵達的 perception.intel 只用來判斷「誰可能來犯」，不從中讀真實傷亡或兵力。
 * 守住機率沿用 assault_sim.simulateOneRun（獨立 rng.fork）。本城城防用玩家已看見的 nodeDefenses。
 */
(function (Game) {
  'use strict';

  var cache = {};

  function C() { return Game.Clarity.DEFAULT_CONST; }
  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function resetGarrisonAdviceCache() { cache = {}; }

  function formatComma(n) {
    return Game.ClarityText ? Game.ClarityText.formatComma(n) : String(Math.round(n));
  }

  function buildAdj(world) {
    var adj = {};
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var edges = (world && world.map && world.map.edges) ? world.map.edges : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) { adj[nodes[i].id] = []; }
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (adj[e.from]) { adj[e.from].push(e.to); }
      if (adj[e.to]) { adj[e.to].push(e.from); }
    }
    Object.keys(adj).forEach(function (k) { adj[k].sort(cmpId); });
    return adj;
  }

  function hopsFrom(adj, origin, maxHops) {
    var dist = {};
    var q = [origin];
    dist[origin] = 0;
    var qi = 0;
    while (qi < q.length) {
      var cur = q[qi];
      qi += 1;
      if (dist[cur] >= maxHops) { continue; }
      var nbs = adj[cur] || [];
      var i;
      for (i = 0; i < nbs.length; i += 1) {
        if (dist[nbs[i]] === undefined) {
          dist[nbs[i]] = dist[cur] + 1;
          q.push(nbs[i]);
        }
      }
    }
    return dist;
  }

  function dipEdge(state, a, b) {
    var edges = state.perception && state.perception.diplomacyEdges;
    if (!edges || !a || !b) { return null; }
    var k = a < b ? (a + '|' + b) : (b + '|' + a);
    return edges[k] || null;
  }

  function isAlly(state, player, other) {
    var kr = state.perception && state.perception.knownRelations;
    if (kr && kr.allyIds && kr.allyIds.indexOf(other) !== -1) { return true; }
    var e = dipEdge(state, player, other);
    return Boolean(e && e.status === 'allied');
  }

  function arrivedAgainstPlayer(state, player, other) {
    var list = (state.perception && state.perception.intel) ? state.perception.intel : [];
    var ET = Game.Turn.DEFAULT_CONST.EVENT_TYPES;
    var i;
    for (i = 0; i < list.length; i += 1) {
      var it = list[i];
      if (!it || (it.eventType !== ET.BATTLE_RESULT && it.eventType !== ET.CITY_CAPTURED)) { continue; }
      var hit = it.countryId === other || it.secondaryCountryId === other;
      var vs = it.countryId === player || it.secondaryCountryId === player;
      if (hit && vs) { return true; }
    }
    return false;
  }

  function isThreatOwner(world, state, player, other) {
    if (!other || other === player) { return false; }
    if (isAlly(state, player, other)) { return false; }
    var kr = (state.perception && state.perception.knownRelations) || {};
    if (kr.enemyIds && kr.enemyIds.indexOf(other) !== -1) { return true; }
    var e = dipEdge(state, player, other);
    if (e && (e.status === 'war' || e.status === 'hostile')) { return true; }
    if (arrivedAgainstPlayer(state, player, other)) { return true; }
    if (!world.public || !world.public.countries || !world.public.countries[other]) { return true; }
    return false;
  }

  function nodeName(world, nid) {
    var nodes = world.map && world.map.nodes ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      if (nodes[i].id === nid) { return nodes[i].name || nid; }
    }
    return nid;
  }

  /** 2 跳內最強感知敵軍。兵力只讀 nodeIntel.gEst。 */
  function strongestThreat(world, state, playerCid, cityId) {
    var c = C();
    var owners = (state.perception && state.perception.perceivedNodeOwners) || {};
    var intelMap = (state.perception && state.perception.nodeIntel) || {};
    var dist = hopsFrom(buildAdj(world), cityId, c.GARRISON_THREAT_HOPS);
    var best = null;
    var ids = Object.keys(dist).sort(cmpId);
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var nid = ids[i];
      if (nid === cityId || dist[nid] === 0) { continue; }
      var owner = owners[nid];
      if (!isThreatOwner(world, state, playerCid, owner)) { continue; }
      var intel = intelMap[nid];
      if (!intel || typeof intel.gEst !== 'number') { continue; }
      var row = {
        nodeId: nid,
        nodeName: nodeName(world, nid),
        ownerId: owner,
        perceivedCount: intel.gEst,
        intelYear: intel.year,
        intelMonth: intel.month,
        intelAbs: intel.absMonth || 0
      };
      if (!best || row.perceivedCount > best.perceivedCount ||
          (row.perceivedCount === best.perceivedCount && cmpId(row.nodeId, best.nodeId) < 0)) {
        best = row;
      }
    }
    return best;
  }

  function unknownAdvice() {
    return {
      hasThreatIntel: false,
      deferred: false,
      recommendedCount: null,
      holdRate: null,
      shortfall: false,
      recommendText: C().GARRISON_UNKNOWN_TEXT,
      basisText: '',
      threatNodeId: null,
      threatNodeName: '',
      perceivedThreatCount: null
    };
  }

  function holdRate(world, state, cityId, threat, garrison, fortShown, seedTag) {
    var Routes = Game.War._routes;
    var Sim = Game.Exp4app._assaultSim;
    var B = Game.Balance.DEFAULT_CONST;
    var TT = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var c2 = Game.Exp4app.DEFAULT_CONST;
    var c = C();
    var routes = Routes.routeOptions(world, threat.nodeId, cityId, state.month, B, TT, W);
    var route = routes && routes[0];
    if (!route || !route.path || route.path.length < 2) { return null; }
    var range = c2.ESTIMATE_GEN_DEFAULT_ABILITY_RANGE || [30, 75];
    var simInput = {
      world: world,
      originNodeId: threat.nodeId,
      targetNodeId: cityId,
      routePath: route.path,
      ownNodeIds: [threat.nodeId],
      dispatchCount: threat.perceivedCount,
      attackerMorale: W.INIT_MORALE,
      playerFoodBook: c.GARRISON_ASSUMED_THREAT_FOOD,
      abilityRange: { lo: range[0], hi: range[1], mean: Math.round((range[0] + range[1]) * 0.5) },
      estAbility: Math.round((range[0] + range[1]) * 0.5),
      garrisonEst: garrison,
      fortEst: fortShown,
      weightShare: 1,
      ageMonths: 0,
      startYear: state.year,
      startMonth: state.month,
      knownEnemyArmyEst: 0,
      hasIntermediateHostile: false
    };
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork(seedTag + ':' + garrison);
    var runs = c.GARRISON_ADVICE_RUNS;
    var holds = 0;
    var i;
    for (i = 0; i < runs; i += 1) {
      if (!Sim.simulateOneRun(simInput, rng.fork('h:' + i), B, TT, W, c2)) { holds += 1; }
    }
    return holds / runs;
  }

  function searchMinGarrison(world, state, cityId, threat, fortShown) {
    var c = C();
    var step = c.GARRISON_TROOP_STEP;
    var target = c.GARRISON_HOLD_TARGET;
    var seed = 'garrisonAdvice:' + state.absMonth + ':' + cityId + ':' + threat.nodeId + ':' + threat.perceivedCount;
    var lo = 1;
    var hi = c.GARRISON_MAX_TIERS;
    var best = null;
    while (lo <= hi) {
      var mid = Math.floor((lo + hi) / 2);
      var rate = holdRate(world, state, cityId, threat, mid * step, fortShown, seed);
      if (rate === null) { return null; }
      if (rate + 1e-9 >= target) { best = mid; hi = mid - 1; }
      else { lo = mid + 1; }
    }
    if (best === null) {
      return { count: c.GARRISON_MAX_TIERS * step, shortfall: true, hold: holdRate(world, state, cityId, threat, c.GARRISON_MAX_TIERS * step, fortShown, seed) };
    }
    while (best > 1) {
      var lower = holdRate(world, state, cityId, threat, (best - 1) * step, fortShown, seed);
      if (lower !== null && lower + 1e-9 >= target) { best -= 1; }
      else { break; }
    }
    return { count: best * step, shortfall: false, hold: holdRate(world, state, cityId, threat, best * step, fortShown, seed) };
  }

  function ownFort(state, playerCid, cityId) {
    var owners = (state.perception && state.perception.perceivedNodeOwners) || {};
    if (owners[cityId] && owners[cityId] !== playerCid) { return 1; }
    var map = state.war && state.war.nodeDefenses;
    if (map && typeof map[cityId] === 'number') { return map[cityId]; }
    return 1;
  }

  function adviseOne(world, state, playerCid, cityId, opts) {
    if (!world || !state || !playerCid || !cityId || !state.perception) { return unknownAdvice(); }
    var threat = strongestThreat(world, state, playerCid, cityId);
    if (!threat) { return unknownAdvice(); }
    var fortShown = ownFort(state, playerCid, cityId);
    var key = (world.meta && world.meta.actualSeed ? world.meta.actualSeed : '') + '|' +
      state.absMonth + '|' + cityId + '|' + fortShown + '|' +
      threat.nodeId + '/' + threat.perceivedCount + '/' + threat.intelAbs;
    if (cache[key]) { return cache[key]; }
    var budget = opts && opts.budget;
    var c = C();
    if (budget && budget.used >= (budget.max || c.GARRISON_MAX_CALCS_PER_VIEW)) {
      return {
        hasThreatIntel: true, deferred: true, recommendedCount: null, holdRate: null, shortfall: false,
        recommendText: '建議兵力：本月試算額度已滿', basisText: '',
        threatNodeId: threat.nodeId, threatNodeName: threat.nodeName, perceivedThreatCount: threat.perceivedCount
      };
    }
    if (budget) { budget.used += 1; }
    var found = searchMinGarrison(world, state, cityId, threat, fortShown);
    if (!found) { return unknownAdvice(); }
    var basis = '依第 ' + threat.intelYear + ' 年 ' + threat.intelMonth + ' 月感知，兩跳內最強來犯約 ' +
      formatComma(threat.perceivedCount) + '（' + threat.nodeName + '）';
    var text = found.shortfall
      ? ('建議至少 ' + formatComma(found.count) + '（仍難有七成把握）')
      : ('建議至少 ' + formatComma(found.count));
    var out = {
      hasThreatIntel: true,
      deferred: false,
      recommendedCount: found.count,
      holdRate: found.hold,
      shortfall: found.shortfall,
      recommendText: text,
      basisText: basis,
      threatNodeId: threat.nodeId,
      threatNodeName: threat.nodeName,
      perceivedThreatCount: threat.perceivedCount
    };
    cache[key] = out;
    return out;
  }

  function adviseCities(world, state, playerCid, cities) {
    var budget = { used: 0, max: C().GARRISON_MAX_CALCS_PER_VIEW };
    var i;
    for (i = 0; i < cities.length; i += 1) {
      cities[i].garrisonAdvice = adviseOne(world, state, playerCid, cities[i].nodeId, { budget: budget });
    }
    return cities;
  }

  Game.Clarity.adviseOne = adviseOne;
  Game.Clarity.adviseCities = adviseCities;
  Game.Clarity.resetGarrisonAdviceCache = resetGarrisonAdviceCache;
  Game.Clarity.strongestThreat = strongestThreat;
})(window.Game);
