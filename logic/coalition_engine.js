/**
 * logic/coalition_engine.js
 * 4B-3 合縱外交核心引擎（上篇：狀態初始化、接受率、發起與分城履約，D-062～D-064）：
 * - H-1 玩家發起合縱（邀 1～3 國、分城約定：各取所下之城／指定某城歸某國）
 * - H-2/H-3 攻城分城履約與違約處理
 * 月度出兵與 AI 合縱步進見 logic/coalition_step.js。嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function Ec() { return Game.War._economy; }
  function CC() { return Game.Coalition.DEFAULT_CONST; }

  function ensureCoalitionState(state) {
    if (!state) { return; }
    if (state.war) {
      if (!Array.isArray(state.war.coalitions)) { state.war.coalitions = []; }
      if (!Array.isArray(state.war.coalitionPlots)) { state.war.coalitionPlots = []; }
      if (!state.war.coalitionMeta || typeof state.war.coalitionMeta !== 'object') {
        state.war.coalitionMeta = {
          nextSeq: 1, lastAiFormAbsMonth: -999, lastAntiPlayerAbsMonth: -999,
          aiFormedHistory: [], antiPlayerCount: 0, playerLastFormAbsMonth: -999
        };
      }
      if (!Array.isArray(state.war.coalitionMeta.aiFormedHistory)) {
        state.war.coalitionMeta.aiFormedHistory = [];
      }
    }
    if (state.perception && !Array.isArray(state.perception.coalitionRumors)) {
      state.perception.coalitionRumors = [];
    }
  }

  function nodeNameOf(world, nid) {
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) { if (nodes[i].id === nid) { return nodes[i].name; } }
    return nid || '';
  }

  function pushCoalLog(coal, year, month, absMonth, kind, text) {
    if (!Array.isArray(coal.historyLog)) { coal.historyLog = []; }
    coal.historyLog.push({ year: year, month: month, absMonth: absMonth, kind: kind, text: text });
    var maxL = CC().COALITION_HISTORY_LOG_MAX || 8;
    if (coal.historyLog.length > maxL) {
      coal.historyLog = coal.historyLog.slice(coal.historyLog.length - maxL);
    }
  }

  function pushPlayerNotice(state, year, month, absMonth, kind, title, detail) {
    if (!state || !state.memorials || !Array.isArray(state.memorials.recentNotices)) { return; }
    state.memorials.recentNotices.push({
      id: 'CN_' + absMonth + '_' + (state.memorials.recentNotices.length + 1),
      kind: kind, year: year, month: month, absMonth: absMonth,
      title: title, detail: detail
    });
    if (state.memorials.recentNotices.length > 24) {
      state.memorials.recentNotices = state.memorials.recentNotices.slice(state.memorials.recentNotices.length - 24);
    }
  }

  function setHostileFriction(state, a, b, year, month, reason, playerCid) {
    if (!state.dynamicRelations) { state.dynamicRelations = {}; }
    if (!state.dynamicRelations[a]) { state.dynamicRelations[a] = {}; }
    if (!state.dynamicRelations[b]) { state.dynamicRelations[b] = {}; }
    state.dynamicRelations[a][b] = { hostile: true };
    state.dynamicRelations[b][a] = { hostile: true };
    if ((a === playerCid || b === playerCid) && Game.Exp4ap && Game.Exp4ap._rel) {
      Game.Exp4ap._rel.setDiplomacyEdge(state, a, b, 'hostile', reason, year, month);
    }
  }

  /** 真值層合縱加盟接受率（僅供實際結算擲骰，絕不回傳給玩家預覽） */
  function computeTrueCoalitionAcceptProb(world, state, leaderCid, inviteeCid, targetCid, hasAssignedNode, W) {
    var cc = CC();
    var u = U();
    var lCd = state.countries[leaderCid];
    var iCd = state.countries[inviteeCid];
    var tCd = state.countries[targetCid];
    if (!lCd || !iCd || !tCd || iCd.eliminated || tCd.eliminated) { return 0; }
    if (u.activeWar(state, leaderCid, inviteeCid)) { return 0; }
    if (u.allianceBetween(state, inviteeCid, targetCid) || u.activeTruce(state, inviteeCid, targetCid)) { return 0.02; }

    var prob = cc.COALITION_ACCEPT_BASE;
    if (u.allianceBetween(state, leaderCid, inviteeCid)) { prob += cc.COALITION_ACCEPT_REL_MOD.allied; }
    else if (Game.Diplomacy.isHostilePair(world, state, leaderCid, inviteeCid)) { prob += cc.COALITION_ACCEPT_REL_MOD.hostile; }
    prob += ((lCd.credit - 50) / 100) * cc.COALITION_ACCEPT_CREDIT_WEIGHT;

    if (u.activeWar(state, inviteeCid, targetCid)) { prob += cc.COALITION_ACCEPT_TARGET_WAR_BONUS; }
    else if (Game.Diplomacy.isHostilePair(world, state, inviteeCid, targetCid)) { prob += cc.COALITION_ACCEPT_TARGET_FEUD_BONUS; }

    var targetRatio = (tCd.troops || 1) / Math.max(1, iCd.troops || 1);
    var combinedRatio = ((lCd.troops || 0) + (iCd.troops || 0)) / Math.max(1, tCd.troops || 1);
    prob += u.clamp((targetRatio - 1) * 0.10 + (combinedRatio - 1) * cc.COALITION_ACCEPT_POWER_WEIGHT, -0.18, 0.22);

    if (hasAssignedNode) { prob += cc.COALITION_ACCEPT_ASSIGNED_CITY_BONUS; }
    var pers = u.personalityOf(world, state, inviteeCid);
    prob += (cc.COALITION_ACCEPT_PERSONALITY_MOD[pers] || 0);
    if (iCd.inFamine) { prob -= 0.18; }
    return u.clamp(prob, cc.COALITION_ACCEPT_MIN, cc.COALITION_ACCEPT_MAX);
  }

  function createCoalitionRecord(ctx, leaderCid, targetCid, joinedIds, partitionMode, assignedNodes, isAiFormed, W) {
    ensureCoalitionState(ctx.state);
    var cc = CC();
    var u = U();
    var state = ctx.state;
    var cidSeq = state.war.coalitionMeta.nextSeq || 1;
    state.war.coalitionMeta.nextSeq = cidSeq + 1;
    var coalId = 'COL_' + cidSeq;
    var allMemberIds = [leaderCid].concat(joinedIds);
    var deadline = ctx.settledAbsMonth + cc.COALITION_DISPATCH_DEADLINE_MONTHS;
    var members = allMemberIds.map(function (mid) {
      var assignedList = [];
      if (partitionMode === 'ASSIGNED' && assignedNodes) {
        Object.keys(assignedNodes).sort(u.compareIds).forEach(function (nid) {
          if (assignedNodes[nid] === mid) { assignedList.push(nid); }
        });
      }
      return {
        countryId: mid,
        isLeader: mid === leaderCid,
        joinedAbsMonth: ctx.settledAbsMonth,
        deadlineAbsMonth: deadline,
        dispatched: false,
        dispatchedAbsMonth: null,
        targetNodeId: assignedList[0] || null,
        delayed: false,
        betrayed: false,
        betrayReason: null,
        capturedNodes: [],
        assignedNodeIds: assignedList
      };
    });
    var coal = {
      id: coalId,
      leaderId: leaderCid,
      targetCountryId: targetCid,
      partitionMode: partitionMode === 'ASSIGNED' ? 'ASSIGNED' : 'KEEP_CAPTURED',
      assignedNodes: partitionMode === 'ASSIGNED' ? Game.Serialize.deepClone(assignedNodes || {}) : {},
      members: members,
      startAbsMonth: ctx.settledAbsMonth,
      startYear: ctx.settledYear,
      startMonth: ctx.settledMonth,
      endAbsMonth: null,
      active: true,
      isAiFormed: Boolean(isAiFormed),
      historyLog: []
    };
    state.war.coalitions.push(coal);

    allMemberIds.forEach(function (mid) {
      if (!u.activeWar(state, mid, targetCid) && !u.activeTruce(state, mid, targetCid)) {
        Game.Diplomacy.createWarRecord(ctx, mid, targetCid, '合縱伐' + u.nameOf(ctx.world, state, targetCid), false, W);
      }
    });

    var joinedNames = joinedIds.map(function (x) { return u.nameOf(ctx.world, state, x) + '國'; }).join('、');
    var tgtName = u.nameOf(ctx.world, state, targetCid);
    var leaderName = u.nameOf(ctx.world, state, leaderCid);
    var msg = leaderName + '國合縱' + joinedNames + '共伐' + tgtName + '國（' + cc.COALITION_PARTITION_LABELS[coal.partitionMode] + '）';
    pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'FORMED', msg);
    if (allMemberIds.indexOf(ctx.playerCountryId) !== -1 || targetCid === ctx.playerCountryId) {
      pushPlayerNotice(state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'COALITION_EVENT', '合縱聯軍成立', msg);
    }
    return coal;
  }

  /** H-1 評估 PROPOSE_COALITION 命令 */
  function evalProposeCoalition(world, state, cid, cmd, B, T, W) {
    ensureCoalitionState(state);
    var cc = CC();
    var u = U();
    var tid = cmd.targetCountryId;
    var tCd = tid ? state.countries[tid] : null;
    if (!tid || tid === cid || !tCd || tCd.eliminated) {
      return { ok: false, code: 'INVALID_TARGET', message: '無效的合縱討伐目標國。' };
    }
    if (u.activeTruce(state, cid, tid)) {
      return { ok: false, code: 'TRUCE_ACTIVE', message: '與目標國尚在和約期內，不可發起合縱。' };
    }
    var rawInv = Array.isArray(cmd.inviteeIds) ? cmd.inviteeIds : [];
    var invitees = [];
    rawInv.forEach(function (x) {
      if (x && x !== cid && x !== tid && state.countries[x] && !state.countries[x].eliminated && invitees.indexOf(x) === -1) {
        invitees.push(x);
      }
    });
    if (invitees.length < cc.COALITION_MIN_INVITEES || invitees.length > cc.COALITION_MAX_INVITEES) {
      return { ok: false, code: 'INVALID_INVITEES', message: '合縱須邀請 ' + cc.COALITION_MIN_INVITEES + '～' + cc.COALITION_MAX_INVITEES + ' 個現存諸侯國。' };
    }
    var hasOwnActive = (state.war.coalitions || []).some(function (c) {
      return c.active && c.targetCountryId === tid && c.members.some(function (m) { return m.countryId === cid && !m.betrayed; });
    });
    if (hasOwnActive) {
      return { ok: false, code: 'ALREADY_IN_COALITION', message: '本國已在討伐該國之活躍合縱聯軍中。' };
    }
    var lastP = state.war.coalitionMeta.playerLastFormAbsMonth || -999;
    if (!cmd._skipCooldown && (state.absMonth - lastP) < cc.COALITION_PLAYER_COOLDOWN_MONTHS) {
      return { ok: false, code: 'COALITION_COOLDOWN', message: '近期已發起合縱，尚須待冷卻期滿方可再議。' };
    }
    var partMode = cmd.partitionMode === 'ASSIGNED' ? 'ASSIGNED' : 'KEEP_CAPTURED';
    var assignedNodes = (partMode === 'ASSIGNED' && cmd.assignedNodes && typeof cmd.assignedNodes === 'object') ? cmd.assignedNodes : {};
    var tgtName = u.nameOf(world, state, tid);
    var invNames = invitees.map(function (x) { return u.nameOf(world, state, x) + '國'; }).join('、');

    return {
      ok: true, code: 'OK',
      preview: '遣使邀' + invNames + '合縱伐' + tgtName + '國（分城：' + cc.COALITION_PARTITION_LABELS[partMode] + '）',
      apply: function (ctx) {
        var joined = [];
        var declined = [];
        invitees.forEach(function (invId) {
          var hasNode = Object.keys(assignedNodes).some(function (nid) { return assignedNodes[nid] === invId; });
          var prob = computeTrueCoalitionAcceptProb(world, ctx.state, cid, invId, tid, hasNode, W);
          var rng = ctx.rootRng.fork('coal_inv:' + ctx.settledAbsMonth + ':' + cid + ':' + invId + ':' + tid);
          if (rng.bool(prob)) { joined.push(invId); }
          else { declined.push(invId); }
        });
        if (cid === ctx.playerCountryId) {
          ctx.state.war.coalitionMeta.playerLastFormAbsMonth = ctx.settledAbsMonth;
        }
        if (joined.length === 0) {
          return '合縱未成：' + invNames + '皆婉拒出兵伐' + tgtName + '國。';
        }
        createCoalitionRecord(ctx, cid, tid, joined, partMode, assignedNodes, false, W);
        var jTxt = joined.map(function (x) { return u.nameOf(world, ctx.state, x) + '國'; }).join('、');
        var dTxt = declined.length > 0 ? ('；' + declined.map(function (x) { return u.nameOf(world, ctx.state, x) + '國'; }).join('、') + '婉拒') : '';
        return '合縱成立！' + jTxt + '應約加盟共伐' + tgtName + '國' + dTxt + '。';
      }
    };
  }

  /** H-2 攻克目標城池時的分城履約／H-3 違約處理 */
  function onCityCapturedByCoalition(ctx, nodeId, attackerCid, oldOwner, W) {
    ensureCoalitionState(ctx.state);
    var state = ctx.state;
    var world = ctx.world;
    var cc = CC();
    var u = U();
    var ec = Ec();
    var i;
    for (i = 0; i < state.war.coalitions.length; i += 1) {
      var coal = state.war.coalitions[i];
      if (!coal.active || coal.targetCountryId !== oldOwner) { continue; }
      var mem = coal.members.filter(function (m) { return m.countryId === attackerCid && !m.betrayed; })[0];
      if (!mem) { continue; }
      var nName = nodeNameOf(world, nodeId);
      if (mem.capturedNodes.indexOf(nName) === -1) { mem.capturedNodes.push(nName); }
      pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'CAPTURE',
        u.nameOf(world, state, attackerCid) + '軍攻克「' + nName + '」');

      if (coal.partitionMode === 'ASSIGNED' && coal.assignedNodes && coal.assignedNodes[nodeId]) {
        var assignee = coal.assignedNodes[nodeId];
        var assigneeMem = coal.members.filter(function (m) { return m.countryId === assignee && !m.betrayed; })[0];
        if (assignee !== attackerCid && assigneeMem && state.countries[assignee] && !state.countries[assignee].eliminated) {
          var shouldBreak = false;
          if (attackerCid !== ctx.playerCountryId) {
            var pers = u.personalityOf(world, state, attackerCid);
            var bProb = u.clamp(cc.COALITION_BREAK_PARTITION_BASE_PROB + (cc.COALITION_BETRAY_PERSONALITY_MOD[pers] || 0), 0.02, 0.75);
            var rng = ctx.rootRng.fork('coal_part:' + ctx.settledAbsMonth + ':' + coal.id + ':' + nodeId);
            shouldBreak = rng.bool(bProb);
          }
          if (shouldBreak) {
            mem.betrayedPartition = true;
            var aCd = state.countries[attackerCid];
            if (aCd) { aCd.credit = u.r2(Math.max(0, aCd.credit - cc.COALITION_BETRAY_CREDIT_PENALTY)); }
            setHostileFriction(state, attackerCid, assignee, ctx.settledYear, ctx.settledMonth, '違反合縱分城約定', ctx.playerCountryId);
            var bTxt = u.nameOf(world, state, attackerCid) + '國攻克原約歸' + u.nameOf(world, state, assignee) + '國之「' + nName + '」卻據為己有，盟內生隙！';
            pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'BREAK_PARTITION', bTxt);
            if (coal.members.some(function (m) { return m.countryId === ctx.playerCountryId; })) {
              pushPlayerNotice(state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'COALITION_BETRAY', '盟國違反分城約定', bTxt);
            }
          } else if (state.nodeOwners[nodeId] === attackerCid) {
            state.nodeOwners[nodeId] = assignee;
            ec.recomputeCountryFromNodes(state, attackerCid, ctx.T);
            ec.recomputeCountryFromNodes(state, assignee, ctx.T);
            if (state.perception && state.perception.perceivedNodeOwners && (assignee === ctx.playerCountryId || attackerCid === ctx.playerCountryId)) {
              state.perception.perceivedNodeOwners[nodeId] = assignee;
            }
            var hTxt = u.nameOf(world, state, attackerCid) + '國依合縱分城約定，將「' + nName + '」移交' + u.nameOf(world, state, assignee) + '國。';
            pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'HONOR_PARTITION', hTxt);
          }
        }
      }
    }
  }

  Game.Coalition._engine = {
    ensureCoalitionState: ensureCoalitionState,
    nodeNameOf: nodeNameOf,
    pushCoalLog: pushCoalLog,
    pushPlayerNotice: pushPlayerNotice,
    setHostileFriction: setHostileFriction,
    computeTrueCoalitionAcceptProb: computeTrueCoalitionAcceptProb,
    createCoalitionRecord: createCoalitionRecord,
    evalProposeCoalition: evalProposeCoalition,
    onCityCapturedByCoalition: onCityCapturedByCoalition
  };
})(window.Game);
