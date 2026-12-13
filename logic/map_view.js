/**
 * logic/map_view.js
 * 從 court_view.js 拆出：疊加動態歸屬之地圖視圖（真相版供內部、認知版供遊戲畫面）。
 * 認知版（buildPerceivedMapView）僅依已抵達之傳報更新他國城邑歸屬（D-029、4A 城陷傳報）。
 * 嚴禁使用系統內建非決定性亂數或時間來源；不接觸 DOM。
 */
(function (Game) {
  'use strict';

  function buildDynamicMapView(world, state) {
    var base = Game.Serialize.deepClone(world.public.mapView);
    if (!state || !state.nodeOwners) { return base; }
    var i;
    for (i = 0; i < base.nodes.length; i += 1) {
      var n = base.nodes[i];
      var curOwner = state.nodeOwners[n.id];
      if (curOwner && curOwner !== n.owner) {
        n.owner = curOwner;
        var dynC = state.dynamicCountries && state.dynamicCountries[curOwner];
        var pubC = world.public.countries[curOwner] || dynC;
        if (pubC) {
          n.ownerName = pubC.name;
          n.color = pubC.color;
          n.isMajor = true;
        }
      }
      if (state.nodeTypes && state.nodeTypes[n.id]) {
        n.type = state.nodeTypes[n.id];
      }
    }
    return base;
  }

  function buildPerceivedMapView(world, state, playerCountryId) {
    var base = Game.Serialize.deepClone(world.public.mapView);
    if (!state || !state.nodeOwners) { return base; }
    var knownNew = {};
    var intel = (state.perception && Array.isArray(state.perception.intel)) ? state.perception.intel : [];
    var i;
    for (i = 0; i < intel.length; i += 1) {
      if (intel[i].eventType === 'REBELLION' && intel[i].secondaryCountryId) {
        knownNew[intel[i].secondaryCountryId] = true;
      }
    }
    var dynMap = state.dynamicCountries || {};
    var dynKeys = Object.keys(dynMap).sort();
    for (i = 0; i < dynKeys.length; i += 1) {
      if (dynMap[dynKeys[i]] && dynMap[dynKeys[i]].parentCountryId === playerCountryId) {
        knownNew[dynKeys[i]] = true;
      }
    }
    var nodeById = {};
    for (i = 0; i < base.nodes.length; i += 1) { nodeById[base.nodes[i].id] = base.nodes[i]; }
    // 4A：先套用玩家認知版城邑易手（他國城陷僅於傳報抵達後才更新於 perceivedNodeOwners），再疊加已抵達之叛變新國
    var pOwners = state.perception && state.perception.perceivedNodeOwners ? state.perception.perceivedNodeOwners : null;
    var pTypes = state.perception && state.perception.perceivedNodeTypes ? state.perception.perceivedNodeTypes : null;
    for (i = 0; i < base.nodes.length; i += 1) {
      var bn = base.nodes[i];
      var ownId = (state.nodeOwners[bn.id] === playerCountryId) ? playerCountryId : (pOwners && pOwners[bn.id] ? pOwners[bn.id] : bn.owner);
      if (ownId && ownId !== bn.owner) {
        var pubC = world.public.countries[ownId] || dynMap[ownId];
        if (pubC) {
          bn.owner = ownId;
          bn.ownerName = pubC.name;
          bn.color = pubC.color;
          bn.isMajor = true;
        }
      }
      if (state.nodeOwners[bn.id] === playerCountryId && state.nodeTypes && state.nodeTypes[bn.id]) {
        bn.type = state.nodeTypes[bn.id];
      } else if (pTypes && pTypes[bn.id]) {
        bn.type = pTypes[bn.id];
      }
    }
    var knownIds = Object.keys(knownNew).sort();
    var j;
    for (i = 0; i < knownIds.length; i += 1) {
      var dc = dynMap[knownIds[i]];
      if (!dc || !Array.isArray(dc.nodeIds)) { continue; }
      for (j = 0; j < dc.nodeIds.length; j += 1) {
        var nd = nodeById[dc.nodeIds[j]];
        if (!nd) { continue; }
        // 若該節點於認知中已被攻克轉手他國，則保留最新攻克者，否則顯示叛變新國
        if (!pOwners || pOwners[nd.id] === dc.parentCountryId || pOwners[nd.id] === dc.id) {
          nd.owner = dc.id;
          nd.ownerName = dc.name;
          nd.color = dc.color;
          nd.isMajor = true;
        }
      }
      if (dc.capitalNodeId && nodeById[dc.capitalNodeId] && nodeById[dc.capitalNodeId].owner === dc.id) {
        nodeById[dc.capitalNodeId].type = '都';
      }
    }
    // 4A：玩家已知軍隊行軍標示（僅本國軍隊與進入／緊鄰本國之敵軍，零真相鍵）
    var knownArmies = [];
    if (state.war && Array.isArray(state.war.armies)) {
      var adjPlayer = {};
      for (i = 0; i < base.nodes.length; i += 1) {
        if (state.nodeOwners[base.nodes[i].id] === playerCountryId) { adjPlayer[base.nodes[i].id] = true; }
      }
      for (i = 0; i < base.edges.length; i += 1) {
        var ed = base.edges[i];
        if (adjPlayer[ed.from]) { adjPlayer[ed.to] = true; }
        if (adjPlayer[ed.to]) { adjPlayer[ed.from] = true; }
      }
      for (i = 0; i < state.war.armies.length; i += 1) {
        var ar = state.war.armies[i];
        var isMine = ar.ownerCountryId === playerCountryId;
        if (!isMine && !adjPlayer[ar.nodeId]) { continue; }
        var curN = nodeById[ar.nodeId];
        var nextN = (ar.edgePos && nodeById[ar.edgePos.toNodeId]) || (ar.route && ar.route.length > 0 && nodeById[ar.route[0]]) || null;
        if (!curN) { continue; }
        var ownPub = world.public.countries[ar.ownerCountryId] || dynMap[ar.ownerCountryId];
        var badgeText = '';
        if (isMine && Game.War && Game.War._armyRecall && Game.War.DEFAULT_CONST) {
          var W = Game.War.DEFAULT_CONST;
          var B = Game.Balance.DEFAULT_CONST;
          var T = Game.Turn.DEFAULT_CONST;
          var cntStr = String(Math.round(ar.troops || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
          var routeLost = ar.status === 'returning' && !ar.edgePos &&
            (!ar.route || ar.route.length === 0) && state.nodeOwners[ar.nodeId] !== ar.ownerCountryId;
          if (routeLost || Game.War._armyRecall.isArmyReturnBlocked(world, state, ar, B, T, W)) {
            badgeText = cntStr + '・歸途受阻';
          } else if (ar.status === 'marching' || ar.status === 'returning') {
            var rem = Game.War._armyRecall.estimateArmyRemainingMonths(world, state, ar, B, T, W);
            badgeText = rem.months > 0
              ? (cntStr + '・餘' + (rem.capped ? (rem.months + '月以上') : (rem.months + '月')))
              : cntStr;
          } else {
            badgeText = cntStr;
          }
        }
        knownArmies.push({
          armyId: ar.id,
          ownerId: ar.ownerCountryId,
          ownerName: ownPub ? ownPub.name : ar.ownerCountryId,
          color: ownPub ? ownPub.color : '#8b2500',
          isMine: isMine,
          generalName: ar.generalName,
          status: ar.status,
          mapBadgeText: badgeText,
          x: curN.x, y: curN.y,
          toX: nextN ? nextN.x : null, toY: nextN ? nextN.y : null
        });
      }
    }
    base.knownArmies = knownArmies;
    base.scoutedEnemyArmies = (Game.War && Game.War._scoutWarning)
      ? Game.War._scoutWarning.projectScoutedEnemyArmiesForMap(state, nodeById)
      : [];
    base.coalitionArmies = (Game.Coalition && Game.Coalition._view)
      ? Game.Coalition._view.projectCoalitionArmiesForMap(world, state, playerCountryId, nodeById)
      : [];
    base.massingWarnings = (Game.Pressure && Game.Pressure._view)
      ? Game.Pressure._view.projectMassingWarningsForMap(state, nodeById)
      : [];

    // D-041：純由 perception 推導各節點情報可見度（本國＋MAP_VISIBLE_HOPS 跳內＋已知外交／傳報國），零真相讀取
    var maxHops = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST) ? Game.Exp4app.DEFAULT_CONST.MAP_VISIBLE_HOPS : 2;
    var adjMap = {};
    for (i = 0; i < base.nodes.length; i += 1) { adjMap[base.nodes[i].id] = []; }
    for (i = 0; i < base.edges.length; i += 1) {
      var e2 = base.edges[i];
      if (adjMap[e2.from]) { adjMap[e2.from].push(e2.to); }
      if (adjMap[e2.to]) { adjMap[e2.to].push(e2.from); }
    }
    var hopDist = {};
    var queue = [];
    for (i = 0; i < base.nodes.length; i += 1) {
      if (base.nodes[i].owner === playerCountryId) {
        hopDist[base.nodes[i].id] = 0;
        queue.push(base.nodes[i].id);
      }
    }
    while (queue.length > 0) {
      var curId = queue.shift();
      var cdHop = hopDist[curId];
      if (cdHop >= maxHops) { continue; }
      var nbs = adjMap[curId] || [];
      for (j = 0; j < nbs.length; j += 1) {
        if (hopDist[nbs[j]] === undefined) {
          hopDist[nbs[j]] = cdHop + 1;
          queue.push(nbs[j]);
        }
      }
    }
    var knownCountries = {};
    knownCountries[playerCountryId] = true;
    var kr = state.perception && state.perception.knownRelations ? state.perception.knownRelations : null;
    if (kr) {
      (kr.allyIds || []).forEach(function (id) { knownCountries[id] = true; });
      (kr.enemyIds || []).forEach(function (id) { knownCountries[id] = true; });
    }
    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    Object.keys(dEdges).forEach(function (k) {
      var de = dEdges[k];
      if (de.a === playerCountryId) { knownCountries[de.b] = true; }
      else if (de.b === playerCountryId) { knownCountries[de.a] = true; }
    });
    var snaps = (state.perception && state.perception.countrySnapshots) ? state.perception.countrySnapshots : {};
    Object.keys(snaps).forEach(function (cidS) {
      if (snaps[cidS] && snaps[cidS].foodStatusCode && snaps[cidS].foodStatusCode !== 'UNKNOWN') {
        knownCountries[cidS] = true;
      }
    });
    for (i = 0; i < intel.length; i += 1) {
      if (intel[i].countryId) { knownCountries[intel[i].countryId] = true; }
      if (intel[i].secondaryCountryId) { knownCountries[intel[i].secondaryCountryId] = true; }
    }
    for (i = 0; i < base.nodes.length; i += 1) {
      if (hopDist[base.nodes[i].id] !== undefined && base.nodes[i].isMajor) {
        knownCountries[base.nodes[i].owner] = true;
      }
    }
    var knownMajorNodeSet = {};
    for (i = 0; i < base.nodes.length; i += 1) {
      var ndK = base.nodes[i];
      if (ndK.isMajor && knownCountries[ndK.owner]) {
        ndK.intelKnown = true;
        knownMajorNodeSet[ndK.id] = true;
      } else if (!ndK.isMajor && hopDist[ndK.id] !== undefined) {
        ndK.intelKnown = true;
      } else {
        ndK.intelKnown = false;
      }
    }
    for (i = 0; i < base.nodes.length; i += 1) {
      var ndM = base.nodes[i];
      if (!ndM.isMajor && !ndM.intelKnown) {
        var mNbs = adjMap[ndM.id] || [];
        for (j = 0; j < mNbs.length; j += 1) {
          if (knownMajorNodeSet[mNbs[j]]) { ndM.intelKnown = true; break; }
        }
      }
    }
    return base;
  }

  Game.Court._mapView = {
    buildDynamicMapView: buildDynamicMapView,
    buildPerceivedMapView: buildPerceivedMapView
  };
})(window.Game);
