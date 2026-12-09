/**
 * logic/coalition_step.js
 * 4B-3 合縱外交月度步進（下篇，D-062～D-064）：
 * - H-2 盟軍於限定月數內實際派軍推進目標城池
 * - H-3 盟國拖延出兵與私下議和背約判定（受性格影響）
 * - H-4 / H-5 AI 合縱伐玩家與 AI 之間合縱（受頻率與冷卻常數上限控管）
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function CC() { return Game.Coalition.DEFAULT_CONST; }
  function CE() { return Game.Coalition._engine; }

  function pickGeneralForAi(state, cid) {
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc) { return null; }
    var list = cc.ministers.filter(function (m) { return m.status === 'active' && !m.commandingArmyId; });
    if (!list.length) { return null; }
    list.sort(function (a, b) { return b.ability !== a.ability ? (b.ability - a.ability) : U().compareIds(a.id, b.id); });
    return list[0];
  }

  function pickTargetNodeForMember(world, state, member, targetCid, B) {
    var u = U();
    var i;
    for (i = 0; i < (member.assignedNodeIds || []).length; i += 1) {
      if (state.nodeOwners[member.assignedNodeIds[i]] === targetCid) { return member.assignedNodeIds[i]; }
    }
    var tNodes = u.ownedNodes(state, targetCid);
    if (tNodes.length === 0) { return null; }
    var ownNodes = u.ownedNodes(state, member.countryId);
    tNodes.sort(function (a, b) {
      var da = ownNodes.length ? Game.War._routes.minBaseDistance(world, a, ownNodes, B) : 0;
      var db = ownNodes.length ? Game.War._routes.minBaseDistance(world, b, ownNodes, B) : 0;
      if (Math.abs(da - db) > 1e-6) { return da - db; }
      return u.compareIds(a, b);
    });
    return tNodes[0];
  }

  /** H-4 / H-5 AI 發起合縱（含密謀倒數與頻率上限控管） */
  function stepAiCoalitionFormation(ctx, W) {
    var cc = CC();
    var ce = CE();
    var u = U();
    var state = ctx.state;
    var world = ctx.world;
    var meta = state.war.coalitionMeta;

    // 1. 推進進行中之 AI 密謀，到期正式成立合縱
    var stillPlots = [];
    var i;
    for (i = 0; i < state.war.coalitionPlots.length; i += 1) {
      var pl = state.war.coalitionPlots[i];
      if (pl.launchAbsMonth > ctx.settledAbsMonth) {
        stillPlots.push(pl);
        continue;
      }
      var tCd = state.countries[pl.targetCountryId];
      var validMems = pl.memberIds.filter(function (mid) {
        return state.countries[mid] && !state.countries[mid].eliminated &&
          !u.allianceBetween(state, mid, pl.targetCountryId) && !u.activeTruce(state, mid, pl.targetCountryId);
      });
      if (tCd && !tCd.eliminated && validMems.length >= 2) {
        ce.createCoalitionRecord(ctx, validMems[0], pl.targetCountryId, validMems.slice(1), 'KEEP_CAPTURED', {}, true, W);
        meta.lastAiFormAbsMonth = ctx.settledAbsMonth;
        meta.aiFormedHistory.push(ctx.settledAbsMonth);
        if (pl.targetCountryId === ctx.playerCountryId) {
          meta.lastAntiPlayerAbsMonth = ctx.settledAbsMonth;
          meta.antiPlayerCount = (meta.antiPlayerCount || 0) + 1;
        }
      }
    }
    state.war.coalitionPlots = stillPlots;

    // 2. 頻率上限與檢核間隔閘門
    if (ctx.settledAbsMonth < cc.COALITION_MIN_START_ABS_MONTH) { return; }
    if (ctx.settledAbsMonth % cc.COALITION_AI_CHECK_INTERVAL_MONTHS !== 0) { return; }
    var activeCnt = state.war.coalitions.filter(function (c) { return c.active; }).length + state.war.coalitionPlots.length;
    if (activeCnt >= cc.COALITION_MAX_ACTIVE_GLOBAL) { return; }
    if ((ctx.settledAbsMonth - (meta.lastAiFormAbsMonth || -999)) < cc.COALITION_GLOBAL_COOLDOWN_MONTHS) { return; }
    var decadeCut = ctx.settledAbsMonth - 120;
    meta.aiFormedHistory = meta.aiFormedHistory.filter(function (m) { return m >= decadeCut; });
    if (meta.aiFormedHistory.length >= cc.COALITION_AI_MAX_PER_DECADE) { return; }

    var activeIds = u.activeIds(world, state);
    if (activeIds.length < 4) { return; }
    var totalNodes = world.map.nodes.length || 1;
    var avgTroops = activeIds.reduce(function (s, id) { return s + (state.countries[id] ? state.countries[id].troops : 0); }, 0) / activeIds.length;

    var targetCid = null;
    for (i = 0; i < activeIds.length; i += 1) {
      var cid = activeIds[i];
      var cities = u.ownedNodes(state, cid).length;
      var share = cities / totalNodes;
      var cd = state.countries[cid];
      var isPlayer = cid === ctx.playerCountryId;
      if (isPlayer) {
        if ((meta.antiPlayerCount || 0) >= cc.COALITION_ANTI_PLAYER_MAX_PER_GAME) { continue; }
        if ((ctx.settledAbsMonth - (meta.lastAntiPlayerAbsMonth || -999)) < cc.COALITION_ANTI_PLAYER_COOLDOWN_MONTHS) { continue; }
        if (cities >= cc.COALITION_ANTI_PLAYER_MIN_CITIES && share >= cc.COALITION_ANTI_PLAYER_MIN_CITY_SHARE &&
            cd.troops >= avgTroops * cc.COALITION_ANTI_PLAYER_TROOP_RATIO) {
          targetCid = cid; break;
        }
      } else {
        if (cities >= cc.COALITION_AI_TARGET_MIN_CITIES && share >= cc.COALITION_AI_TARGET_MIN_CITY_SHARE &&
            cd.troops >= avgTroops * cc.COALITION_AI_TARGET_TROOP_RATIO) {
          targetCid = cid; break;
        }
      }
    }
    if (!targetCid) { return; }
    var alreadyTargeted = state.war.coalitions.some(function (c) { return c.active && c.targetCountryId === targetCid; }) ||
      state.war.coalitionPlots.some(function (p) { return p.targetCountryId === targetCid; });
    if (alreadyTargeted) { return; }

    var rng = ctx.rootRng.fork('coal_ai:' + ctx.settledAbsMonth + ':' + targetCid);
    if (!rng.bool(cc.COALITION_AI_FORM_BASE_PROB)) { return; }

    var cands = activeIds.filter(function (x) {
      if (x === targetCid || x === ctx.playerCountryId) { return false; }
      var xCd = state.countries[x];
      if (!xCd || xCd.eliminated || xCd.inFamine) { return false; }
      if (u.allianceBetween(state, x, targetCid) || u.activeTruce(state, x, targetCid)) { return false; }
      return u.warsOf(state, x).length === 0 || Boolean(u.activeWar(state, x, targetCid));
    });
    if (cands.length < 2) { return; }
    var picked = cands.slice(0, Math.min(3, cands.length));
    state.war.coalitionPlots.push({
      id: 'PLOT_' + ctx.settledAbsMonth + '_' + targetCid,
      targetCountryId: targetCid,
      memberIds: picked,
      createdAbsMonth: ctx.settledAbsMonth,
      launchAbsMonth: ctx.settledAbsMonth + cc.COALITION_PLOT_LEAD_MONTHS
    });
  }

  function processCoalitionMember(ctx, coal, mem, hasPlayer, W) {
    var cc = CC();
    var ce = CE();
    var u = U();
    var state = ctx.state;
    var world = ctx.world;
    var mcid = mem.countryId;
    if (mem.betrayed || mcid === ctx.playerCountryId) { return; }
    var mCd = state.countries[mcid];
    if (!mCd || mCd.eliminated) { return; }

    var hasMarching = state.war.armies.some(function (a) {
      return a.ownerCountryId === mcid && (a.status === 'marching' || a.status === 'sieging') &&
        (state.nodeOwners[a.destinationNodeId] === coal.targetCountryId || state.nodeOwners[a.nodeId] === coal.targetCountryId);
    });
    if (hasMarching && !mem.dispatched) {
      mem.dispatched = true;
      mem.dispatchedAbsMonth = ctx.settledAbsMonth;
    }

    var pers = u.personalityOf(world, state, mcid);
    var bMod = cc.COALITION_BETRAY_PERSONALITY_MOD[pers] || 0;

    // H-3 私下議和判定
    if ((ctx.settledAbsMonth - coal.startAbsMonth) >= cc.COALITION_SEPARATE_PEACE_MIN_MONTHS && u.activeWar(state, mcid, coal.targetCountryId)) {
      var spProb = cc.COALITION_SEPARATE_PEACE_BASE_PROB + bMod +
        (mCd.inFamine ? cc.COALITION_SEPARATE_PEACE_FAMINE_BONUS : 0) +
        (mCd.troops < 1200 ? cc.COALITION_SEPARATE_PEACE_WEAK_BONUS : 0);
      var spRng = ctx.rootRng.fork('coal_sep:' + ctx.settledAbsMonth + ':' + coal.id + ':' + mcid);
      if (spRng.bool(u.clamp(spProb, 0.01, 0.45))) {
        mem.betrayed = true;
        mem.betrayReason = 'SEPARATE_PEACE';
        var wSep = u.activeWar(state, mcid, coal.targetCountryId);
        if (wSep) {
          wSep.active = false;
          wSep.endAbsMonth = ctx.settledAbsMonth;
          state.war.truces.push({
            id: 'TR_' + state.war.nextSeq.prop, countryA: mcid, countryB: coal.targetCountryId,
            startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + cc.COALITION_SEPARATE_PEACE_TRUCE_MONTHS, active: true
          });
          state.war.nextSeq.prop += 1;
          state.war.armies.forEach(function (a) {
            if (a.ownerCountryId === mcid && state.nodeOwners[a.nodeId] === coal.targetCountryId) {
              Game.War._armyRecall.setArmyReturning(world, state, a, ctx.settledMonth, ctx.B, ctx.T, W);
            }
          });
        }
        mCd.credit = u.r2(Math.max(0, mCd.credit - cc.COALITION_BETRAY_CREDIT_PENALTY));
        ce.setHostileFriction(state, mcid, coal.leaderId, ctx.settledYear, ctx.settledMonth, '合縱私下議和背約', ctx.playerCountryId);
        var spTxt = u.nameOf(world, state, mcid) + '國背約私下與' + u.nameOf(world, state, coal.targetCountryId) + '國議和退出聯軍！';
        ce.pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'SEPARATE_PEACE', spTxt);
        if (hasPlayer) { ce.pushPlayerNotice(state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'COALITION_BETRAY', '盟國私下議和', spTxt); }
        return;
      }
    }

    // H-2 限期實質出兵（或 H-3 拖延出兵）
    if (!mem.dispatched && !hasMarching) {
      var pastDue = ctx.settledAbsMonth >= mem.deadlineAbsMonth;
      if (!mem.delayed && !pastDue) {
        var dRng = ctx.rootRng.fork('coal_delay:' + ctx.settledAbsMonth + ':' + coal.id + ':' + mcid);
        if (dRng.bool(u.clamp(cc.COALITION_DELAY_BASE_PROB + bMod, 0.02, 0.40))) {
          mem.delayed = true;
          mCd.credit = u.r2(Math.max(0, mCd.credit - cc.COALITION_DELAY_CREDIT_PENALTY));
          var dlTxt = u.nameOf(world, state, mcid) + '國託詞糧草未齊，拖延合縱出兵。';
          ce.pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'DELAY', dlTxt);
          if (hasPlayer) { ce.pushPlayerNotice(state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'COALITION_DELAY', '盟國拖延出兵', dlTxt); }
          return;
        }
      }
      if (u.activeWar(state, mcid, coal.targetCountryId)) {
        var gen = pickGeneralForAi(state, mcid);
        var tgtNode = pickTargetNodeForMember(world, state, mem, coal.targetCountryId, ctx.B);
        var homeT = u.homeTroops(state, mcid);
        var minKeep = Math.round(mCd.troops * W.MIN_HOME_GARRISON_RATIO);
        var maxSend = Math.max(0, homeT - minKeep);
        var sendT = Math.min(maxSend, Math.round(homeT * cc.COALITION_DISPATCH_SEND_RATIO));
        if (gen && tgtNode && sendT >= W.MIN_DISPATCH_TROOPS) {
          var evM = Game.War._armies.evalMilitary(world, state, mcid, {
            type: 'DISPATCH_ARMY', generalMinisterId: gen.id, targetNodeId: tgtNode, troops: sendT
          }, ctx.B, ctx.T, W);
          if (evM.ok) {
            evM.apply();
            mem.dispatched = true;
            mem.dispatchedAbsMonth = ctx.settledAbsMonth;
            mem.targetNodeId = tgtNode;
            var dTxt = u.nameOf(world, state, mcid) + '國發兵進擊「' + ce.nodeNameOf(world, tgtNode) + '」';
            ce.pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'DISPATCH', dTxt);
          }
        } else if (pastDue && !mem.delayed) {
          mem.delayed = true;
          mCd.credit = u.r2(Math.max(0, mCd.credit - cc.COALITION_DELAY_CREDIT_PENALTY));
          ce.pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'DELAY',
            u.nameOf(world, state, mcid) + '國逾限未克出兵，盟內頗生怨望');
        }
      }
    }
  }

  /** 每月合縱引擎主步進 */
  function stepCoalitionsMonth(ctx, W) {
    var ce = CE();
    var cc = CC();
    ce.ensureCoalitionState(ctx.state);
    var state = ctx.state;
    var i, j;

    for (i = 0; i < state.war.coalitions.length; i += 1) {
      var coal = state.war.coalitions[i];
      if (!coal.active) { continue; }
      var tCd = state.countries[coal.targetCountryId];
      var expired = (ctx.settledAbsMonth - coal.startAbsMonth) >= cc.COALITION_MAX_DURATION_MONTHS;
      var activeMems = coal.members.filter(function (m) {
        return !m.betrayed && state.countries[m.countryId] && !state.countries[m.countryId].eliminated;
      });
      if (!tCd || tCd.eliminated || expired || activeMems.length < 2) {
        coal.active = false;
        coal.endAbsMonth = ctx.settledAbsMonth;
        ce.pushCoalLog(coal, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth, 'ENDED',
          (!tCd || tCd.eliminated) ? '目標國已滅，合縱功成解散' : '合縱期滿或盟員散去，聯軍解散');
        continue;
      }
      var hasPlayer = coal.members.some(function (m) { return m.countryId === ctx.playerCountryId; });
      for (j = 0; j < coal.members.length; j += 1) {
        processCoalitionMember(ctx, coal, coal.members[j], hasPlayer, W);
      }
    }

    if (!ctx.suppressRandom) {
      stepAiCoalitionFormation(ctx, W);
    }
  }

  Game.Coalition._step = {
    stepAiCoalitionFormation: stepAiCoalitionFormation,
    stepCoalitionsMonth: stepCoalitionsMonth
  };
  if (Game.Coalition._engine) {
    Game.Coalition._engine.stepCoalitionsMonth = stepCoalitionsMonth;
  }
})(window.Game);
