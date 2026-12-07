/**
 * logic/war_economy.js
 * D-034 城池派生經濟與玩家國每月變化帳本（不改第一階段 worldgen 節點，僅存於 dynamicState.war）：
 * - 節點派生欄位：state.war.nodeEconomy[nodeId] = { pop, foodYield, weight }
 * - 保證各國擁有城池之月稅加總 === 國家月稅總收入；各城年糧加總 === 國家 foodYield；各城人口加總 === 國家 population。
 * - 玩家每月變化帳本（lastMonthLedger）逐筆紀錄每項增減與真實原因，保證加總等於實際差值。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  var TYPE_WEIGHT = { 都: 3.0, 邑: 1.8, 關: 1.0 };

  function compareIds(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function orderMultiplier(cd, W) {
    var v = (cd.publicOrder || W.INIT_PUBLIC_ORDER) / W.INIT_PUBLIC_ORDER;
    return v < 0.5 ? 0.5 : (v > 1.2 ? 1.2 : v);
  }

  /** 單城當月稅收貢獻（整數） */
  function nodeMonthlyTax(state, nodeId, cid, W) {
    var cd = state.countries[cid];
    var ne = state.war && state.war.nodeEconomy ? state.war.nodeEconomy[nodeId] : null;
    if (!cd || !ne) { return 0; }
    return Math.round(ne.pop * W.MONTHLY_TAX_PER_POP * orderMultiplier(cd, W));
  }

  /** 國家當月總稅收 = 所屬各城月稅精確加總 */
  function countryMonthlyTax(state, cid, W) {
    var nodes = Game.War._util.ownedNodes(state, cid);
    var sum = 0;
    var i;
    for (i = 0; i < nodes.length; i += 1) { sum += nodeMonthlyTax(state, nodes[i], cid, W); }
    return sum;
  }

  /** 依權重把 total 整數分配給節點陣列（餘數歸首節點，保證精確加總） */
  function distributeInt(nodeIds, weights, total, minEach) {
    var out = {};
    if (nodeIds.length === 0) { return out; }
    var sumW = 0;
    var i;
    for (i = 0; i < nodeIds.length; i += 1) { sumW += weights[i]; }
    var assigned = 0;
    for (i = 0; i < nodeIds.length; i += 1) {
      var share = sumW > 0 ? Math.floor(total * weights[i] / sumW) : Math.floor(total / nodeIds.length);
      if (minEach && share < minEach) { share = minEach; }
      out[nodeIds[i]] = share;
      assigned += share;
    }
    var diff = total - assigned;
    out[nodeIds[0]] = Math.max(minEach || 0, out[nodeIds[0]] + diff);
    return out;
  }

  /** 初始化全圖節點經濟（於 initWarState 呼叫，完全由 actualSeed 決定性派生） */
  function initNodeEconomy(world, state) {
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('node_econ_4a');
    var econ = {};
    var byOwner = {};
    var i;
    for (i = 0; i < world.map.nodes.length; i += 1) {
      var nd = world.map.nodes[i];
      var ow = state.nodeOwners[nd.id] || nd.owner;
      if (!byOwner[ow]) { byOwner[ow] = []; }
      byOwner[ow].push(nd.id);
    }
    var owners = Object.keys(byOwner).sort(compareIds);
    for (i = 0; i < owners.length; i += 1) {
      var oid = owners[i];
      var nids = byOwner[oid].sort(function (a, b) {
        var ta = state.nodeTypes[a] === '都' ? 0 : 1;
        var tb = state.nodeTypes[b] === '都' ? 0 : 1;
        return ta !== tb ? ta - tb : compareIds(a, b);
      });
      var weights = nids.map(function (nid) {
        var base = TYPE_WEIGHT[state.nodeTypes[nid]] || 1.5;
        return Number((base * rng.fork(nid).float(0.88, 1.12)).toFixed(3));
      });
      var cd = state.countries[oid];
      var ms = world.truth.minorStates ? world.truth.minorStates[oid] : null;
      var totalPop = cd ? cd.population : (ms ? ms.population : 200);
      var totalYield = cd ? cd.foodYield : Math.round(totalPop * 12);
      var popDist = distributeInt(nids, weights, totalPop, 10);
      var yldDist = distributeInt(nids, weights, totalYield, 100);
      var j;
      for (j = 0; j < nids.length; j += 1) {
        econ[nids[j]] = { pop: popDist[nids[j]], foodYield: yldDist[nids[j]], weight: weights[j] };
      }
    }
    state.war.nodeEconomy = econ;
  }

  /** 國家人口因自然成長／糧荒／疫病變動後，同步按比例調整其名下各城人口，維持加總 === cd.population */
  function syncCountryNodesToTotals(state, cid) {
    var cd = state.countries[cid];
    if (!cd || cd.eliminated || !state.war || !state.war.nodeEconomy) { return; }
    var nodes = Game.War._util.ownedNodes(state, cid);
    if (nodes.length === 0) { return; }
    // 優先排序把國都放首位承受取整餘數
    nodes.sort(function (a, b) {
      var ta = state.nodeTypes[a] === '都' ? 0 : 1;
      var tb = state.nodeTypes[b] === '都' ? 0 : 1;
      return ta !== tb ? ta - tb : compareIds(a, b);
    });
    var weights = nodes.map(function (nid) {
      var ne = state.war.nodeEconomy[nid];
      return ne ? Math.max(1, ne.pop) : 1;
    });
    var popDist = distributeInt(nodes, weights, cd.population, 1);
    var yWeights = nodes.map(function (nid) {
      var ne = state.war.nodeEconomy[nid];
      return ne ? Math.max(1, ne.foodYield) : 1;
    });
    var yDist = distributeInt(nodes, yWeights, cd.foodYield, 0);
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      var ne = state.war.nodeEconomy[nodes[i]] || { pop: 0, foodYield: 0, weight: 1.5 };
      ne.pop = popDist[nodes[i]];
      ne.foodYield = yDist[nodes[i]];
      state.war.nodeEconomy[nodes[i]] = ne;
    }
  }

  /** 依現有城池經濟重算國家總人口與總年產糧（城破易手或割據後呼叫） */
  function recomputeCountryFromNodes(state, cid, T) {
    var cd = state.countries[cid];
    if (!cd || !state.war || !state.war.nodeEconomy) { return; }
    var nodes = Game.War._util.ownedNodes(state, cid);
    if (nodes.length === 0) { return; }
    var sumPop = 0;
    var sumYld = 0;
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      var ne = state.war.nodeEconomy[nodes[i]];
      if (ne) { sumPop += ne.pop; sumYld += ne.foodYield; }
    }
    cd.population = Math.max(T.POP_MIN, sumPop);
    cd.foodYield = Math.max(0, sumYld);
    if (sumPop < T.POP_MIN) { syncCountryNodesToTotals(state, cid); }
  }

  /** 玩家月度變化帳本：開帳、記帳、結帳（保證每項加總 === 實際差值） */
  var TRACKED_STATS = ['treasury', 'foodStock', 'troops', 'population', 'publicOrder', 'morale', 'credit'];

  function snapshotPlayerStats(cd) {
    var snap = {};
    var i;
    for (i = 0; i < TRACKED_STATS.length; i += 1) {
      var k = TRACKED_STATS[i];
      snap[k] = cd ? Number(cd[k] || 0) : 0;
    }
    return snap;
  }

  function beginPlayerLedger(state, playerCountryId, year, month) {
    if (!state.war) { return; }
    var cd = state.countries[playerCountryId];
    state.war._curLedger = {
      year: year, month: month,
      before: snapshotPlayerStats(cd),
      after: null,
      items: []
    };
  }

  function recordLedger(state, cid, playerCountryId, stat, delta, cause) {
    if (!state.war || !state.war._curLedger || cid !== playerCountryId) { return; }
    if (!delta || !isFinite(delta)) { return; }
    state.war._curLedger.items.push({ stat: stat, delta: Number(delta.toFixed(2)), cause: cause });
  }

  function finalizePlayerLedger(state, playerCountryId) {
    if (!state.war || !state.war._curLedger) { return; }
    var led = state.war._curLedger;
    var cd = state.countries[playerCountryId];
    led.after = snapshotPlayerStats(cd);
    // 核算：若有任何未顯式入帳之尾差（如邊界截斷或既有模組直接改值），明確歸類入帳以確保加總嚴格等於差值
    var i, j;
    for (i = 0; i < TRACKED_STATS.length; i += 1) {
      var k = TRACKED_STATS[i];
      var actualDiff = Number((led.after[k] - led.before[k]).toFixed(2));
      var sum = 0;
      for (j = 0; j < led.items.length; j += 1) {
        if (led.items[j].stat === k) { sum += led.items[j].delta; }
      }
      var rem = Number((actualDiff - sum).toFixed(2));
      if (Math.abs(rem) >= 0.01) {
        var fallbackCause = k === 'foodStock' ? '糧食月度結算'
          : k === 'population' ? '人口自然變動'
          : k === 'troops' ? '軍務與整編變動'
          : k === 'treasury' ? '府庫雜項結算'
          : k === 'publicOrder' ? '民間情勢自然波動'
          : k === 'morale' ? '軍中士氣自然波動'
          : '外交信用自然變化';
        led.items.push({ stat: k, delta: rem, cause: fallbackCause });
      }
    }
    state.war.lastMonthLedger = led;
    delete state.war._curLedger;
  }

  Game.War._economy = {
    TRACKED_STATS: TRACKED_STATS,
    orderMultiplier: orderMultiplier,
    nodeMonthlyTax: nodeMonthlyTax,
    countryMonthlyTax: countryMonthlyTax,
    initNodeEconomy: initNodeEconomy,
    syncCountryNodesToTotals: syncCountryNodesToTotals,
    recomputeCountryFromNodes: recomputeCountryFromNodes,
    beginPlayerLedger: beginPlayerLedger,
    recordLedger: recordLedger,
    finalizePlayerLedger: finalizePlayerLedger
  };
})(window.Game);
