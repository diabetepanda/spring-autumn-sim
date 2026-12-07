/**
 * logic/court_commands.js
 * 第三階段玩家 7 類朝廷命令（選單式）執行與副作用結算。
 * 招募與調查月結算委由 logic/court_recruit.js 處理，以保單檔 <= 400 行。
 * 嚴禁使用系統內建非決定性亂數或時間來源；不接觸 DOM。
 */
(function (Game) {
  'use strict';

  function clampInt(val, minV, maxV) {
    var n = Math.round(val);
    return n < minV ? minV : (n > maxV ? maxV : n);
  }

  function padSeq(prefix, n) {
    var s = String(n);
    while (s.length < 4) { s = '0' + s; }
    return prefix + s;
  }

  function findMinister(courtC, ministerId) {
    if (!courtC || !Array.isArray(courtC.ministers)) { return null; }
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      if (courtC.ministers[i].id === ministerId) { return courtC.ministers[i]; }
    }
    return null;
  }

  function sumActiveTroopShares(courtC) {
    var total = 0;
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      if (courtC.ministers[i].status === 'active') { total += courtC.ministers[i].troopShare; }
    }
    return total;
  }

  function isNodeAdjacentToAny(nodeId, existingIds, edges) {
    var i;
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (e.from === nodeId && existingIds.indexOf(e.to) !== -1) { return true; }
      if (e.to === nodeId && existingIds.indexOf(e.from) !== -1) { return true; }
    }
    return false;
  }

  function isNodeHeldByAnyMinister(courtC, nodeId) {
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      var m = courtC.ministers[i];
      if (m.status === 'active' && m.fiefNodeIds.indexOf(nodeId) !== -1) { return true; }
    }
    return false;
  }

  function executePlayerCommand(state, world, playerCountryId, cmd, CT) {
    if (!cmd || typeof cmd.type !== 'string') {
      return { ok: false, code: 'INVALID_CMD', message: '命令格式錯誤。' };
    }
    var courtC = state.court.countries[playerCountryId];
    if (!courtC) { return { ok: false, code: 'NO_COURT', message: '找不到本國朝廷資料。' }; }

    var m;
    if (cmd.type === 'SET_TROOPS') {
      m = findMinister(courtC, cmd.ministerId);
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。' }; }
      var delta = clampInt(Number(cmd.deltaShare || 0), -CT.CMD_TROOPS_STEP_MAX, CT.CMD_TROOPS_STEP_MAX);
      if (delta === 0) { return { ok: false, code: 'INVALID_ARG', message: '兵權調整量不得為零。' }; }
      if (delta < 0 && m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，短期內無法削減其兵權。' };
      }
      var curSum = sumActiveTroopShares(courtC);
      var newShare = clampInt(m.troopShare + delta, 0, 100);
      if (newShare - m.troopShare + curSum > 100) {
        newShare = m.troopShare + Math.max(0, 100 - curSum);
      }
      var actualDelta = newShare - m.troopShare;
      m.troopShare = newShare;
      if (actualDelta > 0) {
        m.loyalty = clampInt(m.loyalty + CT.CMD_TROOPS_INCREASE_LOYALTY, 0, 100);
        m.ambition = clampInt(m.ambition + CT.CMD_TROOPS_INCREASE_AMBITION, 0, 100);
      } else if (actualDelta < 0) {
        m.grievance = clampInt(m.grievance + CT.CMD_TROOPS_DECREASE_GRIEVANCE, 0, 100);
        m.loyalty = clampInt(m.loyalty + CT.CMD_TROOPS_DECREASE_LOYALTY, 0, 100);
      }
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
      return { ok: true, code: 'OK', message: '已調整' + m.name + '之兵權。' };
    }

    if (cmd.type === 'DISMISS') {
      m = findMinister(courtC, cmd.ministerId);
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。' }; }
      if (m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，數月內無法罷免。' };
      }
      m.status = 'dismissed';
      m.endedAtAbsMonth = state.absMonth;
      m.troopShare = 0;
      m.fiefNodeIds = [];
      m.ties = {};
      m.signLedger = {};
      if (courtC.ruler.regentMinisterId === m.id) {
        courtC.ruler.regentMinisterId = null;
        courtC.ruler.isPuppet = false;
      }
      courtC.clanPunishedAtAbsMonth[m.clanId] = state.absMonth;
      courtC.ministers.forEach(function (om) {
        if (om.status === 'active' && om.clanId === m.clanId) {
          om.grievance = clampInt(om.grievance + CT.CMD_DISMISS_CLAN_GRIEVANCE, 0, 100);
        }
      });
      return { ok: true, code: 'OK', message: '已罷免' + m.name + '並收回其兵權與封地。' };
    }

    if (cmd.type === 'REWARD') {
      m = findMinister(courtC, cmd.ministerId);
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。' }; }
      if (cmd.mode === 'fief') {
        var nid = cmd.nodeId;
        if (!nid || state.nodeOwners[nid] !== playerCountryId || state.nodeTypes[nid] === '都') {
          return { ok: false, code: 'INVALID_FIEF', message: '只能加封本國非國都節點。' };
        }
        if (isNodeHeldByAnyMinister(courtC, nid)) { return { ok: false, code: 'FIEF_TAKEN', message: '該節點已封予他臣。' }; }
        if (m.fiefNodeIds.length > 0 && !isNodeAdjacentToAny(nid, m.fiefNodeIds, world.map.edges)) {
          return { ok: false, code: 'FIEF_NOT_ADJACENT', message: '加封節點須與該臣現有封地相鄰，以保封邑連通。' };
        }
        m.fiefNodeIds.push(nid);
        m.fiefExpandedAtAbsMonth = state.absMonth;
        m.loyalty = clampInt(m.loyalty + CT.CMD_REWARD_FIEF_LOYALTY, 0, 100);
        m.grievance = clampInt(m.grievance + CT.CMD_REWARD_FIEF_GRIEVANCE, 0, 100);
        m.ambition = clampInt(m.ambition + CT.CMD_REWARD_FIEF_AMBITION, 0, 100);
        m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
        return { ok: true, code: 'OK', message: '已加封節點予' + m.name + '。' };
      }
      m.loyalty = clampInt(m.loyalty + CT.CMD_REWARD_GIFT_LOYALTY, 0, 100);
      m.grievance = clampInt(m.grievance + CT.CMD_REWARD_GIFT_GRIEVANCE, 0, 100);
      m.ambition = clampInt(m.ambition + CT.CMD_REWARD_GIFT_AMBITION, 0, 100);
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
      return { ok: true, code: 'OK', message: '已賞賜' + m.name + '。' };
    }

    if (cmd.type === 'STRIP_POWER') {
      m = findMinister(courtC, cmd.ministerId);
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。' }; }
      if (m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，數月內無法削權。' };
      }
      m.troopShare = clampInt(m.troopShare + CT.CMD_STRIP_TROOPS_DELTA, 0, 100);
      m.grievance = clampInt(m.grievance + CT.CMD_STRIP_GRIEVANCE, 0, 100);
      m.loyalty = clampInt(m.loyalty + CT.CMD_STRIP_LOYALTY, 0, 100);
      if (cmd.stripFiefNodeId) {
        var fIdx = m.fiefNodeIds.indexOf(cmd.stripFiefNodeId);
        if (fIdx !== -1) {
          m.fiefNodeIds.splice(fIdx, 1);
          m.grievance = clampInt(m.grievance + CT.CMD_STRIP_FIEF_EXTRA_GRIEVANCE, 0, 100);
        }
      }
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
      return { ok: true, code: 'OK', message: '已削減' + m.name + '權柄。' };
    }

    if (cmd.type === 'PUNISH') {
      m = findMinister(courtC, cmd.ministerId);
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。' }; }
      if (m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，數月內無法處罰。' };
      }
      m.grievance = clampInt(m.grievance + CT.CMD_PUNISH_GRIEVANCE, 0, 100);
      m.loyalty = clampInt(m.loyalty + CT.CMD_PUNISH_LOYALTY, 0, 100);
      m.ambition = clampInt(m.ambition + CT.CMD_PUNISH_AMBITION, 0, 100);
      m.punishedAtAbsMonth = state.absMonth;
      if (cmd.includeClan) {
        courtC.clanPunishedAtAbsMonth[m.clanId] = state.absMonth;
        courtC.ministers.forEach(function (om) {
          if (om.status === 'active' && om.id !== m.id && om.clanId === m.clanId) {
            om.grievance = clampInt(om.grievance + CT.CMD_PUNISH_CLAN_GRIEVANCE, 0, 100);
            om.loyalty = clampInt(om.loyalty + CT.CMD_PUNISH_CLAN_LOYALTY, 0, 100);
          }
        });
      }
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, CT);
      return { ok: true, code: 'OK', message: '已處罰' + m.name + (cmd.includeClan ? '並波及其宗族。' : '。') };
    }

    if (cmd.type === 'DECIDE_CANDIDATE') {
      var cand = state.court.candidates.filter(function (c) {
        return c.candidateId === cmd.candidateId && c.countryId === playerCountryId && c.status === 'pending';
      })[0];
      if (!cand) { return { ok: false, code: 'INVALID_CANDIDATE', message: '找不到待審之候選人。' }; }
      if (!cmd.accept) {
        cand.status = 'rejected';
        return { ok: true, code: 'OK', message: '已婉拒' + cand.name + '。' };
      }
      cand.status = 'accepted';
      var hireRng = Game.RNG.createRng(world.meta.actualSeed).fork('hire:' + cand.candidateId);
      var newId = 'M_' + playerCountryId + '_' + String(state.court.nextSeq.minister);
      state.court.nextSeq.minister += 1;
      var hired = Game.Court._init.buildMinisterFromArchetype({
        id: newId, countryId: playerCountryId, name: cand.name, title: '客卿',
        age: cand.age, clanId: 'CLAN_' + playerCountryId + '_GUEST', clanName: cand.clanName,
        archetype: cand.trueArchetype, publicResume: cand.publicResume
      }, hireRng, CT);
      delete hired._troopWeight;
      hired.troopShare = 0;
      hired.trueIdentity = cand.trueIdentity;
      if (cand.trueIdentity === 'charlatan') {
        hired.ability = hireRng.int(CT.CHARLATAN_ABILITY_RANGE[0], CT.CHARLATAN_ABILITY_RANGE[1]);
      } else if (cand.trueIdentity === 'spy' && cand.spyMasterCountryId) {
        hired.integrity = hireRng.int(CT.SPY_INTEGRITY_RANGE[0], CT.SPY_INTEGRITY_RANGE[1]);
        hired.foreignTie = { countryId: cand.spyMasterCountryId, kind: 'spy' };
      }
      courtC.ministers.forEach(function (ex) {
        var tv = hireRng.int(-20, 35);
        hired.ties[ex.id] = tv;
        ex.ties[hired.id] = tv;
      });
      courtC.ministers.push(hired);
      return { ok: true, code: 'OK', message: '已錄用' + cand.name + '入朝任客卿。' };
    }

    if (cmd.type === 'INVESTIGATE') {
      var targetM = findMinister(courtC, cmd.targetMinisterId);
      var invM = findMinister(courtC, cmd.investigatorMinisterId);
      if (!targetM || targetM.status !== 'active' || !invM || invM.status !== 'active') {
        return { ok: false, code: 'INVALID_TARGET', message: '調查對象與負責大臣皆須在職。' };
      }
      if (targetM.id === invM.id) { return { ok: false, code: 'SELF_INVESTIGATE', message: '不得指派大臣調查自身。' }; }
      var invId = padSeq('INV_', state.court.nextSeq.inv);
      state.court.nextSeq.inv += 1;
      state.court.investigations.push({
        invId: invId, countryId: playerCountryId,
        targetMinisterId: targetM.id, targetName: targetM.name,
        investigatorMinisterId: invM.id, investigatorName: invM.name,
        startAbsMonth: state.absMonth, completeAbsMonth: state.absMonth + CT.INVESTIGATE_MONTHS,
        status: 'active', completedAt: null, conclusion: null, isTruthful: null
      });
      return { ok: true, code: 'OK', message: '已命' + invM.name + '暗中查核' + targetM.name + '，約需 ' + CT.INVESTIGATE_MONTHS + ' 個月回報。' };
    }

    return { ok: false, code: 'UNKNOWN_CMD', message: '不支援的朝廷命令：' + cmd.type };
  }

  Game.Court._commands = {
    stepRecruitmentMonth: function (s, w, p, y, m, a, c, sup) {
      return Game.Court._recruit.stepRecruitmentMonth(s, w, p, y, m, a, c, sup);
    },
    stepInvestigationsMonth: function (s, w, y, m, a, r, c) {
      return Game.Court._recruit.stepInvestigationsMonth(s, w, y, m, a, r, c);
    },
    executePlayerCommand: executePlayerCommand
  };
})(window.Game);
