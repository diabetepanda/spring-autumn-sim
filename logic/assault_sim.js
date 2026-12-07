/**
 * logic/assault_sim.js
 * 從 assault_estimate.js 拆出（4A+++b 拆檔）：單次攻城／野戰模擬與公開資訊武將推估輔助。
 * 嚴格只讀玩家認知資料與公開常數，不修改狀態、不消耗主亂數、不接觸 DOM。
 */
(function (Game) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function r2(x) { return Math.round(x * 100) / 100; }

  /** 僅依武將公開資訊（公開形象與已核實奏報戰績）推導能力抽樣分布 [lo, hi]，絕不讀隱藏數值 */
  function estimateGeneralAbilityRangeFromPublic(pubMin, c2) {
    var map = c2.ESTIMATE_GEN_IMAGE_ABILITY_RANGE || {};
    var defRange = c2.ESTIMATE_GEN_DEFAULT_ABILITY_RANGE || [30, 75];
    var pair = (pubMin && map[pubMin.publicImage]) ? map[pubMin.publicImage] : defRange;
    var lo = pair[0];
    var hi = pair[1];
    if (pubMin && pubMin.reportStats) {
      var verified = (pubMin.reportStats.correct || 0) + (pubMin.reportStats.wrong || 0);
      var minVer = c2.ESTIMATE_GEN_RECORD_MIN_VERIFIED || 3;
      if (verified >= minVer) {
        var acc = pubMin.reportStats.correct / verified;
        var shift = Math.round((acc - 0.5) * 2 * (c2.ESTIMATE_GEN_RECORD_SHIFT_MAX || 6));
        lo = clamp(lo + shift, 15, 92);
        hi = clamp(hi + shift, lo + 4, 95);
      }
    }
    return { lo: lo, hi: hi, mean: Math.round((lo + hi) * 0.5) };
  }

  function estimateGeneralAbilityFromPublic(pubMin, c2) {
    return estimateGeneralAbilityRangeFromPublic(pubMin, c2).mean;
  }

  function perceivedNodeWeightShare(pMap, targetNode, W) {
    if (!targetNode || !targetNode.isMajor) { return 1.0; }
    var weights = W.GARRISON_WEIGHT_BY_TYPE;
    var ownWeight = weights[targetNode.type] || weights['邑'];
    var total = 0;
    var i;
    for (i = 0; i < (pMap.nodes || []).length; i += 1) {
      var nd = pMap.nodes[i];
      if (nd.owner === targetNode.owner) {
        total += (weights[nd.type] || weights['邑']);
      }
    }
    return total > 0 ? ownWeight / total : 1.0;
  }

  /** 單次蒙地卡羅攻城模擬：嚴格沿用 war_combat.js 與 war_armies.js 公式，對未知量改採分布抽樣 */
  function simulateOneRun(simInput, runRng, B, T, W, c2) {
    if (simInput.hasIntermediateHostile) { return false; }
    var Combat = Game.War._combat;
    var Routes = Game.War._routes;
    var Cal = Game.Turn._calendar;

    var curNodeId = simInput.originNodeId;
    var route = simInput.routePath.slice(1);
    var edgePos = null;
    var lastTerrain = '平原';
    var simTroops = simInput.dispatchCount;
    var moraleNoise = c2.ESTIMATE_ATTACKER_MORALE_NOISE || 4;
    var simMorale = clamp(simInput.attackerMorale + runRng.float(-moraleNoise, moraleNoise), 20, 100);
    var simSupply = W.ARMY_INIT_SUPPLY_MONTHS;
    var simFood = simInput.playerFoodBook;
    var simGarrison = simInput.garrisonEst;
    var simProgress = 0;
    var simYear = simInput.startYear;
    var simMonth = simInput.startMonth;
    var fieldDone = false;

    var abRange = simInput.abilityRange || { lo: 30, hi: 75 };
    var simAbility = clamp(runRng.float(abRange.lo, abRange.hi), 15, 95);
    var simDefMorale = clamp(
      W.INIT_MORALE + runRng.float(-c2.ESTIMATE_DEF_MORALE_UNCERT, c2.ESTIMATE_DEF_MORALE_UNCERT),
      40, 95
    );
    if (simInput.ageMonths > 0) {
      var gNoise = Math.min(c2.ESTIMATE_AGE_GARRISON_NOISE_CAP, simInput.ageMonths * c2.ESTIMATE_AGE_GARRISON_NOISE_PER_MONTH);
      simGarrison = Math.max(50, Math.round(simGarrison * (1 + runRng.float(-gNoise, gNoise))));
    }

    var mIdx;
    for (mIdx = 0; mIdx < c2.ESTIMATE_MAX_SIM_MONTHS; mIdx += 1) {
      var flags = Cal.getMonthFlags(simMonth, B, T);
      var mMult = Routes.monthMult(simMonth, B, T, W);

      var foodNeed = Math.round(simTroops / 1000 * W.ARMY_FIELD_FOOD_PER_1K);
      var distHome = simInput.ownNodeIds.length > 0
        ? Routes.minBaseDistance(simInput.world, curNodeId, simInput.ownNodeIds, B)
        : Infinity;
      if (distHome <= W.SUPPLY_RANGE_MONTHS && simFood >= foodNeed) {
        simFood = Math.max(0, simFood - foodNeed);
        simSupply = W.ARMY_INIT_SUPPLY_MONTHS;
      } else {
        simSupply = Math.max(0, r2(simSupply - W.OUT_OF_SUPPLY_DECAY_PER_MONTH));
        if (simSupply <= 0) {
          var attr = Math.max(1, Math.round(simTroops * W.OUT_OF_SUPPLY_ATTRITION_RATE));
          simTroops = Math.max(0, simTroops - attr);
          simMorale = clamp(simMorale - W.OUT_OF_SUPPLY_MORALE_LOSS, 0, 100);
        }
      }
      if (simTroops < W.ARMY_ROUT_MIN_TROOPS) { return false; }

      if (curNodeId !== simInput.targetNodeId && (edgePos || route.length > 0)) {
        var budget = 1 / mMult;
        var steps = 0;
        while (budget > 1e-6 && steps < W.MAX_EDGE_STEPS_PER_MONTH) {
          if (!edgePos) {
            if (route.length === 0) { break; }
            var nextId = route[0];
            var eb = Routes.edgeBetween(simInput.world, curNodeId, nextId, B);
            if (!eb) { route = []; break; }
            edgePos = { toNodeId: nextId, terrain: eb.edge.terrain, progress: 0, base: eb.base };
          }
          var need = edgePos.base * (1 - edgePos.progress);
          if (budget >= need - 1e-6) {
            budget -= need;
            curNodeId = edgePos.toNodeId;
            lastTerrain = edgePos.terrain;
            edgePos = null;
            if (route.length > 0 && route[0] === curNodeId) { route.shift(); }
            steps += 1;
            if (curNodeId === simInput.targetNodeId) { break; }
          } else {
            edgePos.progress = r2(edgePos.progress + budget / edgePos.base);
            budget = 0;
          }
        }
      }

      if (curNodeId === simInput.targetNodeId && !edgePos) {
        if (!fieldDone && simInput.knownEnemyArmyEst > 0) {
          fieldDone = true;
          var fr = Combat.resolveField(
            { troops: simTroops, ability: simAbility, morale: simMorale, supply: simSupply },
            { troops: simInput.knownEnemyArmyEst, ability: W.DEFAULT_GARRISON_ABILITY, morale: simDefMorale, supply: W.ARMY_INIT_SUPPLY_MONTHS },
            lastTerrain, flags, runRng, W
          );
          simTroops = Math.max(0, simTroops - fr.atkLoss);
          simMorale = clamp(simMorale + fr.atkMoraleDelta, 0, 100);
          if (!fr.atkWins || simTroops < W.ARMY_ROUT_MIN_TROOPS) { return false; }
        }
        var sr = Combat.resolveSiegeMonth(
          [{ troops: simTroops, ability: simAbility, morale: simMorale, supply: simSupply }],
          simGarrison, simDefMorale, simInput.fortEst, flags, runRng, W
        );
        simTroops = Math.max(0, simTroops - sr.atkLoss);
        simGarrison = Math.max(0, simGarrison - sr.defLoss * simInput.weightShare);
        simProgress = r2(simProgress + sr.progressDelta);
        if (simTroops < W.ARMY_ROUT_MIN_TROOPS) { return false; }
        if (simProgress >= 100 || simGarrison < W.ARMY_ROUT_MIN_TROOPS) { return true; }
      }

      var nxt = Cal.nextYearMonth(simYear, simMonth, B);
      simYear = nxt.year;
      simMonth = nxt.month;
    }
    return false;
  }

  Game.Exp4app._assaultSim = {
    estimateGeneralAbilityRangeFromPublic: estimateGeneralAbilityRangeFromPublic,
    estimateGeneralAbilityFromPublic: estimateGeneralAbilityFromPublic,
    perceivedNodeWeightShare: perceivedNodeWeightShare,
    simulateOneRun: simulateOneRun
  };
})(window.Game);
