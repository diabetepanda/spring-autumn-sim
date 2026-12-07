/**
 * logic/war_combat.js
 * 4A 戰鬥公式（D-032）：野戰戰力、雙方損失、士氣、將領陣亡／被俘、跨月攻城進度。
 * 戰力 = 兵力 × 將領能力係數 × 士氣係數 × 地形係數 × 補給係數 × 季節係數；
 * 擾動有界：eps = 1 ± BATTLE_RNG_BOUND（rng.fork 依年月與軍隊 id 衍生，由呼叫端傳入）。
 * 全部為純函式（不改狀態），狀態變更由 war_armies.js 套用。
 */
(function (Game) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function generalCoef(ability, W) { return W.GEN_COEF_BASE + clamp(ability, 0, 100) / 100 * W.GEN_COEF_SPAN; }
  function moraleCoef(morale, W) { return W.MORALE_COEF_BASE + clamp(morale, 0, 100) / 100 * W.MORALE_COEF_SPAN; }
  function supplyCoef(supply, W) {
    if (supply <= 0) { return W.SUPPLY_EMPTY_COEF; }
    return supply < W.SUPPLY_LOW_BELOW ? W.SUPPLY_LOW_COEF : 1;
  }
  function seasonCoef(flags, isAttacker, W) {
    var c = W.BATTLE_SEASON_COEF[flags.season];
    return (isAttacker && flags.isRainy) ? c * W.BATTLE_RAINY_ATTACK_COEF : c;
  }

  /** 單方戰力（terrainCoef 由呼叫端依攻守查表傳入） */
  function power(side, terrainCoef, flags, isAttacker, W) {
    return side.troops * generalCoef(side.ability, W) * moraleCoef(side.morale, W) *
      terrainCoef * supplyCoef(side.supply, W) * seasonCoef(flags, isAttacker, W);
  }

  /**
   * 野戰：atk、def = { troops, ability, morale, supply }；terrain 為攻方抵達之連線地形
   * 回傳雙方損失、士氣變化與勝負（R ≥ 1 攻方勝）
   */
  function resolveField(atk, def, terrain, flags, rng, W) {
    var pAtk = power(atk, W.ATTACK_TERRAIN_COEF[terrain] || 1, flags, true, W);
    var pDef = power(def, W.DEFEND_TERRAIN_COEF[terrain] || 1, flags, false, W);
    var eps = 1 + rng.float(-W.BATTLE_RNG_BOUND, W.BATTLE_RNG_BOUND);
    var ratio = (pAtk * eps) / Math.max(1, pDef);
    var atkWins = ratio >= 1;
    var r = atkWins ? ratio : 1 / Math.max(ratio, 1e-6);
    var winLoss = clamp(W.BATTLE_BASE_LOSS / Math.pow(r, W.BATTLE_RATIO_EXP), W.BATTLE_WIN_LOSS_MIN, W.BATTLE_WIN_LOSS_MAX);
    var loseLoss = clamp(W.BATTLE_BASE_LOSS * Math.pow(r, W.BATTLE_RATIO_EXP), W.BATTLE_LOSE_LOSS_MIN, W.BATTLE_LOSE_LOSS_MAX);
    var atkRate = atkWins ? winLoss : loseLoss;
    var defRate = atkWins ? loseLoss : winLoss;
    var loseMorale = Math.round(W.BATTLE_LOSE_MORALE_BASE + W.BATTLE_LOSE_MORALE_SLOPE * (r - 1));
    return {
      pAtk: pAtk, pDef: pDef, eps: eps, ratio: ratio, r: r, atkWins: atkWins,
      atkRate: atkRate, defRate: defRate,
      atkLoss: Math.min(atk.troops, Math.round(atk.troops * atkRate)),
      defLoss: Math.min(def.troops, Math.round(def.troops * defRate)),
      atkMoraleDelta: atkWins ? W.BATTLE_WIN_MORALE_GAIN : -loseMorale,
      defMoraleDelta: atkWins ? -loseMorale : W.BATTLE_WIN_MORALE_GAIN
    };
  }

  /** 敗將命運：'dead' | 'captured' | 'safe' */
  function generalFate(loserLossRate, routed, rng, W) {
    var scale = 1 + Math.max(0, loserLossRate - W.GENERAL_LOSS_SCALE_FROM) * W.GENERAL_LOSS_SCALE_MULT * 10;
    if (routed) { scale *= 2; }
    var pDie = Math.min(0.5, W.GENERAL_DEATH_BASE_PROB * scale);
    var pCap = Math.min(0.5, W.GENERAL_CAPTURE_BASE_PROB * scale);
    var u = rng.next();
    if (u < pDie) { return 'dead'; }
    if (u < pDie + pCap) { return 'captured'; }
    return 'safe';
  }

  /**
   * 攻城單月結算：attackers = [{ troops, ability, morale, supply }]；garrison = 守軍人數
   * 守方戰力 = 守軍 × 將領係數（預設守將）× 士氣 × (節點守備 × SIEGE_DEFENSE_MULT) × 季節
   */
  function resolveSiegeMonth(attackers, garrison, defMorale, nodeDefense, flags, rng, W) {
    var pAtk = 0;
    var troopsAtk = 0;
    attackers.forEach(function (a) {
      pAtk += power(a, 1, flags, true, W);
      troopsAtk += a.troops;
    });
    var pDef = garrison * generalCoef(W.DEFAULT_GARRISON_ABILITY, W) * moraleCoef(defMorale, W) *
      (nodeDefense * W.SIEGE_DEFENSE_MULT) * seasonCoef(flags, false, W);
    var eps = 1 + rng.float(-W.BATTLE_RNG_BOUND, W.BATTLE_RNG_BOUND);
    var ratio = (pAtk * eps) / Math.max(1, pDef);
    var delta = ratio >= W.SIEGE_MIN_RATIO ? clamp(W.SIEGE_BASE_PROGRESS * ratio, W.SIEGE_PROGRESS_MIN, W.SIEGE_PROGRESS_MAX) : W.SIEGE_STALL_PROGRESS;
    var atkRate = clamp(W.SIEGE_ATK_LOSS_BASE / Math.max(0.5, Math.pow(ratio, W.SIEGE_LOSS_EXP)), W.SIEGE_ATK_LOSS_MIN, W.SIEGE_ATK_LOSS_MAX);
    var defRate = clamp(W.SIEGE_DEF_LOSS_BASE * Math.pow(Math.max(ratio, 0.01), W.SIEGE_LOSS_EXP), W.SIEGE_DEF_LOSS_MIN, W.SIEGE_DEF_LOSS_MAX);
    return {
      pAtk: pAtk, pDef: pDef, eps: eps, ratio: ratio, progressDelta: delta,
      atkRate: atkRate, defRate: defRate,
      atkLoss: Math.round(troopsAtk * atkRate), defLoss: Math.round(garrison * defRate)
    };
  }

  Game.War._combat = {
    generalCoef: generalCoef, moraleCoef: moraleCoef, supplyCoef: supplyCoef, seasonCoef: seasonCoef,
    power: power, resolveField: resolveField, generalFate: generalFate, resolveSiegeMonth: resolveSiegeMonth
  };
})(window.Game);
