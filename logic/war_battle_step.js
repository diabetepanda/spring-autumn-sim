/**
 * logic/war_battle_step.js
 * 從 war_armies.js 拆出：同節點敵對野戰遭遇結算與跨月攻城結算。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function R() { return Game.War._routes; }
  function C() { return Game.War._combat; }
  function Ec() { return Game.War._economy; }

  function stepBattlesAndSieges(ctx, W, helpers) {
    var u = U();
    var r = R();
    var c = C();
    var state = ctx.state;
    var world = ctx.world;
    var flags = state.monthFlags;
    var isHostileTo = helpers.isHostileTo;
    var applyBattleCasualties = helpers.applyBattleCasualties;
    var releaseGeneral = helpers.releaseGeneral;
    var playerBattleEvents = [];
    var playerSiegeAlerts = [];
    var i;

    // 3. 同節點敵對野戰遭遇
    var byNode = {};
    state.war.armies.forEach(function (a) {
      if (a.edgePos || a.troops <= 0) { return; }
      if (!byNode[a.nodeId]) { byNode[a.nodeId] = []; }
      byNode[a.nodeId].push(a);
    });
    var nodeIds = Object.keys(byNode).sort(u.compareIds);
    for (i = 0; i < nodeIds.length; i += 1) {
      var nid = nodeIds[i];
      var list = byNode[nid];
      if (list.length < 2) { continue; }
      var j, k;
      for (j = 0; j < list.length; j += 1) {
        var a1 = list[j];
        if (a1.troops < W.ARMY_ROUT_MIN_TROOPS) { continue; }
        for (k = j + 1; k < list.length; k += 1) {
          var a2 = list[k];
          if (a2.troops < W.ARMY_ROUT_MIN_TROOPS || !isHostileTo(world, state, a1.ownerCountryId, a2.ownerCountryId)) { continue; }
          var m1 = u.findMinister(state, a1.ownerCountryId, a1.generalMinisterId);
          var m2 = u.findMinister(state, a2.ownerCountryId, a2.generalMinisterId);
          var bRng = ctx.rootRng.fork('battle:' + ctx.settledYear + ':' + ctx.settledMonth + ':' + a1.id + ':' + a2.id);
          var res = c.resolveField(
            { troops: a1.troops, ability: m1 ? m1.ability : W.DEFAULT_GARRISON_ABILITY, morale: a1.morale, supply: a1.supplyMonths },
            { troops: a2.troops, ability: m2 ? m2.ability : W.DEFAULT_GARRISON_ABILITY, morale: a2.morale, supply: a2.supplyMonths },
            a1.lastTerrain || '平原', flags, bRng, W
          );
          var l1 = applyBattleCasualties(ctx, a1, res.atkLoss, res.atkMoraleDelta, W);
          var l2 = applyBattleCasualties(ctx, a2, res.defLoss, res.defMoraleDelta, W);
          if (Game.Exp4b15c && Game.Exp4b15c._warLoot) {
            Game.Exp4b15c._warLoot.recordWarCasualties(state, a1.ownerCountryId, l1, a2.ownerCountryId, l2);
          }
          state.war.stats.battles += 1;
          var winner = res.atkWins ? a1 : a2;
          var loser = res.atkWins ? a2 : a1;
          var loserRate = res.atkWins ? res.defRate : res.atkRate;
          var routed = loser.troops < W.ARMY_ROUT_MIN_TROOPS;
          var fate = c.generalFate(loserRate, routed, bRng.fork('fate'), W);
          var wCd = state.countries[winner.ownerCountryId];
          var lCd = state.countries[loser.ownerCountryId];
          if (wCd) { wCd.warStats.battlesWon += 1; }
          if (lCd) { lCd.warStats.battlesLost += 1; }
          if (fate === 'dead' || fate === 'captured') {
            if (fate === 'captured' && wCd) {
              wCd.warStats.capturedMinisters.push({ name: loser.generalName, from: loser.ownerCountryId, absMonth: ctx.settledAbsMonth });
            }
            releaseGeneral(state, loser, fate, W);
            loser.troops = 0;
          } else if (routed) {
            releaseGeneral(state, loser, 'routed', W);
            loser.troops = 0;
          } else {
            Game.War._armyRecall.setArmyReturning(world, state, loser, ctx.settledMonth, ctx.B, ctx.T, W);
          }
          var invP = a1.ownerCountryId === ctx.playerCountryId || a2.ownerCountryId === ctx.playerCountryId;
          var decisive = invP || (a1.troops + l1 + a2.troops + l2 >= W.BATTLE_EVENT_MIN_ENGAGED && loserRate >= W.BATTLE_EVENT_MIN_LOSS);
          if (decisive) {
            var bEv = u.makeEvent(ctx, {
              type: ctx.T.EVENT_TYPES.BATTLE_RESULT,
              year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
              countryId: winner.ownerCountryId, secondaryCountryId: loser.ownerCountryId,
              nodeId: nid, severity: invP ? 2 : (loserRate >= W.MAJOR_DEFEAT_LOSS_RATIO ? 2 : 1),
              forceDelay: invP ? 1 : undefined,
              cause: ['雙方軍隊於節點遭遇野戰'],
              truthData: {
                winnerId: winner.ownerCountryId, loserId: loser.ownerCountryId,
                winnerLoss: res.atkWins ? l1 : l2, loserLoss: res.atkWins ? l2 : l1,
                loserLossRate: u.r2(loserRate), generalFate: fate, loserGeneralName: loser.generalName,
                playerArmyId: a1.ownerCountryId === ctx.playerCountryId ? a1.id : (a2.ownerCountryId === ctx.playerCountryId ? a2.id : null),
                playerGeneralId: a1.ownerCountryId === ctx.playerCountryId ? a1.generalMinisterId : (a2.ownerCountryId === ctx.playerCountryId ? a2.generalMinisterId : null),
                playerWon: winner.ownerCountryId === ctx.playerCountryId
              },
              extraPublicData: { winnerName: u.nameOf(world, state, winner.ownerCountryId), loserName: u.nameOf(world, state, loser.ownerCountryId), generalFate: fate }
            });
            if (invP) { playerBattleEvents.push(bEv); }
          }
        }
      }
    }
    state.war.armies = state.war.armies.filter(function (a) { return a.troops >= W.ARMY_ROUT_MIN_TROOPS; });

    // 4. 跨月攻城結算
    var siegeBuckets = {};
    state.war.armies.forEach(function (a) {
      if (a.edgePos || a.status === 'returning') { return; }
      var owner = state.nodeOwners[a.nodeId];
      if (!isHostileTo(world, state, a.ownerCountryId, owner)) { return; }
      a.status = 'sieging';
      var key = a.nodeId + '|' + a.ownerCountryId;
      if (!siegeBuckets[key]) { siegeBuckets[key] = { nodeId: a.nodeId, attacker: a.ownerCountryId, armies: [] }; }
      siegeBuckets[key].armies.push(a);
    });
    Object.keys(siegeBuckets).sort().forEach(function (bk) {
      var b = siegeBuckets[bk];
      var owner = state.nodeOwners[b.nodeId];
      if (!isHostileTo(world, state, b.attacker, owner)) { return; }
      var gar = u.garrisonAt(world, state, b.nodeId, W);
      var defCd = state.countries[owner];
      var defMorale = defCd ? defCd.morale : W.INIT_MORALE;
      var sRng = ctx.rootRng.fork('siege:' + ctx.settledYear + ':' + ctx.settledMonth + ':' + b.nodeId + ':' + b.attacker);
      var atkSpecs = b.armies.map(function (a) {
        var gm = u.findMinister(state, a.ownerCountryId, a.generalMinisterId);
        return { troops: a.troops, ability: gm ? gm.ability : W.DEFAULT_GARRISON_ABILITY, morale: a.morale, supply: a.supplyMonths };
      });
      var sr = c.resolveSiegeMonth(atkSpecs, gar, defMorale, state.war.nodeDefenses[b.nodeId] || 1, flags, sRng, W);
      var totAtk = b.armies.reduce(function (s, a) { return s + a.troops; }, 0);
      var atkRealLoss = 0;
      b.armies.forEach(function (a) {
        var share = totAtk > 0 ? a.troops / totAtk : 1;
        atkRealLoss += applyBattleCasualties(ctx, a, Math.round(sr.atkLoss * share), 0, W);
      });
      var defLossReal = Math.min(sr.defLoss, u.homeTroops(state, owner));
      u.loseGarrison(world, state, owner, sr.defLoss);
      Ec().recordLedger(state, owner, ctx.playerCountryId, 'troops', -defLossReal, '守城傷亡');
      if (Game.Exp4b15c && Game.Exp4b15c._warLoot) {
        Game.Exp4b15c._warLoot.recordWarCasualties(state, b.attacker, atkRealLoss, owner, defLossReal);
      }

      var cur = state.war.sieges[b.nodeId];
      if (!cur || cur.attackerCountryId !== b.attacker) {
        cur = { nodeId: b.nodeId, attackerCountryId: b.attacker, startAbsMonth: ctx.settledAbsMonth, progress: 0 };
        state.war.sieges[b.nodeId] = cur;
      }
      cur.progress = u.r2(cur.progress + sr.progressDelta);
      var remGar = u.garrisonAt(world, state, b.nodeId, W);
      var atkStill = b.armies.some(function (a) { return a.troops >= W.ARMY_ROUT_MIN_TROOPS; });
      var captured = atkStill && (cur.progress >= 100 || remGar < W.ARMY_ROUT_MIN_TROOPS);
      if (captured) {
        Game.War._conquest.captureNode(ctx, b.nodeId, b.attacker, W, { preGarrison: gar });
        b.armies.forEach(function (a) { if (a.troops >= W.ARMY_ROUT_MIN_TROOPS) { a.status = 'garrison'; a.route = []; a.siegeHalfLossAlertedNode = null; } });
      } else if (b.attacker === ctx.playerCountryId) {
        var ar = Game.War._armyRecall;
        var cityNm = ar ? ar.nodeNameOf(world, b.nodeId) : b.nodeId;
        b.armies.forEach(function (a) {
          if (a.troops < W.ARMY_ROUT_MIN_TROOPS || a.siegeHalfLossAlertedNode === b.nodeId) { return; }
          var initT = (typeof a.initialTroops === 'number' && a.initialTroops > 0) ? a.initialTroops : a.troops;
          var lossRatio = initT > 0 ? (initT - a.troops) / initT : 0;
          if (lossRatio >= W.SIEGE_HEAVY_LOSS_ALERT_RATIO) {
            a.siegeHalfLossAlertedNode = b.nodeId;
            playerSiegeAlerts.push({
              armyId: a.id, nodeId: b.nodeId, generalName: a.generalName,
              nodeName: cityNm, troops: a.troops, initialTroops: initT
            });
            if (ar) {
              ar.pushMilitaryNotice(
                state, ctx.settledYear, ctx.settledMonth, ctx.settledAbsMonth,
                'SIEGE_HEAVY_LOSS',
                a.generalName + '圍攻' + cityNm + '折損過半',
                a.generalName + '部圍攻' + cityNm + '兵損已達出發兵力一半（現餘 ' + a.troops + '／出發 ' + initT + ' 人），請至軍事分頁決斷續攻或命回師。'
              );
            }
          }
        });
      }
    });

    state.war.armies = state.war.armies.filter(function (a) {
      if (a.troops < W.ARMY_ROUT_MIN_TROOPS) { releaseGeneral(state, a, 'routed', W); return false; }
      return true;
    });
    Object.keys(state.war.sieges).forEach(function (nid) {
      var sg = state.war.sieges[nid];
      var has = state.war.armies.some(function (a) { return a.nodeId === nid && a.ownerCountryId === sg.attackerCountryId && a.status === 'sieging'; });
      if (!has) { delete state.war.sieges[nid]; }
    });
    return { playerBattleEvents: playerBattleEvents, playerSiegeAlerts: playerSiegeAlerts };
  }

  Game.War._battleStep = { stepBattlesAndSieges: stepBattlesAndSieges };
})(window.Game);
