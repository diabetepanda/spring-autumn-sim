/**
 * logic/turn_events_helpers.js
 * 回合事件共用輔助函式（從 turn_events.js 拆出以維持單檔精簡 <= 400 行）：
 * - 支援合併查詢原主要國與第三階段動態叛變新國之 ID 與名稱。
 * - 建立統一格式之真相事件（含 publicSummaryData 與情報延遲月數）。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function formatEventId(seq) {
    var s = String(seq);
    while (s.length < 4) {
      s = '0' + s;
    }
    return 'E_' + s;
  }

  function pickSeverity(rng, T) {
    var w = T.EVENT_SEVERITY_WEIGHTS;
    var w1 = w[1] || 0;
    var w2 = w[2] || 0;
    var w3 = w[3] || 0;
    var total = w1 + w2 + w3;
    if (total <= 0) {
      return 1;
    }
    var roll = rng.next() * total;
    if (roll < w1) { return 1; }
    if (roll < w1 + w2) { return 2; }
    return 3;
  }

  function getAllMajorCountryIds(world, state) {
    var ids = Object.keys(world.truth.countries);
    if (state && state.dynamicCountries) {
      var dynIds = Object.keys(state.dynamicCountries);
      var i;
      for (i = 0; i < dynIds.length; i += 1) {
        if (ids.indexOf(dynIds[i]) === -1) {
          ids.push(dynIds[i]);
        }
      }
    }
    if (state && state.countries) {
      ids = ids.filter(function (id) { return !(state.countries[id] && state.countries[id].eliminated); });
    }
    return ids.sort(compareIds);
  }

  function getCountryPublicName(world, state, cid) {
    if (!cid) { return null; }
    if (world && world.public && world.public.countries && world.public.countries[cid]) {
      return world.public.countries[cid].name;
    }
    if (state && state.dynamicCountries && state.dynamicCountries[cid]) {
      return state.dynamicCountries[cid].name;
    }
    return cid;
  }

  function buildRiverFordNodesByCountry(map, state) {
    var nodeById = {};
    var nodes = (map && map.nodes) ? map.nodes : [];
    var edges = (map && map.edges) ? map.edges : [];
    var nodeOwners = (state && state.nodeOwners) ? state.nodeOwners : null;
    var byCountry = {};
    var i;

    for (i = 0; i < nodes.length; i += 1) {
      nodeById[nodes[i].id] = nodes[i];
    }

    function addEntry(node, edge) {
      if (!node) { return; }
      var owner = (nodeOwners && nodeOwners[node.id]) ? nodeOwners[node.id] : node.owner;
      if (!owner) { return; }
      if (!byCountry[owner]) { byCountry[owner] = []; }
      byCountry[owner].push({
        nodeId: node.id,
        nodeName: node.name,
        edgeId: edge.id,
        terrain: edge.terrain,
        ford: Boolean(edge.ford)
      });
    }

    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (e.terrain === '河川' || e.ford === true) {
        addEntry(nodeById[e.from], e);
        addEntry(nodeById[e.to], e);
      }
    }

    var owners = Object.keys(byCountry).sort(compareIds);
    for (i = 0; i < owners.length; i += 1) {
      byCountry[owners[i]].sort(function (a, b) {
        var c = compareIds(a.nodeId, b.nodeId);
        return c !== 0 ? c : compareIds(a.edgeId, b.edgeId);
      });
    }
    return byCountry;
  }

  function createTruthEvent(params, world, state, playerCountryId, travelCache, seqRef, B, T) {
    var Cal = Game.Turn._calendar;
    var resolvedNodeId = params.nodeId || travelCache.capitalNodeByCountry[params.countryId] || null;
    var nodeObj = resolvedNodeId ? travelCache.nodeById[resolvedNodeId] : null;

    var delayMonths = Cal.computeIntelDelayMonths(
      playerCountryId,
      params.countryId,
      params.secondaryCountryId || null,
      resolvedNodeId,
      travelCache,
      T
    );
    var arriveAbsMonth = params.absMonth + delayMonths;
    var arriveYM = Cal.fromAbsMonth(arriveAbsMonth, B);

    var id = formatEventId(seqRef.value);
    seqRef.value += 1;

    var pubSummaryData = {
      eventType: params.type,
      countryId: params.countryId,
      countryName: getCountryPublicName(world, state, params.countryId),
      secondaryCountryId: params.secondaryCountryId || null,
      secondaryCountryName: params.secondaryCountryId ? getCountryPublicName(world, state, params.secondaryCountryId) : null,
      nodeId: resolvedNodeId,
      nodeName: nodeObj ? nodeObj.name : null,
      year: params.year,
      month: params.month,
      levelLabel: T.SEVERITY_LABELS[params.severity] || '輕微',
      foodStatusHint: params.foodStatusHint || null
    };
    if (params.extraPublicData && typeof params.extraPublicData === 'object') {
      var ek = Object.keys(params.extraPublicData);
      var k;
      for (k = 0; k < ek.length; k += 1) {
        pubSummaryData[ek[k]] = params.extraPublicData[ek[k]];
      }
    }

    return {
      id: id,
      type: params.type,
      year: params.year,
      month: params.month,
      absMonth: params.absMonth,
      countryId: params.countryId,
      secondaryCountryId: params.secondaryCountryId || null,
      nodeId: resolvedNodeId,
      severity: params.severity,
      cause: params.cause.slice(),
      truthData: Game.Serialize.deepClone(params.truthData || {}),
      publicSummaryData: pubSummaryData,
      delayMonths: delayMonths,
      arriveYear: arriveYM.year,
      arriveMonth: arriveYM.month,
      arriveAbsMonth: arriveAbsMonth
    };
  }

  Game.Turn._eventsHelpers = {
    compareIds: compareIds,
    pickSeverity: pickSeverity,
    getAllMajorCountryIds: getAllMajorCountryIds,
    getCountryPublicName: getCountryPublicName,
    buildRiverFordNodesByCountry: buildRiverFordNodesByCountry,
    createTruthEvent: createTruthEvent
  };
})(window.Game);
