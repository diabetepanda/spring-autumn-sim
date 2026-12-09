/**
 * logic/war_conquest.js
 * 4A 城邑陷落、遷都至最大連通區塊、滅國清理（「已滅」移出活動國）與 D-034 失城經濟影響。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function u() { return Game.War._util; }
  function ec() { return Game.War._economy; }

  /** 移除某大臣在特定節點的封地歸屬 */
  function stripFiefFromCountry(state, cid, nodeId) {
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc || !Array.isArray(cc.ministers)) { return; }
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) {
      var m = cc.ministers[i];
      var idx = m.fiefNodeIds ? m.fiefNodeIds.indexOf(nodeId) : -1;
      if (idx !== -1) { m.fiefNodeIds.splice(idx, 1); }
    }
  }

  /** 清理已滅國之殘餘軍隊、盟約、交戰、提議、築城與方針 */
  function cleanupEliminatedCountry(ctx, cid) {
    var state = ctx.state;
    var i;
    // 移除軍隊並解除大臣領兵
    state.war.armies = state.war.armies.filter(function (a) { return a.ownerCountryId !== cid; });
    // 移除圍城紀錄中該國軍隊
    var sKeys = Object.keys(state.war.sieges);
    for (i = 0; i < sKeys.length; i += 1) {
      if (state.war.sieges[sKeys[i]].attackerCountryId === cid) { delete state.war.sieges[sKeys[i]]; }
    }
    // 結束涉及該國的戰爭、盟約、和約與待回應提議
    for (i = 0; i < state.war.wars.length; i += 1) {
      var w = state.war.wars[i];
      if (w.active && (w.sideA === cid || w.sideB === cid)) {
        w.active = false;
        w.endAbsMonth = ctx.settledAbsMonth;
        if (Game.Exp4b15c && Game.Exp4b15c._warLoot && Game.Exp4b15c._warLoot.finalizeWarSummary) {
          Game.Exp4b15c._warLoot.finalizeWarSummary(ctx, w, 'eliminated', u().nameOf(ctx.world, state, cid) + '國滅亡');
        }
      }
    }
    for (i = 0; i < state.alliances.length; i += 1) {
      var al = state.alliances[i];
      if (al.active && (al.countryA === cid || al.countryB === cid)) { al.active = false; }
    }
    for (i = 0; i < state.war.truces.length; i += 1) {
      var tr = state.war.truces[i];
      if (tr.active && (tr.countryA === cid || tr.countryB === cid)) { tr.active = false; }
    }
    for (i = 0; i < state.war.proposals.length; i += 1) {
      var pr = state.war.proposals[i];
      if (pr.status === 'pending' && (pr.fromCountryId === cid || pr.toCountryId === cid)) { pr.status = 'cancelled'; }
    }
    state.war.fortify = state.war.fortify.filter(function (f) { return f.countryId !== cid; });
    delete state.war.directives[cid];
  }

  /**
   * 執行節點陷落：更新歸屬、轉移城池經濟、處理國都遷都或滅國，並發出 CITY_CAPTURED / COUNTRY_ELIMINATED 事件
   */
  function captureNode(ctx, nodeId, attackerCid, W, extraOpts) {
    var U = u();
    var Ec = ec();
    var state = ctx.state;
    var world = ctx.world;
    var oldOwner = state.nodeOwners[nodeId];
    if (!oldOwner || oldOwner === attackerCid) { return null; }

    var wasCapital = state.nodeTypes[nodeId] === '都';
    var wasGate = state.nodeTypes[nodeId] === '關';
    var isOldMinor = U.isMinor(world, oldOwner);
    var oldName = U.nameOf(world, state, oldOwner);
    var atkName = U.nameOf(world, state, attackerCid);
    var preGarrison = (extraOpts && typeof extraOpts.preGarrison === 'number')
      ? extraOpts.preGarrison
      : U.garrisonAt(world, state, nodeId, W);
    var preNe = state.war.nodeEconomy ? state.war.nodeEconomy[nodeId] : null;
    var prePop = preNe ? preNe.pop : 0;
    var preFoodYield = preNe ? preNe.foodYield : 0;

    // 1. 變更歸屬、城防受損、清舊圍城與封地
    state.nodeOwners[nodeId] = attackerCid;
    if (wasCapital) { state.nodeTypes[nodeId] = '邑'; }
    delete state.war.sieges[nodeId];
    state.war.nodeDefenses[nodeId] = Math.max(
      W.NODE_DEFENSE_MIN,
      U.r2((state.war.nodeDefenses[nodeId] || 1) - W.CITY_CAPTURE_DEFENSE_DAMAGE)
    );
    if (!isOldMinor) { stripFiefFromCountry(state, oldOwner, nodeId); }

    // 2. D-034 城池經濟移轉與戰火微損（保證城池加總 === 國家總人口與總年產糧）
    var ne = state.war.nodeEconomy ? state.war.nodeEconomy[nodeId] : null;
    if (ne) {
      ne.pop = Math.max(10, Math.round(ne.pop * W.CONQUEST_TRANSFER_RATIO));
      ne.foodYield = Math.max(50, Math.round(ne.foodYield * W.CONQUEST_TRANSFER_RATIO));
    }
    var atkCd = state.countries[attackerCid];
    if (atkCd && !atkCd.eliminated) {
      var prevAtkPop = atkCd.population;
      Ec.recomputeCountryFromNodes(state, attackerCid, ctx.T);
      Ec.recordLedger(state, attackerCid, ctx.playerCountryId, 'population', atkCd.population - prevAtkPop, '攻克城邑併入人口');
      var mGain = Math.min(100 - atkCd.morale, W.CONQUEST_MORALE_GAIN);
      atkCd.morale += mGain;
      Ec.recordLedger(state, attackerCid, ctx.playerCountryId, 'morale', mGain, '攻克城邑軍心大振');
    }

    var lootResult = null;
    if (Game.Exp4b15c && Game.Exp4b15c._warLoot && Game.Exp4b15c._warLoot.onCityCapturedLoot) {
      lootResult = Game.Exp4b15c._warLoot.onCityCapturedLoot(ctx, {
        nodeId: nodeId, attackerCid: attackerCid, oldOwner: oldOwner,
        wasCapital: wasCapital, wasGate: wasGate, isOldMinor: isOldMinor,
        nodePop: prePop, nodeFoodYield: preFoodYield, preGarrison: preGarrison
      }, W);
    }
    if (Game.Coalition && Game.Coalition._engine && Game.Coalition._engine.onCityCapturedByCoalition) {
      Game.Coalition._engine.onCityCapturedByCoalition(ctx, nodeId, attackerCid, oldOwner, W);
    }

    var relocatedCapitalId = null;
    var eliminated = false;

    if (isOldMinor) {
      if (state.war.minors[oldOwner]) {
        state.war.minors[oldOwner].troops = 0;
        state.war.minors[oldOwner].eliminated = true;
      }
      eliminated = true;
      state.war.stats.eliminatedMinor += 1;
      // 裁定 4：若小邦有真心庇護之宗主，觸發宗主立即重決
      var ms = world.truth.minorStates[oldOwner];
      if (ms && ms.protectorId && ms.protectorSincere && state.countries[ms.protectorId] && !state.countries[ms.protectorId].eliminated && ms.protectorId !== attackerCid) {
        U.pushTrigger(state, ms.protectorId, ctx.T.TRIGGER_TYPES.WAR_DECLARED_ON_SELF, 'MINOR_' + oldOwner, ctx.settledYear, ctx.settledMonth, 'A');
      }
    } else {
      var defCd = state.countries[oldOwner];
      var remNodes = U.ownedNodes(state, oldOwner);
      if (remNodes.length === 0) {
        eliminated = true;
        if (defCd) {
          defCd.eliminated = true;
          defCd.eliminatedAtAbsMonth = ctx.settledAbsMonth;
          defCd.troops = 0;
        }
        cleanupEliminatedCountry(ctx, oldOwner);
        state.war.stats.eliminatedMajor += 1;
        if (ctx.settledYear === 1 && state.war.firstYearIds && state.war.firstYearIds.indexOf(oldOwner) !== -1) {
          state.war.stats.firstYearEliminated += 1;
        }
        if (oldOwner === ctx.playerCountryId) { state.war.playerFallen = true; }
      } else {
        if (defCd) {
          var prevDefPop = defCd.population;
          Ec.recomputeCountryFromNodes(state, oldOwner, ctx.T);
          Ec.recordLedger(state, oldOwner, ctx.playerCountryId, 'population', defCd.population - prevDefPop, '失陷城邑人口流失');
          var oLoss = Math.min(defCd.publicOrder, W.CONQUEST_ORDER_LOSS + (wasCapital ? 8 : (wasGate ? 4 : 0)));
          defCd.publicOrder -= oLoss;
          Ec.recordLedger(state, oldOwner, ctx.playerCountryId, 'publicOrder', -oLoss, wasCapital ? '國都陷落人心震動' : '城邑陷落民心受挫');
          var mLoss = Math.min(defCd.morale, W.CONQUEST_MORALE_LOSS + (wasCapital ? 6 : 0));
          defCd.morale -= mLoss;
          Ec.recordLedger(state, oldOwner, ctx.playerCountryId, 'morale', -mLoss, wasCapital ? '國都陷落士氣大挫' : '失城士氣受損');
        }
        // 國都陷落：遷都至剩餘最大連通區塊中防禦最高節點
        if (wasCapital) {
          var block = Game.War._routes.largestBlock(world, remNodes);
          var pickPool = block.length > 0 ? block : remNodes;
          pickPool.sort(function (a, b) {
            var da = state.war.nodeDefenses[a] || 1;
            var db = state.war.nodeDefenses[b] || 1;
            return db !== da ? (db - da) : U.compareIds(a, b);
          });
          relocatedCapitalId = pickPool[0];
          state.nodeTypes[relocatedCapitalId] = '都';
          stripFiefFromCountry(state, oldOwner, relocatedCapitalId);
          if (ctx.travelCache && ctx.travelCache.capitalNodeByCountry) {
            ctx.travelCache.capitalNodeByCountry[oldOwner] = relocatedCapitalId;
          }
          if (state.dynamicCountries && state.dynamicCountries[oldOwner]) {
            state.dynamicCountries[oldOwner].capitalNodeId = relocatedCapitalId;
          }
          // 國都陷落遷都後，令原以舊國都為回師目的地之己方軍隊改道新國都或最近己城
          if (Game.War._armyRecall && state.war && Array.isArray(state.war.armies)) {
            state.war.armies.forEach(function (ar) {
              if (ar.ownerCountryId === oldOwner && ar.status === 'returning' && ar.destinationNodeId === nodeId) {
                Game.War._armyRecall.setArmyReturning(world, state, ar, ctx.settledMonth, ctx.B, ctx.T, W);
              }
            });
          }
        }
      }
    }

    state.war.stats.captures += 1;

    // 3. 發出 CITY_CAPTURED 真相事件（重大與否依是否國都／關隘／涉及玩家決定，控制快轉節奏）
    var involvesPlayer = attackerCid === ctx.playerCountryId || oldOwner === ctx.playerCountryId;
    var sev = (wasCapital || involvesPlayer) ? 3 : (isOldMinor ? 1 : 2);
    var capEv = U.makeEvent(ctx, {
      type: ctx.T.EVENT_TYPES.CITY_CAPTURED,
      year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
      countryId: attackerCid, secondaryCountryId: oldOwner, nodeId: nodeId, severity: sev,
      cause: [atkName + '國攻克' + oldName + (isOldMinor ? '（小邦）' : '國') + '城邑'],
      truthData: {
        attackerId: attackerCid, defenderId: oldOwner, wasCapital: wasCapital, wasGate: wasGate,
        relocatedCapitalId: relocatedCapitalId, eliminated: eliminated, isMinor: isOldMinor
      },
      extraPublicData: {
        attackerId: attackerCid, attackerName: atkName, defenderId: oldOwner, defenderName: oldName,
        wasCapital: wasCapital, relocatedCapitalId: relocatedCapitalId,
        relocatedCapitalName: relocatedCapitalId && ctx.travelCache.nodeById[relocatedCapitalId] ? ctx.travelCache.nodeById[relocatedCapitalId].name : null
      }
    });

    // 4. 若主要國滅亡，補發 COUNTRY_ELIMINATED 事件
    if (eliminated && !isOldMinor) {
      U.makeEvent(ctx, {
        type: ctx.T.EVENT_TYPES.COUNTRY_ELIMINATED,
        year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
        countryId: oldOwner, secondaryCountryId: attackerCid, nodeId: nodeId, severity: 3,
        cause: [oldName + '國失去最後城邑，社稷傾覆'],
        truthData: { conquerorId: attackerCid },
        extraPublicData: { conquerorId: attackerCid, conquerorName: atkName }
      });
    }

    return { event: capEv, wasCapital: wasCapital, relocatedCapitalId: relocatedCapitalId, eliminated: eliminated, lootResult: lootResult };
  }

  Game.War._conquest = {
    captureNode: captureNode,
    cleanupEliminatedCountry: cleanupEliminatedCountry
  };
})(window.Game);
