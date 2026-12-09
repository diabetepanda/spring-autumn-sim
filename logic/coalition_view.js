/**
 * logic/coalition_view.js
 * 4B-3 合縱純感知視圖與耳目傳聞模組（D-062、D-064）：
 * - H-1 玩家發起合縱預估接受率：嚴格僅用玩家可見資訊（外交認知邊、認知地圖城數與接壤、我方公開威望等級），絕不讀真相。
 * - H-2 聯軍進度視圖與地圖盟軍純感知投影（零 S7 真相鍵）。
 * - H-4 合縱耳目傳聞：完全僅依玩家認知（perception.diplomacyEdges、perceivedMap、countrySnapshots）與獨立 rng.fork 生成，
 *   可能不準、絕不讀 state.war.coalitionPlots 或任何真相欄位。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function CC() { return Game.Coalition.DEFAULT_CONST; }

  function ownPrestigeGrade(state, playerCid) {
    var cd = state && state.countries ? state.countries[playerCid] : null;
    var val = cd && typeof cd.credit === 'number' ? cd.credit : 60;
    if (val >= 80) { return '信義素著'; }
    if (val >= 60) { return '尚守盟信'; }
    if (val >= 40) { return '頗受疑忌'; }
    return '失信於天下';
  }

  /** H-1 純感知估計受邀國接受合縱之機率（絕不讀 effective / personality / 真實兵力） */
  function estimateCoalitionInvitePerceived(world, state, playerCid, inviteeId, targetId, hasAssignedCity) {
    var cc = CC();
    var pairKey = Game.Exp4ap._rel.pairKey;
    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var cityCounts = {};
    var nodeOwner = {};
    var ownerNames = {};
    (pMap.nodes || []).forEach(function (nd) {
      nodeOwner[nd.id] = nd.owner;
      if (nd.isMajor) {
        cityCounts[nd.owner] = (cityCounts[nd.owner] || 0) + 1;
        ownerNames[nd.owner] = nd.ownerName;
      }
    });

    var ePI = dEdges[pairKey(playerCid, inviteeId)] || null;
    var stPI = ePI ? ePI.status : 'unknown';
    var eIT = dEdges[pairKey(inviteeId, targetId)] || null;
    var stIT = eIT ? eIT.status : 'unknown';

    var est = cc.COALITION_ACCEPT_BASE + (cc.COALITION_ACCEPT_REL_MOD[stPI] || 0);
    var reasons = [];
    if (stPI === 'allied') { reasons.push('與我國有盟約'); }
    else if (stPI === 'friendly') { reasons.push('與我國素來親善'); }
    else if (stPI === 'hostile' || stPI === 'war') { reasons.push('與我國交惡，恐難響應'); }

    if (stIT === 'war') { est += cc.COALITION_ACCEPT_TARGET_WAR_BONUS; reasons.push('據報正與目標國交戰'); }
    else if (stIT === 'hostile') { est += cc.COALITION_ACCEPT_TARGET_FEUD_BONUS; reasons.push('據報與目標國素有仇隙'); }
    else if (stIT === 'allied' || stIT === 'friendly') { est -= 0.22; reasons.push('據報與目標國交好'); }

    var grade = ownPrestigeGrade(state, playerCid);
    if (grade === '信義素著') { est += 0.08; reasons.push('我方外交威望高'); }
    else if (grade === '失信於天下') { est -= 0.12; reasons.push('我方外交威望受損'); }

    var invCities = cityCounts[inviteeId] || 1;
    var tgtCities = cityCounts[targetId] || 1;
    if (tgtCities > invCities) { est += 0.08; reasons.push('目標國疆土較大，有唇亡齒寒之憂'); }
    var bordersTarget = (pMap.edges || []).some(function (e) {
      var a = nodeOwner[e.from];
      var b = nodeOwner[e.to];
      return (a === inviteeId && b === targetId) || (a === targetId && b === inviteeId);
    });
    if (bordersTarget) { est += 0.06; reasons.push('與目標接壤便於進兵'); }
    if (hasAssignedCity) { est += cc.COALITION_ACCEPT_ASSIGNED_CITY_BONUS; reasons.push('有約定分城之利'); }

    var snap = (state.perception && state.perception.countrySnapshots) ? state.perception.countrySnapshots[inviteeId] : null;
    if (snap && (snap.foodStatusCode === 'CRITICAL' || snap.foodStatusCode === 'EMPTY')) {
      est -= 0.12; reasons.push('據報存糧吃緊');
    }

    var pct = Math.round(clamp(est, cc.COALITION_ACCEPT_MIN, cc.COALITION_ACCEPT_MAX) * 100);
    var tier = pct >= 60 ? '較高' : (pct >= 35 ? '居中' : '偏低');
    return {
      inviteeId: inviteeId,
      inviteeName: ownerNames[inviteeId] || inviteeId,
      targetId: targetId,
      targetName: ownerNames[targetId] || targetId,
      estimatedPct: pct,
      tierLabel: tier,
      estimateText: '約 ' + pct + '%（' + tier + '）',
      reasons: reasons
    };
  }

  /** H-1 / H-2 建構玩家可見合縱聯軍進度與發起選項視圖（零真相鍵） */
  function buildCoalitionView(world, state, playerCid) {
    if (!world || !state || !state.war) { return null; }
    if (Game.Coalition._engine) { Game.Coalition._engine.ensureCoalitionState(state); }
    var u = Game.War._util;
    var cc = CC();
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var nodesByOwner = {};
    var nodeNames = {};
    var knownMajors = {};
    (pMap.nodes || []).forEach(function (nd) {
      nodeNames[nd.id] = nd.name;
      if (!nd.isMajor) { return; }
      if (!nodesByOwner[nd.owner]) { nodesByOwner[nd.owner] = []; }
      nodesByOwner[nd.owner].push({ nodeId: nd.id, nodeName: nd.name, type: nd.type });
      knownMajors[nd.owner] = { countryId: nd.owner, name: nd.ownerName, color: nd.color };
    });

    var activeCoalitions = (state.war.coalitions || []).filter(function (c) {
      return c.active && (c.members.some(function (m) { return m.countryId === playerCid; }) || c.targetCountryId === playerCid);
    }).map(function (c) {
      var membersView = c.members.map(function (m) {
        var stLbl = m.betrayed ? '背約退盟' : (m.dispatched ? '已出兵' : (m.delayed ? '拖延未發' : '整備待發'));
        return {
          countryId: m.countryId,
          name: u.nameOf(world, state, m.countryId),
          isLeader: Boolean(m.isLeader),
          isPlayer: m.countryId === playerCid,
          statusLabel: stLbl,
          dispatched: Boolean(m.dispatched),
          delayed: Boolean(m.delayed),
          betrayed: Boolean(m.betrayed),
          targetNodeName: m.targetNodeId ? (nodeNames[m.targetNodeId] || m.targetNodeId) : null,
          capturedNodes: (m.capturedNodes || []).slice(),
          assignedNodeNames: (m.assignedNodeIds || []).map(function (nid) { return nodeNames[nid] || nid; }),
          deadlineRemaining: Math.max(0, (m.deadlineAbsMonth || state.absMonth) - state.absMonth)
        };
      });
      return {
        id: c.id,
        leaderId: c.leaderId,
        leaderName: u.nameOf(world, state, c.leaderId),
        targetCountryId: c.targetCountryId,
        targetName: u.nameOf(world, state, c.targetCountryId),
        isAgainstPlayer: c.targetCountryId === playerCid,
        partitionMode: c.partitionMode,
        partitionLabel: cc.COALITION_PARTITION_LABELS[c.partitionMode] || c.partitionMode,
        durationMonths: Math.max(1, state.absMonth - (c.startAbsMonth || state.absMonth)),
        members: membersView,
        historyLog: (c.historyLog || []).slice(-5).reverse()
      };
    });

    var foreignList = Object.keys(knownMajors).filter(function (id) { return id !== playerCid; }).sort(cmpId).map(function (id) {
      return {
        countryId: id,
        name: knownMajors[id].name,
        color: knownMajors[id].color,
        perceivedNodes: nodesByOwner[id] || []
      };
    });

    return {
      activeCoalitions: activeCoalitions,
      rumors: (state.perception && Array.isArray(state.perception.coalitionRumors)) ? state.perception.coalitionRumors.slice().reverse() : [],
      foreignCountries: foreignList
    };
  }

  /** H-2 地圖盟軍投影（僅針對玩家參與之活躍合縱盟友，零 S7 真相鍵） */
  function projectCoalitionArmiesForMap(world, state, playerCid, nodeById) {
    if (!state || !state.war || !Array.isArray(state.war.coalitions) || !Array.isArray(state.war.armies)) { return []; }
    var allyTargetSet = {};
    var i;
    for (i = 0; i < state.war.coalitions.length; i += 1) {
      var c = state.war.coalitions[i];
      if (!c.active) { continue; }
      var playerIn = c.members.some(function (m) { return m.countryId === playerCid && !m.betrayed; });
      if (!playerIn) { continue; }
      c.members.forEach(function (m) {
        if (m.countryId !== playerCid && !m.betrayed) {
          allyTargetSet[m.countryId] = c.targetCountryId;
        }
      });
    }
    var allyIds = Object.keys(allyTargetSet);
    if (allyIds.length === 0) { return []; }

    var dynMap = state.dynamicCountries || {};
    var out = [];
    for (i = 0; i < state.war.armies.length; i += 1) {
      var a = state.war.armies[i];
      if (!allyTargetSet[a.ownerCountryId]) { continue; }
      if (a.status !== 'marching' && a.status !== 'sieging') { continue; }
      var curN = nodeById[a.nodeId];
      var dstN = nodeById[a.destinationNodeId] || null;
      if (!curN) { continue; }
      var ownPub = world.public.countries[a.ownerCountryId] || dynMap[a.ownerCountryId];
      var ownName = ownPub ? ownPub.name : a.ownerCountryId;
      var dstName = dstN ? dstN.name : '';
      out.push({
        armyId: a.id,
        ownerId: a.ownerCountryId,
        ownerName: ownName,
        color: ownPub ? ownPub.color : '#2b5f8a',
        targetNodeId: a.destinationNodeId || null,
        targetNodeName: dstName,
        badgeText: ownName + '盟軍' + (dstName ? ('→' + dstName) : ''),
        x: curN.x,
        y: curN.y,
        targetX: dstN ? dstN.x : null,
        targetY: dstN ? dstN.y : null
      });
    }
    return out;
  }

  /**
   * H-4 純感知合縱耳目傳聞：完全不讀 state.war.coalitionPlots 或任何真相欄位！
   * 僅依玩家認知地圖城池數、perception.diplomacyEdges 與 seeded RNG 生成（可能為誤報，真偽未明）。
   */
  function generatePerceivedCoalitionRumor(world, state, playerCid) {
    var cc = CC();
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var cityCounts = {};
    var names = {};
    var nodeOwner = {};
    (pMap.nodes || []).forEach(function (nd) {
      nodeOwner[nd.id] = nd.owner;
      if (nd.isMajor) {
        cityCounts[nd.owner] = (cityCounts[nd.owner] || 0) + 1;
        names[nd.owner] = nd.ownerName;
      }
    });
    if ((cityCounts[playerCid] || 0) < cc.COALITION_RUMOR_MIN_PLAYER_CITIES) { return null; }

    var pairKey = Game.Exp4ap._rel.pairKey;
    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var foreignIds = Object.keys(cityCounts).filter(function (id) { return id !== playerCid; }).sort(cmpId);
    // 篩選對我方非盟友、非親善之感知諸侯
    var suspects = foreignIds.filter(function (fid) {
      var e = dEdges[pairKey(playerCid, fid)] || null;
      var st = e ? e.status : 'unknown';
      return st !== 'allied' && st !== 'friendly';
    });
    if (suspects.length < 2) { return null; }

    // 選出彼此未交戰的一對諸侯作為傳聞對象
    var pairs = [];
    var i, j;
    for (i = 0; i < suspects.length; i += 1) {
      for (j = i + 1; j < suspects.length; j += 1) {
        var a = suspects[i];
        var b = suspects[j];
        var ab = dEdges[pairKey(a, b)] || null;
        if (!ab || ab.status !== 'war') { pairs.push([a, b]); }
      }
    }
    if (pairs.length === 0) { return null; }

    var curAbs = state.absMonth || 0;
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('coal_rumor:' + curAbs + ':' + playerCid);
    if (!rng.bool(cc.COALITION_RUMOR_BASE_PROB)) { return null; }
    var chosen = rng.pick(pairs);
    var nA = names[chosen[0]] || chosen[0];
    var nB = names[chosen[1]] || chosen[1];
    return {
      rumorId: 'CR_' + curAbs + '_' + chosen[0] + '_' + chosen[1],
      countryAId: chosen[0],
      countryBId: chosen[1],
      countryAName: nA,
      countryBName: nB,
      headline: '耳目傳聞：' + nA + '、' + nB + '使者往來頻繁',
      summary: '耳目密報：聞' + nA + '、' + nB + '使者近來往來頻繁，似有合縱伐我之意（風聞難辨虛實，宜早作戒備）。',
      year: state.year,
      month: state.month,
      absMonth: curAbs,
      expiresAbsMonth: curAbs + cc.COALITION_RUMOR_TTL_MONTHS
    };
  }

  function stepCoalitionRumors(world, state, playerCid) {
    if (!world || !state || !state.perception || !playerCid) { return null; }
    if (!Array.isArray(state.perception.coalitionRumors)) { state.perception.coalitionRumors = []; }
    var cc = CC();
    var curAbs = state.absMonth || 0;
    state.perception.coalitionRumors = state.perception.coalitionRumors.filter(function (r) {
      return r && r.expiresAbsMonth >= curAbs;
    });
    var last = state.perception.coalitionRumors[state.perception.coalitionRumors.length - 1];
    if (last && (curAbs - last.absMonth) < cc.COALITION_RUMOR_COOLDOWN_MONTHS) { return null; }
    var rumor = generatePerceivedCoalitionRumor(world, state, playerCid);
    if (rumor) {
      state.perception.coalitionRumors.push(rumor);
      if (state.perception.coalitionRumors.length > cc.COALITION_RUMOR_MAX_KEEP) {
        state.perception.coalitionRumors = state.perception.coalitionRumors.slice(state.perception.coalitionRumors.length - cc.COALITION_RUMOR_MAX_KEEP);
      }
    }
    return rumor;
  }

  Game.Coalition._view = {
    estimateCoalitionInvitePerceived: estimateCoalitionInvitePerceived,
    buildCoalitionView: buildCoalitionView,
    projectCoalitionArmiesForMap: projectCoalitionArmiesForMap,
    generatePerceivedCoalitionRumor: generatePerceivedCoalitionRumor,
    stepCoalitionRumors: stepCoalitionRumors
  };
})(window.Game);
