/**
 * logic/court_rebel_split.js
 * 第三階段叛變割據獨立建國（D-028）：
 * - 檢驗封地非空、不含國都，並以 BFS 取最大連通子圖（保證自身連通）。
 * - 使用既有命名器（Game.Naming）派生不重複國名，避開歷史黑名單與所有現存國名。
 * - 建立結構與第一階段主要國家相容之動態新國，切分兵力、人口、糧食並設雙向敵對。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function buildAdjacency(edges) {
    var adj = {};
    var i;
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (!adj[e.from]) { adj[e.from] = []; }
      if (!adj[e.to]) { adj[e.to] = []; }
      adj[e.from].push(e.to);
      adj[e.to].push(e.from);
    }
    return adj;
  }

  /**
   * 給定節點清單，回傳最大連通子圖（同大小取最小節點 ID 破平）
   */
  function pickLargestConnectedSubset(nodeIds, edges) {
    if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
      return [];
    }
    var allow = {};
    var i;
    for (i = 0; i < nodeIds.length; i += 1) {
      allow[nodeIds[i]] = true;
    }
    var adj = buildAdjacency(edges);
    var visited = {};
    var best = [];
    var sorted = nodeIds.slice().sort(compareIds);

    for (i = 0; i < sorted.length; i += 1) {
      var start = sorted[i];
      if (visited[start]) { continue; }
      var comp = [];
      var queue = [start];
      visited[start] = true;
      while (queue.length > 0) {
        var cur = queue.shift();
        comp.push(cur);
        var nbrs = adj[cur] || [];
        var k;
        for (k = 0; k < nbrs.length; k += 1) {
          var nx = nbrs[k];
          if (allow[nx] && !visited[nx]) {
            visited[nx] = true;
            queue.push(nx);
          }
        }
      }
      comp.sort(compareIds);
      if (comp.length > best.length ||
          (comp.length === best.length && comp.length > 0 && compareIds(comp[0], best[0]) < 0)) {
        best = comp;
      }
    }
    return best;
  }

  function collectAllUsedCountryNames(world, state) {
    var used = {};
    var k;
    var majors = world.truth.countries || {};
    var minors = world.truth.minorStates || {};
    for (k in majors) { if (Object.prototype.hasOwnProperty.call(majors, k)) { used[majors[k].name] = true; } }
    for (k in minors) { if (Object.prototype.hasOwnProperty.call(minors, k)) { used[minors[k].name] = true; } }
    var dyn = state.dynamicCountries || {};
    for (k in dyn) { if (Object.prototype.hasOwnProperty.call(dyn, k)) { used[dyn[k].name] = true; } }
    return used;
  }

  function pickUniqueNewCountryName(world, state, rng) {
    var used = collectAllUsedCountryNames(world, state);
    var naming = Game.Naming.createNamingContext(rng.fork('rebel_name'));
    var attempt = 0;
    while (attempt < 150) {
      attempt += 1;
      var cand = naming.nextMajorCountryName();
      if (!used[cand] && !Game.Naming.HISTORICAL_COUNTRY_BLACKLIST[cand]) {
        return cand;
      }
    }
    while (attempt < 400) {
      attempt += 1;
      var minorCand = naming.nextMinorCountryName();
      if (!used[minorCand] && !Game.Naming.HISTORICAL_COUNTRY_BLACKLIST[minorCand]) {
        return minorCand;
      }
    }
    return '新邑' + String(state.court.nextSeq.country);
  }

  function countTotalMajorCountries(world, state) {
    var baseCount = Object.keys(world.truth.countries).length;
    var dynCount = state.dynamicCountries ? Object.keys(state.dynamicCountries).length : 0;
    return baseCount + dynCount;
  }

  /**
   * 執行割據獨立（D-028），回傳新國家物件；若無法分割則回傳 null
   */
  function executeSecessionSplit(state, world, parentCid, minister, settledYear, settledMonth, settledAbsMonth, travelCache, rng, B, T, CT) {
    if (countTotalMajorCountries(world, state) >= CT.MAX_TOTAL_MAJOR_COUNTRIES) {
      return null;
    }

    // 過濾出目前仍歸屬原宗主且非國都之封地節點
    var validFiefs = (minister.fiefNodeIds || []).filter(function (nid) {
      var owner = state.nodeOwners[nid];
      var nType = state.nodeTypes[nid];
      return owner === parentCid && nType !== '都';
    });
    if (validFiefs.length === 0) {
      return null;
    }

    var connectedNodes = pickLargestConnectedSubset(validFiefs, world.map.edges);
    if (connectedNodes.length === 0) {
      return null;
    }

    var newSeq = state.court.nextSeq.country;
    state.court.nextSeq.country += 1;
    var newCid = 'R' + (newSeq < 10 ? '0' : '') + String(newSeq);
    var newName = pickUniqueNewCountryName(world, state, rng);

    var parentPub = world.public.countries[parentCid] || state.dynamicCountries[parentCid];
    var parentColor = parentPub ? parentPub.color : '#666666';
    var palette = CT.REBEL_NEW_COUNTRY_COLORS;
    var newColor = palette[(newSeq - 1) % palette.length];
    if (newColor === parentColor) {
      newColor = palette[newSeq % palette.length];
    }

    var newCapId = connectedNodes[0];
    var i;
    for (i = 0; i < connectedNodes.length; i += 1) {
      state.nodeOwners[connectedNodes[i]] = newCid;
    }
    state.nodeTypes[newCapId] = '都';

    if (travelCache && travelCache.capitalNodeByCountry) {
      travelCache.capitalNodeByCountry[newCid] = newCapId;
    }

    // 計算原宗主剩餘節點數以決定人口／糧食切分比例
    var parentTotalNodes = 1;
    var allNodeIds = Object.keys(state.nodeOwners);
    for (i = 0; i < allNodeIds.length; i += 1) {
      if (state.nodeOwners[allNodeIds[i]] === parentCid) {
        parentTotalNodes += 1;
      }
    }
    var splitNodeRatio = Math.max(0.15, Math.min(0.45, connectedNodes.length / (parentTotalNodes + connectedNodes.length)));
    var troopRatio = Math.max(0.12, Math.min(0.55, (minister.troopShare || 15) / 100));

    var parentTruthBase = world.truth.countries[parentCid] || state.dynamicCountriesTruth[parentCid];
    var parentDyn = state.countries[parentCid];
    var parentTroops = typeof parentDyn.troops === 'number' ? parentDyn.troops : parentTruthBase.troops;
    var splitTroops = Math.max(200, Math.round(parentTroops * troopRatio));
    parentDyn.troops = Math.max(300, parentTroops - splitTroops);

    var splitPop = Math.max(T.POP_MIN, Math.round(parentDyn.population * splitNodeRatio));
    if (parentDyn.population - splitPop < T.POP_MIN) {
      splitPop = Math.max(T.POP_MIN, Math.floor(parentDyn.population / 2));
    }
    parentDyn.population = Math.max(T.POP_MIN, parentDyn.population - splitPop);

    var splitFoodStock = Math.max(0, Math.round(parentDyn.foodStock * splitNodeRatio));
    parentDyn.foodStock = Math.max(0, parentDyn.foodStock - splitFoodStock);

    var parentYield = typeof parentDyn.foodYield === 'number' ? parentDyn.foodYield : parentTruthBase.foodYield;
    var splitFoodYield = Math.max(T.POP_MIN * B.MONTHS_PER_YEAR, Math.round(parentYield * splitNodeRatio));
    parentDyn.foodYield = Math.max(T.POP_MIN * B.MONTHS_PER_YEAR, parentYield - splitFoodYield);

    var tier = connectedNodes.length >= 2 ? 3 : (splitTroops >= 3000 ? 4 : 5);
    var tierTitles = { 3: '中州諸侯', 4: '偏安小邦', 5: '彈丸微國' };

    var newPub = {
      id: newCid,
      name: newName,
      rulerName: minister.name,
      tier: tier,
      tierTitle: tierTitles[tier] || '偏安小邦',
      color: newColor,
      parentCountryId: parentCid,
      foundedYear: settledYear,
      foundedMonth: settledMonth,
      capitalNodeId: newCapId,
      nodeIds: connectedNodes.slice(),
      oneLiner: newName + '國由' + minister.name + '割據自立，與原宗主反目成仇。',
      basicSummary: '新自立之封國，據有舊邑，軍民尚待整頓。',
      politicalStatus: '自立新邦，與' + (parentPub ? parentPub.name : parentCid) + '國敵對。',
      relations: [{
        targetId: parentCid,
        targetName: parentPub ? parentPub.name : parentCid,
        type: 'hostile',
        label: '與' + (parentPub ? parentPub.name : parentCid) + '國因叛變割據而互為敵對'
      }],
      threats: ['與原宗主' + (parentPub ? parentPub.name : parentCid) + '國勢成水火。'],
      internalConcerns: ['新立之邦，草創未定。'],
      clueTags: []
    };

    state.dynamicCountries[newCid] = newPub;
    state.dynamicCountriesTruth[newCid] = {
      id: newCid,
      name: newName,
      rulerName: minister.name,
      tier: tier,
      troops: splitTroops,
      population: splitPop,
      foodStock: splitFoodStock,
      foodYield: splitFoodYield
    };
    state.countries[newCid] = {
      foodStock: splitFoodStock,
      population: splitPop,
      popFrac: 0,
      troops: splitTroops,
      foodYield: splitFoodYield,
      pendingHarvestPenalty: 0,
      inFamine: false,
      famineSeverity: 0,
      lastFamineEventAbsMonth: null
    };

    // 雙向敵對紀錄
    if (!state.dynamicRelations[newCid]) { state.dynamicRelations[newCid] = {}; }
    if (!state.dynamicRelations[parentCid]) { state.dynamicRelations[parentCid] = {}; }
    state.dynamicRelations[newCid][parentCid] = { hostile: true };
    state.dynamicRelations[parentCid][newCid] = { hostile: true };

    // 叛臣脫離原國並建立新國朝廷
    minister.status = 'rebelled';
    minister.endedAtAbsMonth = settledAbsMonth;
    minister.troopShare = 0;
    minister.fiefNodeIds = [];
    minister.ties = {};
    minister.signLedger = {};

    var usedNames = {};
    usedNames[minister.name] = true;
    var newNonCaps = connectedNodes.filter(function (nid) { return nid !== newCapId; });
    var others = Object.keys(world.truth.countries).concat(Object.keys(state.dynamicCountries))
      .filter(function (x) { return x !== newCid; });
    var W = Game.War && Game.War.DEFAULT_CONST ? Game.War.DEFAULT_CONST : null;
    var rebelPers = (W && W.ARCHETYPE_TO_PERSONALITY[minister.trueArchetype]) || '陰鷙善斷';
    state.court.countries[newCid] = Game.Court._init.initCountryCourt(
      newCid,
      { rulerName: minister.name, personality: rebelPers },
      newNonCaps,
      others,
      [],
      rng.fork('new_court:' + newCid),
      usedNames,
      CT,
      settledYear,
      settledMonth
    );
    if (W && Game.War._util) {
      Game.War._util.initCountry4a(world, state, newCid, W, true);
      if (Game.War._economy) {
        Game.War._economy.syncCountryNodesToTotals(state, parentCid);
        Game.War._economy.syncCountryNodesToTotals(state, newCid);
      }
    }

    // 新增玩家認知快照（新國初始為 UNKNOWN，待叛變傳報抵達更新）
    if (!state.perception.countrySnapshots[newCid]) {
      state.perception.countrySnapshots[newCid] = {
        countryId: newCid,
        source: T.INTEL_SOURCES.DISPATCH,
        asOf: { year: settledYear, month: settledMonth },
        foodStatusCode: 'UNKNOWN',
        foodStatusText: T.FOOD_STATUS_TEXTS.UNKNOWN,
        knownAlliances: []
      };
    }

    return {
      newCountryId: newCid,
      newCountryName: newName,
      capitalNodeId: newCapId,
      splitNodeIds: connectedNodes,
      splitTroops: splitTroops,
      splitPopulation: splitPop,
      splitFoodStock: splitFoodStock,
      splitFoodYield: splitFoodYield
    };
  }

  function grantCoupTroopsBounded(courtC, rebelMin, gain) {
    rebelMin.troopShare = Math.min(100, rebelMin.troopShare + gain);
    var total = 0;
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      if (courtC.ministers[i].status === 'active') { total += courtC.ministers[i].troopShare; }
    }
    var excess = total - 100;
    for (i = 0; i < courtC.ministers.length && excess > 0; i += 1) {
      var om = courtC.ministers[i];
      if (om.status === 'active' && om.id !== rebelMin.id && om.troopShare > 0) {
        var take = Math.min(excess, om.troopShare);
        om.troopShare -= take;
        excess -= take;
      }
    }
    if (excess > 0) { rebelMin.troopShare = Math.max(0, rebelMin.troopShare - excess); }
  }

  Game.Court._rebelSplit = {
    pickLargestConnectedSubset: pickLargestConnectedSubset,
    countTotalMajorCountries: countTotalMajorCountries,
    executeSecessionSplit: executeSecessionSplit,
    grantCoupTroopsBounded: grantCoupTroopsBounded
  };
})(window.Game);
