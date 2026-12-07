/**
 * logic/war_armies.js
 * 4A 軍隊生命週期：出兵、回師、駐守、逐月行軍、補給扣糧與斷補給減員、野戰遭遇、跨月攻城、
 * D-033 領兵提升兵權（含回師留一半且 prestigeShare 上限 +20，裁定 5）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function R() { return Game.War._routes; }
  function C() { return Game.War._combat; }
  function Ec() { return Game.War._economy; }

  function adjustTroopShareBounded(courtC, minister, delta) {
    if (!courtC || !minister || !delta) { return 0; }
    var before = minister.troopShare;
    var target = Math.max(0, Math.min(100, before + delta));
    var actual = target - before;
    if (actual > 0) {
      var sum = 0;
      var i;
      for (i = 0; i < courtC.ministers.length; i += 1) {
        if (courtC.ministers[i].status === 'active') { sum += courtC.ministers[i].troopShare; }
      }
      var excess = sum + actual - 100;
      if (excess > 0) {
        for (i = 0; i < courtC.ministers.length && excess > 0; i += 1) {
          var om = courtC.ministers[i];
          if (om.status === 'active' && om.id !== minister.id && !om.commandingArmyId && om.troopShare > 0) {
            var take = Math.min(excess, om.troopShare);
            om.troopShare -= take;
            excess -= take;
          }
        }
        if (excess > 0) { actual = Math.max(0, actual - excess); }
      }
    }
    minister.troopShare = Math.max(0, Math.min(100, before + actual));
    return minister.troopShare - before;
  }

  /** 將領卸除出征（回師留一半且累計上限 MAX_WAR_PRESTIGE_SHARE；陣亡／被俘清零） */
  function releaseGeneral(state, army, reason, W) {
    var m = U().findMinister(state, army.ownerCountryId, army.generalMinisterId);
    if (!m) { return; }
    m.commandingArmyId = null;
    if (reason === 'return' && m.status === 'active') {
      var gain = army.fieldShareGain || 0;
      var curP = m.prestigeShare || 0;
      var keep = Math.min(Math.floor(gain / 2), Math.max(0, W.MAX_WAR_PRESTIGE_SHARE - curP));
      var giveBack = Math.max(0, gain - keep);
      m.troopShare = Math.max(0, m.troopShare - giveBack);
      m.prestigeShare = curP + keep;
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, Game.Court.DEFAULT_CONST);
    } else if (reason === 'dead' || reason === 'captured') {
      m.status = reason;
      m.endedAtAbsMonth = state.absMonth;
      m.troopShare = 0;
      m.fiefNodeIds = [];
      m.ties = {};
      m.signLedger = {};
    } else if (m.status === 'active') {
      m.troopShare = Math.max(0, m.troopShare - (army.fieldShareGain || 0));
      m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, Game.Court.DEFAULT_CONST);
    }
  }

  /** 評估軍事命令（DISPATCH / RECALL / GARRISON）可行性、預估與 apply() */
  function evalMilitary(world, state, cid, cmd, B, T, W) {
    var u = U();
    var cd = state.countries[cid];
    if (!cd || cd.eliminated) { return { ok: false, code: 'NO_COUNTRY', message: '該國已不存在。' }; }

    if (cmd.type === 'DISPATCH_ARMY') {
      var m = u.findMinister(state, cid, cmd.generalMinisterId);
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_GENERAL', message: '指定將領不在職。' }; }
      if (m.commandingArmyId) { return { ok: false, code: 'GENERAL_BUSY', message: m.name + '已在領兵出征中。' }; }
      var dst = cmd.targetNodeId;
      if (!dst || !state.nodeOwners[dst]) { return { ok: false, code: 'INVALID_TARGET', message: '找不到目標節點。' }; }
      var dstOwner = state.nodeOwners[dst];
      if (dstOwner !== cid && !u.isMinor(world, dstOwner)) {
        if (!u.activeWar(state, cid, dstOwner)) {
          return { ok: false, code: 'NOT_AT_WAR', message: '攻打主要國須先宣戰（與' + u.nameOf(world, state, dstOwner) + '國尚未交戰）。' };
        }
      }
      var home = u.homeTroops(state, cid);
      var minKeep = Math.round(cd.troops * W.MIN_HOME_GARRISON_RATIO);
      var maxSend = Math.max(0, home - minKeep);
      var troops = Math.round(Number(cmd.troops || 0));
      if (troops < W.MIN_DISPATCH_TROOPS) { return { ok: false, code: 'TOO_FEW_TROOPS', message: '出兵兵力至少需 ' + W.MIN_DISPATCH_TROOPS + ' 人。' }; }
      if (troops > maxSend) { return { ok: false, code: 'EXCEED_TROOPS', message: '可用兵力不足（最多可派 ' + maxSend + ' 人，須保留至少 25% 守衛本土）。' }; }
      var origin = cmd.originNodeId && state.nodeOwners[cmd.originNodeId] === cid ? cmd.originNodeId : u.capitalOf(state, cid);
      if (!origin) { return { ok: false, code: 'NO_ORIGIN', message: '本國無可出發節點。' }; }
      var routes = R().routeOptions(world, origin, dst, state.month, B, T, W);
      var route = (Array.isArray(cmd.route) && cmd.route.length >= 2 && cmd.route[0] === origin && cmd.route[cmd.route.length - 1] === dst)
        ? cmd.route.slice() : (routes[cmd.routeIndex || 0] ? routes[cmd.routeIndex || 0].path.slice() : null);
      if (!route) { return { ok: false, code: 'NO_ROUTE', message: '找不到可行行軍路線。' }; }
      var estM = routes[cmd.routeIndex || 0] ? routes[cmd.routeIndex || 0].estimatedMonths : 1;
      var shareGain = Math.min(W.WAR_SHARE_GAIN_MAX, Math.max(5, Math.round(troops / Math.max(1, cd.troops) * W.WAR_SHARE_GAIN_PER_RATIO)));
      return {
        ok: true, code: 'OK',
        estimatedMonths: estM, shareGain: shareGain, routes: routes,
        preview: '命 ' + m.name + ' 率 ' + troops + ' 人出征，預計行軍約 ' + estM + ' 個月；其帳面兵權將提高約 +' + shareGain + '%',
        apply: function () {
          var aid = 'A_' + state.war.nextSeq.army;
          state.war.nextSeq.army += 1;
          var courtC = state.court.countries[cid];
          var actualGain = adjustTroopShareBounded(courtC, m, shareGain);
          m.commandingArmyId = aid;
          m.rebelPressure = Game.Court._rebel.computeRebelPressure(m, Game.Court.DEFAULT_CONST);
          state.war.armies.push({
            id: aid, ownerCountryId: cid, generalMinisterId: m.id, generalName: m.name,
            troops: troops, morale: cd.morale, supplyMonths: W.ARMY_INIT_SUPPLY_MONTHS,
            status: 'marching', nodeId: origin, edgePos: null, route: route.slice(1),
            destinationNodeId: dst, originNodeId: origin, departAbsMonth: state.absMonth,
            monthsOutOfSupply: 0, fieldShareGain: actualGain
          });
          // 裁定 4：出兵小邦若其有真心宗主，觸發宗主立即重決
          if (u.isMinor(world, dstOwner)) {
            var ms = world.truth.minorStates[dstOwner];
            if (ms && ms.protectorId && ms.protectorSincere && ms.protectorId !== cid && state.countries[ms.protectorId] && !state.countries[ms.protectorId].eliminated) {
              u.pushTrigger(state, ms.protectorId, T.TRIGGER_TYPES.WAR_DECLARED_ON_SELF, 'MINOR_ATK_' + dstOwner, state.year, state.month, 'A');
            }
          }
          return '已命' + m.name + '率兵 ' + troops + ' 人出征。';
        }
      };
    }

    if (cmd.type === 'RECALL_ARMY') {
      var armyR = state.war.armies.filter(function (a) { return a.id === cmd.armyId && a.ownerCountryId === cid; })[0];
      if (!armyR) { return { ok: false, code: 'NO_ARMY', message: '找不到指定軍隊。' }; }
      if (armyR.status === 'returning') { return { ok: false, code: 'ALREADY_RETURNING', message: '該軍已在回師途中。' }; }
      var cap = u.capitalOf(state, cid);
      var backOpts = cap ? R().routeOptions(world, armyR.nodeId, cap, state.month, B, T, W) : [];
      var backPath = backOpts[0] ? backOpts[0].path.slice(1) : [];
      return {
        ok: true, code: 'OK',
        preview: '命 ' + armyR.generalName + ' 率部回師歸建（約 ' + (backOpts[0] ? backOpts[0].estimatedMonths : 1) + ' 月）',
        apply: function () {
          armyR.status = 'returning';
          armyR.destinationNodeId = cap;
          armyR.route = backPath;
          armyR.edgePos = null;
          return '已傳令' + armyR.generalName + '回師。';
        }
      };
    }

    if (cmd.type === 'GARRISON_ARMY') {
      var armyG = state.war.armies.filter(function (a) { return a.id === cmd.armyId && a.ownerCountryId === cid; })[0];
      if (!armyG) { return { ok: false, code: 'NO_ARMY', message: '找不到指定軍隊。' }; }
      if (armyG.edgePos) { return { ok: false, code: 'ON_ROAD', message: '行軍途中無法就地駐守，須抵達節點後方可駐守。' }; }
      if (state.nodeOwners[armyG.nodeId] !== cid) { return { ok: false, code: 'NOT_OWN_NODE', message: '僅可於本國控制節點駐守。' }; }
      return {
        ok: true, code: 'OK',
        preview: '命 ' + armyG.generalName + ' 就地駐守，強化該城防禦並恢復補給與士氣',
        apply: function () {
          armyG.status = 'garrison';
          armyG.route = [];
          armyG.destinationNodeId = armyG.nodeId;
          return '已命' + armyG.generalName + '就地駐守。';
        }
      };
    }

    return { ok: false, code: 'UNKNOWN_CMD', message: '不支援的軍事命令。' };
  }

  function isHostileTo(world, state, aCid, bCid) {
    if (aCid === bCid) { return false; }
    if (U().isMinor(world, bCid) || U().isMinor(world, aCid)) { return true; }
    return Boolean(U().activeWar(state, aCid, bCid));
  }

  function applyBattleCasualties(ctx, army, loss, moraleDelta, W) {
    var cd = ctx.state.countries[army.ownerCountryId];
    var realLoss = Math.min(army.troops, Math.max(0, Math.round(loss)));
    army.troops -= realLoss;
    if (cd) {
      cd.troops = Math.max(0, cd.troops - realLoss);
      Ec().recordLedger(ctx.state, army.ownerCountryId, ctx.playerCountryId, 'troops', -realLoss, '戰役傷亡');
    }
    army.morale = U().clamp(army.morale + moraleDelta, 0, 100);
    return realLoss;
  }

  /** 處理單月全天下軍隊：補給與減員、行軍推進、遭遇野戰、跨月攻城與回師歸建 */
  function stepArmiesMonth(ctx, W) {
    var u = U();
    var r = R();
    var c = C();
    var state = ctx.state;
    var world = ctx.world;
    var flags = state.monthFlags;
    var mMult = r.monthMult(ctx.settledMonth, ctx.B, ctx.T, W);
    var enemyEnteredPlayer = [];
    var playerBattleEvents = [];
    var i;

    // 1. 補給扣糧、超距斷補給減員、回師到達歸建
    var aliveArmies = [];
    for (i = 0; i < state.war.armies.length; i += 1) {
      var a = state.war.armies[i];
      var cd = state.countries[a.ownerCountryId];
      if (!cd || cd.eliminated || a.troops <= 0) { continue; }
      var foodNeed = Math.round(a.troops / 1000 * W.ARMY_FIELD_FOOD_PER_1K);
      var ownNodes = u.ownedNodes(state, a.ownerCountryId);
      var distHome = ownNodes.length > 0 ? r.minBaseDistance(world, a.nodeId, ownNodes, ctx.B) : Infinity;
      var inRange = distHome <= W.SUPPLY_RANGE_MONTHS && cd.foodStock >= foodNeed;

      if (inRange) {
        cd.foodStock = Math.max(0, cd.foodStock - foodNeed);
        Ec().recordLedger(state, a.ownerCountryId, ctx.playerCountryId, 'foodStock', -foodNeed, '出征軍隊糧草');
        a.supplyMonths = W.ARMY_INIT_SUPPLY_MONTHS;
        a.monthsOutOfSupply = 0;
        if (a.status === 'garrison') { a.morale = Math.min(W.MORALE_REST_TARGET, a.morale + 3); }
      } else {
        a.supplyMonths = Math.max(0, u.r2(a.supplyMonths - W.OUT_OF_SUPPLY_DECAY_PER_MONTH));
        if (a.supplyMonths <= 0) {
          a.monthsOutOfSupply += 1;
          var attr = Math.max(1, Math.round(a.troops * W.OUT_OF_SUPPLY_ATTRITION_RATE));
          applyBattleCasualties(ctx, a, attr, -W.OUT_OF_SUPPLY_MORALE_LOSS, W);
        }
      }
      if (a.troops < W.ARMY_ROUT_MIN_TROOPS) {
        releaseGeneral(state, a, 'routed', W);
        continue;
      }
      // 2. 行軍推進（marching / returning）
      if ((a.status === 'marching' || a.status === 'returning') && (a.edgePos || a.route.length > 0)) {
        var budget = 1 / mMult;
        var steps = 0;
        while (budget > 1e-6 && steps < W.MAX_EDGE_STEPS_PER_MONTH) {
          if (!a.edgePos) {
            if (a.route.length === 0) { break; }
            var nextId = a.route[0];
            var eb = r.edgeBetween(world, a.nodeId, nextId, ctx.B);
            if (!eb) { a.route = []; break; }
            a.edgePos = { edgeId: eb.edge.id, fromNodeId: a.nodeId, toNodeId: nextId, terrain: eb.edge.terrain, progress: 0, base: eb.base };
          }
          var need = a.edgePos.base * (1 - a.edgePos.progress);
          if (budget >= need - 1e-6) {
            budget -= need;
            a.nodeId = a.edgePos.toNodeId;
            a.lastTerrain = a.edgePos.terrain;
            a.edgePos = null;
            if (a.route.length > 0 && a.route[0] === a.nodeId) { a.route.shift(); }
            steps += 1;
            if (state.nodeOwners[a.nodeId] === ctx.playerCountryId && isHostileTo(world, state, a.ownerCountryId, ctx.playerCountryId)) {
              enemyEnteredPlayer.push({ armyId: a.id, enemyId: a.ownerCountryId, nodeId: a.nodeId });
            }
            // 抵達敵方節點即停下準備交戰／攻城
            if (isHostileTo(world, state, a.ownerCountryId, state.nodeOwners[a.nodeId])) { break; }
          } else {
            a.edgePos.progress = u.r2(a.edgePos.progress + budget / a.edgePos.base);
            budget = 0;
          }
        }
        // 回師抵達本土即歸建
        if (a.status === 'returning' && !a.edgePos && state.nodeOwners[a.nodeId] === a.ownerCountryId && a.route.length === 0) {
          releaseGeneral(state, a, 'return', W);
          continue;
        }
      }
      aliveArmies.push(a);
    }
    state.war.armies = aliveArmies;

    // 3~4. 同節點敵對野戰遭遇與跨月攻城結算（拆出至 war_battle_step.js）
    playerBattleEvents = Game.War._battleStep.stepBattlesAndSieges(ctx, W, {
      isHostileTo: isHostileTo,
      applyBattleCasualties: applyBattleCasualties,
      releaseGeneral: releaseGeneral
    });

    return { enemyEnteredPlayer: enemyEnteredPlayer, playerBattleEvents: playerBattleEvents };
  }

  Game.War._armies = {
    evalMilitary: evalMilitary,
    stepArmiesMonth: stepArmiesMonth,
    releaseGeneral: releaseGeneral,
    adjustTroopShareBounded: adjustTroopShareBounded
  };
})(window.Game);
