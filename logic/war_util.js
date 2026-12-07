/**
 * logic/war_util.js
 * 4A 共用輔助：動態狀態初始化（國力、士氣、民心、府庫、信用、小邦、守備）、節點／軍隊／交戰／和約查詢、
 * 守軍分攤（兵力守恆，裁定 3）、君主性格取得（裁定 7）與 4A 事件建立（含玩家領兵事件延遲，裁定 8）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function r2(x) { return Math.round(x * 100) / 100; }

  function hasRiskTag(world, cid, tag) {
    var tc = world.truth.countries[cid];
    var risks = tc && Array.isArray(tc.internalRisks) ? tc.internalRisks : [];
    var i;
    for (i = 0; i < risks.length; i += 1) { if (risks[i].clueTag === tag) { return true; } }
    return false;
  }

  /** 為單一國家補齊 4A 動態欄位（開局國、叛變新國皆適用） */
  function initCountry4a(world, state, cid, W, isRebel) {
    var cd = state.countries[cid];
    if (!cd || typeof cd.treasury === 'number') { return; }
    var order = W.INIT_PUBLIC_ORDER - (!isRebel && hasRiskTag(world, cid, 'risk_unrest') ? W.INIT_ORDER_UNREST_PENALTY : 0);
    cd.morale = isRebel ? W.INIT_MORALE - 10 : W.INIT_MORALE;
    cd.publicOrder = isRebel ? W.INIT_PUBLIC_ORDER - 10 : order;
    cd.treasury = Math.round(cd.population * W.INIT_TREASURY_PER_POP);
    cd.credit = W.INIT_CREDIT;
    cd.pendingHarvestBonus = 0;
    cd.eliminated = false;
    cd.eliminatedAtAbsMonth = null;
    cd.lastDirectiveDecideAbsMonth = null;
    cd.lastTaxAbs = null;
    cd.farmYear = 0;
    cd.farmCount = 0;
    cd.warStats = { battlesWon: 0, battlesLost: 0, capturedMinisters: [] };
  }

  function initWarState(world, state, B, T, W) {
    var nodeDefenses = {};
    var i;
    for (i = 0; i < world.map.nodes.length; i += 1) { nodeDefenses[world.map.nodes[i].id] = world.map.nodes[i].defense; }
    var minors = {};
    var mids = Object.keys(world.truth.minorStates || {}).sort(compareIds);
    for (i = 0; i < mids.length; i += 1) {
      minors[mids[i]] = { troops: world.truth.minorStates[mids[i]].troops, eliminated: false };
    }
    state.war = {
      armies: [], sieges: {}, wars: [], truces: [], proposals: [], recognizedRebels: {},
      directives: {}, directiveHistory: [], deferred: {}, fortify: [], nodeDefenses: nodeDefenses,
      minors: minors, rebelWarsDone: {}, prevEnemyNear: {}, prevTroops: {},
      nextSeq: { war: 1, army: 1, prop: 1, fort: 1 }, triggerCursor: 0,
      stats: { warsDeclared: 0, captures: 0, battles: 0, eliminatedMajor: 0, eliminatedMinor: 0, redecisions: 0, firstYearEliminated: 0 },
      playerFallen: false, playerHistory: []
    };
    Object.keys(state.countries).forEach(function (cid) { initCountry4a(world, state, cid, W, false); });
    state.war.firstYearIds = Object.keys(state.countries).sort(compareIds);
    if (Game.War._economy) { Game.War._economy.initNodeEconomy(world, state); }
  }

  /** 叛變新國等月中誕生之國家補齊欄位 */
  function ensureAll(world, state, W) {
    Object.keys(state.countries).forEach(function (cid) {
      if (typeof state.countries[cid].treasury !== 'number') { initCountry4a(world, state, cid, W, true); }
    });
  }

  function ownedNodes(state, cid) {
    var out = [];
    var owners = state.nodeOwners;
    var ids = Object.keys(owners);
    var i;
    for (i = 0; i < ids.length; i += 1) { if (owners[ids[i]] === cid) { out.push(ids[i]); } }
    return out.sort(compareIds);
  }

  function capitalOf(state, cid) {
    var nodes = ownedNodes(state, cid);
    var i;
    for (i = 0; i < nodes.length; i += 1) { if (state.nodeTypes[nodes[i]] === '都') { return nodes[i]; } }
    return nodes.length ? nodes[0] : null;
  }

  function isMinor(world, id) { return Boolean(world.truth.minorStates && world.truth.minorStates[id]); }

  function activeIds(world, state) {
    return Game.Turn._eventsHelpers.getAllMajorCountryIds(world, state);
  }

  function nameOf(world, state, id) {
    if (world.truth.minorStates && world.truth.minorStates[id]) { return world.truth.minorStates[id].name; }
    return Game.Turn._eventsHelpers.getCountryPublicName(world, state, id);
  }

  function armiesOf(state, cid) {
    return state.war.armies.filter(function (a) { return a.ownerCountryId === cid; });
  }

  function armyTroops(state, cid) {
    var s = 0;
    state.war.armies.forEach(function (a) { if (a.ownerCountryId === cid) { s += a.troops; } });
    return s;
  }

  function homeTroops(state, cid) {
    var cd = state.countries[cid];
    return cd ? Math.max(0, cd.troops - armyTroops(state, cid)) : 0;
  }

  function nodeWeight(state, nodeId, W) {
    return W.GARRISON_WEIGHT_BY_TYPE[state.nodeTypes[nodeId]] || W.GARRISON_WEIGHT_BY_TYPE['邑'];
  }

  /** 節點守軍 = 留守兵力（或小邦兵力）依節點類型權重分攤 */
  function garrisonAt(world, state, nodeId, W) {
    var owner = state.nodeOwners[nodeId];
    var pool;
    if (isMinor(world, owner)) { pool = state.war.minors[owner] ? state.war.minors[owner].troops : 0; }
    else { pool = homeTroops(state, owner); }
    var nodes = ownedNodes(state, owner);
    var total = 0;
    var i;
    for (i = 0; i < nodes.length; i += 1) { total += nodeWeight(state, nodes[i], W); }
    return total > 0 ? pool * nodeWeight(state, nodeId, W) / total : 0;
  }

  /** 守軍戰損實扣 troops（兵力守恆） */
  function loseGarrison(world, state, owner, amount) {
    var n = Math.max(0, Math.round(amount));
    if (isMinor(world, owner)) {
      state.war.minors[owner].troops = Math.max(0, state.war.minors[owner].troops - n);
    } else {
      var cd = state.countries[owner];
      cd.troops = Math.max(1, cd.troops - Math.min(n, homeTroops(state, owner)));
    }
  }

  function activeWar(state, a, b) {
    var i;
    var ws = state.war.wars;
    for (i = 0; i < ws.length; i += 1) {
      if (ws[i].active && ((ws[i].sideA === a && ws[i].sideB === b) || (ws[i].sideA === b && ws[i].sideB === a))) { return ws[i]; }
    }
    return null;
  }

  function warsOf(state, cid) {
    return state.war.wars.filter(function (w) { return w.active && (w.sideA === cid || w.sideB === cid); });
  }

  function activeTruce(state, a, b) {
    var i;
    var ts = state.war.truces;
    for (i = 0; i < ts.length; i += 1) {
      if (ts[i].active && ((ts[i].countryA === a && ts[i].countryB === b) || (ts[i].countryA === b && ts[i].countryB === a))) { return ts[i]; }
    }
    return null;
  }

  function allianceBetween(state, a, b) {
    var i;
    for (i = 0; i < state.alliances.length; i += 1) {
      var al = state.alliances[i];
      if (al.active && ((al.countryA === a && al.countryB === b) || (al.countryA === b && al.countryB === a))) { return al; }
    }
    return null;
  }

  function alliesOf(state, cid) {
    var out = [];
    state.alliances.forEach(function (al) {
      if (!al.active) { return; }
      if (al.countryA === cid) { out.push(al.countryB); } else if (al.countryB === cid) { out.push(al.countryA); }
    });
    return out.sort(compareIds);
  }

  /** 君主性格：幼主／傀儡採攝政大臣模板映射（裁定 7），否則採君主本人 */
  function personalityOf(world, state, cid) {
    var W = Game.War.DEFAULT_CONST;
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc) { return world.truth.countries[cid] ? world.truth.countries[cid].personality : '老成持重'; }
    var ruler = cc.ruler;
    if ((ruler.isPuppet || ruler.isMinor) && ruler.regentMinisterId) {
      var i;
      for (i = 0; i < cc.ministers.length; i += 1) {
        if (cc.ministers[i].id === ruler.regentMinisterId && W.ARCHETYPE_TO_PERSONALITY[cc.ministers[i].trueArchetype]) {
          return W.ARCHETYPE_TO_PERSONALITY[cc.ministers[i].trueArchetype];
        }
      }
    }
    if (!ruler.personality) {
      var truth = world.truth.countries[cid];
      if (truth && ruler.id === 'R_' + cid + '_01') { ruler.personality = truth.personality; }
      else {
        var keys = Object.keys(W.DIRECTIVE_BASE_WEIGHTS).sort(compareIds);
        ruler.personality = Game.RNG.createRng(world.meta.actualSeed).fork('personality:' + cid + ':' + ruler.name).pick(keys);
      }
    }
    return ruler.personality;
  }

  function findMinister(state, cid, mid) {
    var cc = state.court.countries[cid];
    if (!cc) { return null; }
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) { if (cc.ministers[i].id === mid) { return cc.ministers[i]; } }
    return null;
  }

  /** 建立 4A 真相事件；玩家領兵事件可指定延遲（裁定 8：當月先奏報，次月傳報核實） */
  function makeEvent(ctx, params) {
    var ev = Game.Turn._events.createTruthEvent(params, ctx.world, ctx.state, ctx.playerCountryId,
      ctx.travelCache, ctx.seqRef, ctx.B, ctx.T);
    ev.publicSummaryData.countryName = nameOf(ctx.world, ctx.state, params.countryId);
    if (params.secondaryCountryId) { ev.publicSummaryData.secondaryCountryName = nameOf(ctx.world, ctx.state, params.secondaryCountryId); }
    if (params.nodeId) {
      var nd = ctx.travelCache.nodeById[params.nodeId];
      ev.publicSummaryData.nodeName = nd ? nd.name : null;
    }
    if (typeof params.forceDelay === 'number') {
      var d = Math.min(params.forceDelay, ctx.T.INTEL_MAX_DELAY);
      var ym = Game.Turn._calendar.fromAbsMonth(ev.absMonth + d, ctx.B);
      ev.delayMonths = d;
      ev.arriveAbsMonth = ev.absMonth + d;
      ev.arriveYear = ym.year;
      ev.arriveMonth = ym.month;
    }
    ctx.events.push(ev);
    return ev;
  }

  /** 重決觸發登記（直接寫入 pendingTriggers，供下月方針引擎消化；沿用既有結構） */
  function pushTrigger(state, cid, type, eventId, year, month, priority) {
    state.pendingTriggers.push({ countryId: cid, triggerType: type, eventId: eventId, year: year, month: month, priority: priority });
  }

  Game.War._util = {
    compareIds: compareIds, clamp: clamp, r2: r2,
    initCountry4a: initCountry4a, initWarState: initWarState, ensureAll: ensureAll,
    ownedNodes: ownedNodes, capitalOf: capitalOf, isMinor: isMinor, activeIds: activeIds, nameOf: nameOf,
    armiesOf: armiesOf, armyTroops: armyTroops, homeTroops: homeTroops, garrisonAt: garrisonAt,
    loseGarrison: loseGarrison, activeWar: activeWar, warsOf: warsOf, activeTruce: activeTruce,
    allianceBetween: allianceBetween, alliesOf: alliesOf, personalityOf: personalityOf,
    findMinister: findMinister, makeEvent: makeEvent, pushTrigger: pushTrigger, nodeWeight: nodeWeight
  };
})(window.Game);
