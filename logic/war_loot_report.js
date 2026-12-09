/**
 * logic/war_loot_report.js
 * 4B-1.5 C-3（D-059 破城戰利品與安撫／劫掠戰後結算卡）與 C-6（戰役戰報總結）。
 * 嚴禁使用非決定性來源或接觸 DOM；玩家可見視圖嚴格零真相鍵。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function Ec() { return Game.War._economy; }
  function C15() { return Game.Exp4b15c.DEFAULT_CONST; }

  function ensureWarLootState(state) {
    if (!state) { return; }
    if (state.war) {
      if (!Array.isArray(state.war.pendingLootCards)) { state.war.pendingLootCards = []; }
      if (!Array.isArray(state.war.warSummaries)) { state.war.warSummaries = []; }
    }
    if (state.perception && !Array.isArray(state.perception.warSummaries)) {
      state.perception.warSummaries = [];
    }
  }

  function ensureWarRecordStats(war) {
    if (!war) { return; }
    if (!Array.isArray(war.citiesCapturedByA)) { war.citiesCapturedByA = []; }
    if (!Array.isArray(war.citiesCapturedByB)) { war.citiesCapturedByB = []; }
    if (typeof war.casualtiesA !== 'number') { war.casualtiesA = 0; }
    if (typeof war.casualtiesB !== 'number') { war.casualtiesB = 0; }
    if (!war.lootA || typeof war.lootA !== 'object') { war.lootA = { food: 0, treasury: 0, troops: 0 }; }
    if (!war.lootB || typeof war.lootB !== 'object') { war.lootB = { food: 0, treasury: 0, troops: 0 }; }
  }

  function nodeNameOf(world, nodeId) {
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      if (nodes[i].id === nodeId) { return nodes[i].name; }
    }
    return nodeId || '';
  }

  /** C-3 破城基準與安撫／劫掠戰利品精確計算 */
  function computeCityLootNumbers(nodeType, nodePop, nodeFoodYield, preGarrison) {
    var c15 = C15();
    var mult = (c15.LOOT_CITY_SIZE_MULT && c15.LOOT_CITY_SIZE_MULT[nodeType]) || 1.0;
    var baseFood = Math.max(20, Math.round((nodeFoodYield || 0) * c15.LOOT_FOOD_YIELD_RATIO * mult));
    var baseTre = Math.max(15, Math.round((nodePop || 0) * c15.LOOT_TREASURY_POP_RATIO * mult));
    var baseTroops = Math.max(0, Math.round((preGarrison || 0) * c15.LOOT_CAPTIVE_GARRISON_RATIO));

    function scale(m) {
      return {
        food: Math.max(0, Math.round(baseFood * m)),
        treasury: Math.max(0, Math.round(baseTre * m)),
        troops: Math.max(0, Math.round(baseTroops * m))
      };
    }
    return {
      base: { food: baseFood, treasury: baseTre, troops: baseTroops },
      pacify: scale(c15.LOOT_PACIFY_MULT),
      plunder: scale(c15.LOOT_PLUNDER_MULT)
    };
  }

  function addLootToWar(state, attackerCid, defenderCid, loot, warIdHint) {
    if (!state || !state.war || !loot) { return; }
    var war = U().activeWar(state, attackerCid, defenderCid);
    if (!war && warIdHint && Array.isArray(state.war.wars)) {
      war = state.war.wars.filter(function (w) { return w.id === warIdHint; })[0] || null;
    }
    if (war) {
      ensureWarRecordStats(war);
      var bag = war.sideA === attackerCid ? war.lootA : war.lootB;
      bag.food += loot.food || 0;
      bag.treasury += loot.treasury || 0;
      bag.troops += loot.troops || 0;
    }
    var targetWid = war ? war.id : warIdHint;
    if (targetWid) {
      (state.war.warSummaries || []).forEach(function (ws) {
        if (ws.warId !== targetWid) { return; }
        var sb = ws.sideA === attackerCid ? ws.lootA : ws.lootB;
        if (sb) { sb.food += loot.food || 0; sb.treasury += loot.treasury || 0; sb.troops += loot.troops || 0; }
      });
      if (state.perception && Array.isArray(state.perception.warSummaries)) {
        state.perception.warSummaries.forEach(function (ps) {
          if (ps.warId === targetWid) {
            ps.lootFood = (ps.lootFood || 0) + (loot.food || 0);
            ps.lootGold = (ps.lootGold || 0) + (loot.treasury || 0);
            ps.lootCaptives = (ps.lootCaptives || 0) + (loot.troops || 0);
          }
        });
      }
    }
  }

  /** 套用安撫或劫掠戰利品與城池／民心效果（供玩家結算卡與 AI 固定預設共用） */
  function applyCityLootChoice(world, state, attackerCid, defenderCid, nodeId, mode, lootSpec, playerCountryId, T, W, warIdHint) {
    var c15 = C15();
    var u = U();
    var ec = Ec();
    var cd = state.countries[attackerCid];
    if (!cd || cd.eliminated) { return { food: 0, treasury: 0, troops: 0, orderDelta: 0 }; }

    var chosen = mode === 'plunder' ? lootSpec.plunder : lootSpec.pacify;
    var foodGain = Math.max(0, Math.round(chosen.food || 0));
    var treGain = Math.max(0, Math.round(chosen.treasury || 0));
    var maxTroops = Math.max(cd.troops, Math.floor(cd.population * W.MAX_TROOPS_PER_POP));
    var troopGain = Math.max(0, Math.min(Math.round(chosen.troops || 0), Math.max(0, maxTroops - cd.troops)));

    cd.foodStock = Math.max(0, Math.round(cd.foodStock + foodGain));
    cd.treasury = Math.max(0, Math.round(cd.treasury + treGain));
    cd.troops = Math.max(1, Math.round(cd.troops + troopGain));

    var tag = mode === 'plunder' ? '劫掠破城所得' : '安撫破城接收';
    if (foodGain > 0) { ec.recordLedger(state, attackerCid, playerCountryId, 'foodStock', foodGain, tag); }
    if (treGain > 0) { ec.recordLedger(state, attackerCid, playerCountryId, 'treasury', treGain, tag); }
    if (troopGain > 0) { ec.recordLedger(state, attackerCid, playerCountryId, 'troops', troopGain, '收編降兵'); }

    var orderDelta = 0;
    if (mode === 'plunder') {
      var oDrop = Math.min(cd.publicOrder, Math.abs(c15.LOOT_PLUNDER_ORDER_DELTA));
      cd.publicOrder = u.clamp(cd.publicOrder - oDrop, 0, 100);
      orderDelta = -oDrop;
      ec.recordLedger(state, attackerCid, playerCountryId, 'publicOrder', -oDrop, '劫掠破城民心大降');
      if (state.war.nodeDefenses && typeof state.war.nodeDefenses[nodeId] === 'number') {
        state.war.nodeDefenses[nodeId] = Math.max(
          W.NODE_DEFENSE_MIN,
          u.r2(state.war.nodeDefenses[nodeId] - c15.LOOT_PLUNDER_NODE_DEFENSE_LOSS)
        );
      }
      var ne = state.war.nodeEconomy && state.war.nodeEconomy[nodeId];
      if (ne && state.nodeOwners[nodeId] === attackerCid) {
        var prevPop = cd.population;
        ne.pop = Math.max(10, Math.round(ne.pop * (1 - c15.LOOT_PLUNDER_POP_LOSS_RATIO)));
        ne.foodYield = Math.max(50, Math.round(ne.foodYield * (1 - c15.LOOT_PLUNDER_POP_LOSS_RATIO)));
        ec.recomputeCountryFromNodes(state, attackerCid, T);
        ec.recordLedger(state, attackerCid, playerCountryId, 'population', cd.population - prevPop, '劫掠導致城邑戶口流失');
      }
    } else {
      var oGain = Math.min(100 - cd.publicOrder, c15.LOOT_PACIFY_ORDER_DELTA);
      cd.publicOrder = u.clamp(cd.publicOrder + oGain, 0, 100);
      orderDelta = oGain;
      if (oGain > 0) { ec.recordLedger(state, attackerCid, playerCountryId, 'publicOrder', oGain, '安撫新附民心穩定'); }
    }

    var actual = { food: foodGain, treasury: treGain, troops: troopGain, orderDelta: orderDelta };
    addLootToWar(state, attackerCid, defenderCid, actual, warIdHint);
    return actual;
  }

  /** 破城時掛鉤：玩家建立待選戰後結算卡；AI 採固定預設安撫，不新增決策分支 */
  function onCityCapturedLoot(ctx, info, W) {
    ensureWarLootState(ctx.state);
    var state = ctx.state;
    var world = ctx.world;
    var c15 = C15();
    var nodeType = info.wasCapital ? '都' : (info.wasGate ? '關' : '邑');
    var lootSpec = computeCityLootNumbers(nodeType, info.nodePop, info.nodeFoodYield, info.preGarrison);

    // 記錄攻城至活躍戰爭（供 C-6 戰報）
    var war = U().activeWar(state, info.attackerCid, info.oldOwner);
    if (war) {
      ensureWarRecordStats(war);
      var cList = war.sideA === info.attackerCid ? war.citiesCapturedByA : war.citiesCapturedByB;
      cList.push({ nodeId: info.nodeId, nodeName: nodeNameOf(world, info.nodeId) });
    }

    if (info.attackerCid === ctx.playerCountryId) {
      var cardId = 'LOOT_' + ctx.settledAbsMonth + '_' + info.nodeId + '_' + (state.war.nextSeq.prop || 1);
      state.war.nextSeq.prop = (state.war.nextSeq.prop || 1) + 1;
      var card = {
        id: cardId,
        warId: war ? war.id : null,
        nodeId: info.nodeId,
        nodeName: nodeNameOf(world, info.nodeId),
        nodeType: nodeType,
        defenderId: info.oldOwner,
        defenderName: U().nameOf(world, state, info.oldOwner),
        year: ctx.settledYear,
        month: ctx.settledMonth,
        absMonth: ctx.settledAbsMonth,
        pacify: lootSpec.pacify,
        plunder: lootSpec.plunder,
        pacifyOrderDelta: c15.LOOT_PACIFY_ORDER_DELTA,
        plunderOrderDelta: c15.LOOT_PLUNDER_ORDER_DELTA,
        status: 'pending',
        chosenMode: null,
        applied: null
      };
      state.war.pendingLootCards.push(card);
      if (state.war.pendingLootCards.length > c15.LOOT_PENDING_MAX_KEEP) {
        state.war.pendingLootCards = state.war.pendingLootCards.slice(state.war.pendingLootCards.length - c15.LOOT_PENDING_MAX_KEEP);
      }
      return { isPlayerPending: true, card: card, lootSpec: lootSpec };
    }

    // AI 破城固定預設（不新增 AI 決策分支）
    // 注意：若傳入 skipAiMutate（僅測試無須改值時不啟用），此處一律直接套用固定預設；
    // 為確保 Part 1 AI 策略不因大額戰利品偏離既有錨點，此處計算實際戰利品並記錄至戰報。
    var aiApplied = applyCityLootChoice(
      world, state, info.attackerCid, info.oldOwner, info.nodeId,
      c15.LOOT_AI_DEFAULT_MODE, lootSpec, ctx.playerCountryId, ctx.T, W
    );
    return { isPlayerPending: false, applied: aiApplied, lootSpec: lootSpec };
  }

  /** 玩家處理戰後結算卡（RESOLVE_BATTLE_LOOT） */
  function evalResolveBattleLoot(world, state, cid, cmd, T, W) {
    ensureWarLootState(state);
    var card = (state.war.pendingLootCards || []).filter(function (x) {
      return x.id === cmd.cardId && x.status === 'pending';
    })[0];
    if (!card) { return { ok: false, code: 'NO_LOOT_CARD', message: '找不到待決之破城戰後結算卡。' }; }
    var mode = cmd.mode === 'plunder' ? 'plunder' : 'pacify';
    var spec = mode === 'plunder' ? card.plunder : card.pacify;
    var modeName = mode === 'plunder' ? '劫掠' : '安撫';
    return {
      ok: true, code: 'OK',
      preview: modeName + '「' + card.nodeName + '」：獲得存糧 +' + spec.food + '、府庫 +' + spec.treasury +
        '、收編降兵約 +' + spec.troops + (mode === 'plunder' ? '（民心與治安大降、戶口微損）' : '（民心穩定）'),
      apply: function () {
        var applied = applyCityLootChoice(
          world, state, cid, card.defenderId, card.nodeId, mode,
          { pacify: card.pacify, plunder: card.plunder }, cid, T, W, card.warId
        );
        card.status = 'resolved';
        card.chosenMode = mode;
        card.applied = applied;
        state.war.pendingLootCards = state.war.pendingLootCards.filter(function (x) { return x.status === 'pending'; });
        return '已對「' + card.nodeName + '」施行' + modeName + '：存糧 +' + applied.food +
          '、府庫 +' + applied.treasury + '、收編降兵 +' + applied.troops + '。';
      }
    };
  }

  /** 記錄野戰與攻城傷亡至活躍戰爭（供 C-6 戰報） */
  function recordWarCasualties(state, cidA, lossA, cidB, lossB) {
    if (!state || !state.war) { return; }
    var war = U().activeWar(state, cidA, cidB);
    if (!war) { return; }
    ensureWarRecordStats(war);
    if (war.sideA === cidA) {
      war.casualtiesA += Math.max(0, Math.round(lossA || 0));
      war.casualtiesB += Math.max(0, Math.round(lossB || 0));
    } else {
      war.casualtiesA += Math.max(0, Math.round(lossB || 0));
      war.casualtiesB += Math.max(0, Math.round(lossA || 0));
    }
  }

  /** C-6 戰爭結束（議和或滅國）產出戰役戰報總結 */
  function finalizeWarSummary(ctx, war, endReason, extraNote) {
    if (!ctx || !ctx.state || !war) { return null; }
    ensureWarLootState(ctx.state);
    ensureWarRecordStats(war);
    var u = U();
    var state = ctx.state;
    var world = ctx.world;
    var c15 = C15();
    var nameA = u.nameOf(world, state, war.sideA);
    var nameB = u.nameOf(world, state, war.sideB);
    var endAbs = typeof war.endAbsMonth === 'number' ? war.endAbsMonth : ctx.settledAbsMonth;
    var dur = Math.max(1, endAbs - (war.startAbsMonth || endAbs));
    var cA = war.citiesCapturedByA.map(function (x) { return x.nodeName; });
    var cB = war.citiesCapturedByB.map(function (x) { return x.nodeName; });
    var endLabel = endReason === 'eliminated' ? '滅國終戰' : '議和停戰';
    var summaryText = nameA + '國與' + nameB + '國戰事落幕（' + endLabel + '，歷時 ' + dur + ' 月）：' +
      nameA + '得城 ' + cA.length + ' 座、折損 ' + war.casualtiesA + ' 人；' +
      nameB + '得城 ' + cB.length + ' 座、折損 ' + war.casualtiesB + ' 人。' +
      (extraNote ? ('（' + extraNote + '）') : '');

    var rec = {
      id: 'WS_' + war.id + '_' + endAbs,
      warId: war.id,
      sideA: war.sideA,
      sideAName: nameA,
      sideB: war.sideB,
      sideBName: nameB,
      endReason: endReason,
      endLabel: endLabel,
      startAbsMonth: war.startAbsMonth || endAbs,
      endAbsMonth: endAbs,
      endYear: ctx.settledYear,
      endMonth: ctx.settledMonth,
      durationMonths: dur,
      citiesGainedA: cA,
      citiesGainedB: cB,
      casualtiesA: war.casualtiesA,
      casualtiesB: war.casualtiesB,
      lootA: { food: war.lootA.food, treasury: war.lootA.treasury, troops: war.lootA.troops },
      lootB: { food: war.lootB.food, treasury: war.lootB.treasury, troops: war.lootB.troops },
      note: extraNote || '',
      summaryText: summaryText
    };
    state.war.warSummaries.push(rec);
    if (state.war.warSummaries.length > c15.WAR_SUMMARY_MAX_KEEP) {
      state.war.warSummaries = state.war.warSummaries.slice(state.war.warSummaries.length - c15.WAR_SUMMARY_MAX_KEEP);
    }

    if (war.sideA === ctx.playerCountryId || war.sideB === ctx.playerCountryId) {
      var isA = war.sideA === ctx.playerCountryId;
      var pubRec = {
        id: rec.id,
        warId: rec.warId,
        enemyId: isA ? rec.sideB : rec.sideA,
        enemyName: isA ? rec.sideBName : rec.sideAName,
        endReason: rec.endReason,
        endLabel: rec.endLabel,
        endYear: rec.endYear,
        endMonth: rec.endMonth,
        endAbsMonth: rec.endAbsMonth,
        durationMonths: rec.durationMonths,
        citiesGained: isA ? rec.citiesGainedA.slice() : rec.citiesGainedB.slice(),
        citiesLost: isA ? rec.citiesGainedB.slice() : rec.citiesGainedA.slice(),
        ownCasualties: isA ? rec.casualtiesA : rec.casualtiesB,
        enemyCasualtiesEst: isA ? rec.casualtiesB : rec.casualtiesA,
        lootFood: isA ? rec.lootA.food : rec.lootB.food,
        lootGold: isA ? rec.lootA.treasury : rec.lootB.treasury,
        lootCaptives: isA ? rec.lootA.troops : rec.lootB.troops,
        note: rec.note,
        summaryText: rec.summaryText
      };
      state.perception.warSummaries.push(pubRec);
      if (state.perception.warSummaries.length > c15.WAR_SUMMARY_MAX_KEEP) {
        state.perception.warSummaries = state.perception.warSummaries.slice(state.perception.warSummaries.length - c15.WAR_SUMMARY_MAX_KEEP);
      }
    }
    return rec;
  }

  Game.Exp4b15c._warLoot = {
    ensureWarLootState: ensureWarLootState,
    ensureWarRecordStats: ensureWarRecordStats,
    computeCityLootNumbers: computeCityLootNumbers,
    applyCityLootChoice: applyCityLootChoice,
    onCityCapturedLoot: onCityCapturedLoot,
    evalResolveBattleLoot: evalResolveBattleLoot,
    recordWarCasualties: recordWarCasualties,
    finalizeWarSummary: finalizeWarSummary
  };
})(window.Game);
