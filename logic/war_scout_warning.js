/**
 * logic/war_scout_warning.js
 * 4B-1.5 B-5(b)（D-055）敵軍來犯斥候預警（零 DOM、零主亂數消耗、零真相鍵外洩）：
 * - 月結算時偵測朝玩家城邑行軍中且尚未接觸之敵對軍隊，依跳數施加 0～1 月延遲：
 *   未抵達急報放 state.war.pendingScoutReports（引擎內部佇列），抵達時始寫入 state.perception.enemyScoutReports。
 * - 兵力（±20%、500 一檔）與抵達月數（±1 月）皆採獨立 rng.fork 模糊化，絕不輸出精確數字。
 * - 地圖繪製（projectScoutedEnemyArmiesForMap）與事件列只讀 state.perception.enemyScoutReports，絕不讀 state.war.armies。
 */
(function (Game) {
  'use strict';

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function formatComma(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function ensureScoutState(state) {
    if (!state) { return; }
    if (state.perception && !Array.isArray(state.perception.enemyScoutReports)) {
      state.perception.enemyScoutReports = [];
    }
    if (state.war) {
      if (!Array.isArray(state.war.pendingScoutReports)) { state.war.pendingScoutReports = []; }
      if (!state.war.scoutAlertedArmyIds || typeof state.war.scoutAlertedArmyIds !== 'object') {
        state.war.scoutAlertedArmyIds = {};
      }
      if (!state.war.playerAllyCallCooldowns || typeof state.war.playerAllyCallCooldowns !== 'object') {
        state.war.playerAllyCallCooldowns = {};
      }
    }
  }

  function computeHopsFromPlayer(world, state, playerCid, maxHops) {
    var adj = {};
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var edges = (world && world.map && world.map.edges) ? world.map.edges : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) { adj[nodes[i].id] = []; }
    for (i = 0; i < edges.length; i += 1) {
      if (adj[edges[i].from]) { adj[edges[i].from].push(edges[i].to); }
      if (adj[edges[i].to]) { adj[edges[i].to].push(edges[i].from); }
    }
    Object.keys(adj).forEach(function (k) { adj[k].sort(cmpId); });
    var dist = {};
    var queue = [];
    Object.keys(state.nodeOwners || {}).sort(cmpId).forEach(function (nid) {
      if (state.nodeOwners[nid] === playerCid) {
        dist[nid] = 0;
        queue.push(nid);
      }
    });
    while (queue.length > 0) {
      var cur = queue.shift();
      var d = dist[cur];
      if (d >= maxHops) { continue; }
      var nbs = adj[cur] || [];
      for (i = 0; i < nbs.length; i += 1) {
        if (dist[nbs[i]] === undefined) {
          dist[nbs[i]] = d + 1;
          queue.push(nbs[i]);
        }
      }
    }
    return dist;
  }

  function findIncomingPlayerTarget(state, army, playerCid) {
    if (army.edgePos && state.nodeOwners[army.edgePos.toNodeId] === playerCid) {
      return { targetNodeId: army.edgePos.toNodeId, subRoute: [army.edgePos.toNodeId] };
    }
    var rt = Array.isArray(army.route) ? army.route : [];
    var i;
    for (i = 0; i < rt.length; i += 1) {
      if (state.nodeOwners[rt[i]] === playerCid) {
        return { targetNodeId: rt[i], subRoute: rt.slice(0, i + 1) };
      }
    }
    if (army.destinationNodeId && state.nodeOwners[army.destinationNodeId] === playerCid) {
      return { targetNodeId: army.destinationNodeId, subRoute: rt.slice() };
    }
    return null;
  }

  function nodeNameOf(world, nodeId) {
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      if (nodes[i].id === nodeId) { return nodes[i].name; }
    }
    return nodeId || '';
  }

  function stepEnemyScoutWarnings(world, state, playerCid) {
    if (!world || !state || !state.perception || !state.war || !playerCid) { return []; }
    ensureScoutState(state);
    var c2 = Game.Exp4app.DEFAULT_CONST;
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var U = Game.War._util;
    var curAbs = state.absMonth;
    var curY = state.year;
    var curM = state.month;

    var armies = (state.war.armies || []).slice().sort(function (a, b) { return cmpId(a.id, b.id); });
    var aliveKeySet = {};
    armies.forEach(function (a) { aliveKeySet['SC_' + a.id] = true; });
    Object.keys(state.war.scoutAlertedArmyIds).forEach(function (rk) {
      if (!aliveKeySet[rk]) { delete state.war.scoutAlertedArmyIds[rk]; }
    });

    var hopsMap = computeHopsFromPlayer(world, state, playerCid, c2.SCOUT_DETECT_MAX_HOPS || 3);
    var pending = state.war.pendingScoutReports;
    var existing = state.perception.enemyScoutReports;
    var i;

    for (i = 0; i < armies.length; i += 1) {
      var a = armies[i];
      if (!a || a.ownerCountryId === playerCid || a.status !== 'marching') { continue; }
      if (state.nodeOwners[a.nodeId] === playerCid) { continue; }
      var incoming = findIncomingPlayerTarget(state, a, playerCid);
      if (!incoming) { continue; }
      var isEnemy = U.isMinor(world, a.ownerCountryId) || Boolean(U.activeWar(state, playerCid, a.ownerCountryId));
      if (!isEnemy) { continue; }
      var hops = hopsMap[a.nodeId];
      if (hops === undefined || hops > (c2.SCOUT_DETECT_MAX_HOPS || 3)) { continue; }

      var estObj = Game.War._armyRecall.estimateArmyRemainingMonths(world, state, {
        nodeId: a.nodeId, edgePos: a.edgePos, route: incoming.subRoute
      }, B, T, W);
      var remMonths = Math.max(1, estObj ? estObj.months : 1);
      if (remMonths > (c2.SCOUT_DETECT_MAX_MONTHS || 6)) { continue; }

      var rKey = 'SC_' + a.id;
      var hasPending = pending.some(function (p) { return p.reportKey === rKey && p.targetNodeId === incoming.targetNodeId; });
      if (hasPending) { continue; }
      var recentDone = existing.some(function (r) {
        return r.reportKey === rKey && r.targetNodeId === incoming.targetNodeId &&
          (curAbs - r.spottedAbsMonth) < (c2.SCOUT_REPORT_REFRESH_MONTHS || 2);
      });
      if (recentDone) { continue; }

      var delay = hops <= (c2.SCOUT_NEAR_HOPS_NO_DELAY || 1) ? 0 : (c2.SCOUT_FAR_DELAY_MONTHS || 1);
      var rng = Game.RNG.createRng(world.meta.actualSeed).fork('scout_warn:' + curAbs + ':' + playerCid + ':' + a.id);
      var noise = c2.SCOUT_TROOP_NOISE_RATIO || 0.2;
      var unit = c2.SCOUT_TROOP_ROUND_UNIT || 500;
      var noisyCount = a.troops * (1 + rng.float(-noise, noise));
      var estHeadcount;
      var estHeadcountText;
      var shortHeadcount;
      if (noisyCount < (c2.SCOUT_TROOP_SMALL_THRESHOLD || 400)) {
        estHeadcount = 300;
        estHeadcountText = '數百人';
        shortHeadcount = '數百';
      } else {
        estHeadcount = Math.max(unit, Math.round(noisyCount / unit) * unit);
        estHeadcountText = '約 ' + formatComma(estHeadcount) + ' 人';
        shortHeadcount = '約' + formatComma(estHeadcount);
      }

      var etaNoise = c2.SCOUT_ETA_NOISE_MONTHS || 1;
      var rawEta = Math.max(1, remMonths - delay);
      var etaMonths = Math.max(1, rawEta + rng.int(-etaNoise, etaNoise));
      var etaText = '預計 ' + etaMonths + ' 月內';
      var eName = U.nameOf(world, state, a.ownerCountryId);
      var ownPub = world.public.countries[a.ownerCountryId] || (state.dynamicCountries && state.dynamicCountries[a.ownerCountryId]);
      var tgtName = nodeNameOf(world, incoming.targetNodeId);
      var spotName = nodeNameOf(world, a.nodeId);
      var headline = '斥候急報：' + eName + '軍' + shortHeadcount + '逼近' + tgtName;
      var summary = '斥候急報：' + eName + '國大軍' + estHeadcountText + '，' + etaText + '抵達' + tgtName + '（斥候探報，兵力與抵達時程皆為約數）。';

      pending.push({
        reportId: 'SR_' + curAbs + '_' + a.id,
        reportKey: rKey,
        enemyCountryId: a.ownerCountryId,
        enemyName: eName,
        color: ownPub ? ownPub.color : '#a81c1c',
        spottedNodeId: a.nodeId,
        spottedNodeName: spotName,
        targetNodeId: incoming.targetNodeId,
        targetNodeName: tgtName,
        estHeadcount: estHeadcount,
        estHeadcountText: estHeadcountText,
        shortHeadcount: shortHeadcount,
        etaMonths: etaMonths,
        etaText: etaText,
        headline: headline,
        summary: summary,
        spottedYear: curY,
        spottedMonth: curM,
        spottedAbsMonth: curAbs,
        arriveAbsMonth: curAbs + delay,
        expiresAbsMonth: curAbs + delay + Math.max(c2.SCOUT_REPORT_TTL_MONTHS || 4, etaMonths + 1)
      });
    }

    // 派送本月抵達的急報到玩家感知層
    var stillPending = [];
    var newlyArrived = [];
    for (i = 0; i < pending.length; i += 1) {
      var p = pending[i];
      if (p.arriveAbsMonth > curAbs) {
        stillPending.push(p);
        continue;
      }
      if (state.nodeOwners[p.targetNodeId] !== playerCid) { continue; }
      var isFirst = !state.war.scoutAlertedArmyIds[p.reportKey];
      state.war.scoutAlertedArmyIds[p.reportKey] = true;
      var arrivedRec = {
        reportId: p.reportId,
        reportKey: p.reportKey,
        enemyCountryId: p.enemyCountryId,
        enemyName: p.enemyName,
        color: p.color,
        spottedNodeId: p.spottedNodeId,
        spottedNodeName: p.spottedNodeName,
        targetNodeId: p.targetNodeId,
        targetNodeName: p.targetNodeName,
        estHeadcount: p.estHeadcount,
        estHeadcountText: p.estHeadcountText,
        shortHeadcount: p.shortHeadcount,
        etaMonths: p.etaMonths,
        etaText: p.etaText,
        headline: p.headline,
        summary: p.summary,
        spottedYear: p.spottedYear,
        spottedMonth: p.spottedMonth,
        spottedAbsMonth: p.spottedAbsMonth,
        arrivedYear: curY,
        arrivedMonth: curM,
        arrivedAbsMonth: curAbs,
        expiresAbsMonth: p.expiresAbsMonth,
        isFirstAlert: isFirst
      };
      existing = existing.filter(function (r) { return r.reportKey !== p.reportKey; });
      existing.push(arrivedRec);
      newlyArrived.push(arrivedRec);
    }
    state.war.pendingScoutReports = stillPending;

    // 過期與上限剪枝，保存檔精簡
    existing = existing.filter(function (r) {
      return r && r.expiresAbsMonth >= curAbs && state.nodeOwners[r.targetNodeId] === playerCid;
    });
    var maxKeep = c2.SCOUT_REPORT_MAX_KEEP || 8;
    if (existing.length > maxKeep) {
      existing = existing.slice(existing.length - maxKeep);
    }
    state.perception.enemyScoutReports = existing;
    return newlyArrived;
  }

  /** 純感知投影：只讀 state.perception.enemyScoutReports，絕不讀 state.war.armies */
  function projectScoutedEnemyArmiesForMap(state, nodeById) {
    var reports = (state && state.perception && Array.isArray(state.perception.enemyScoutReports))
      ? state.perception.enemyScoutReports : [];
    var out = [];
    var i;
    for (i = 0; i < reports.length; i += 1) {
      var r = reports[i];
      var spotN = nodeById[r.spottedNodeId];
      var tgtN = nodeById[r.targetNodeId];
      if (!spotN || !tgtN) { continue; }
      out.push({
        reportId: r.reportId,
        reportKey: r.reportKey,
        ownerId: r.enemyCountryId,
        ownerName: r.enemyName,
        color: r.color || '#a81c1c',
        spottedNodeId: r.spottedNodeId,
        targetNodeId: r.targetNodeId,
        targetNodeName: r.targetNodeName,
        estHeadcountText: r.estHeadcountText,
        etaText: r.etaText,
        mapBadgeText: r.enemyName + '軍・' + r.shortHeadcount + '・' + r.etaMonths + '月內',
        x: spotN.x,
        y: spotN.y,
        targetX: tgtN.x,
        targetY: tgtN.y
      });
    }
    return out;
  }

  Game.War._scoutWarning = {
    ensureScoutState: ensureScoutState,
    stepEnemyScoutWarnings: stepEnemyScoutWarnings,
    projectScoutedEnemyArmiesForMap: projectScoutedEnemyArmiesForMap
  };
})(window.Game);
