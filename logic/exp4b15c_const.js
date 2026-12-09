/**
 * logic/exp4b15c_const.js
 * 4B-1.5 C 回合小修（D-057～D-061）專用常數表（Game.Exp4b15c.DEFAULT_CONST）。
 * 純資料、深凍結；嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') { return obj; }
    var ks = Object.keys(obj);
    var i;
    for (i = 0; i < ks.length; i += 1) { deepFreeze(obj[ks[i]]); }
    return Object.freeze(obj);
  }

  var DEFAULT_CONST = {
    // 1. C-1 / C-2 附條件和談常數
    PEACE_TERMS: ['WHITE_PEACE', 'CEDE_CITY', 'INDEMNITY'],
    PEACE_TERM_LABELS: {
      WHITE_PEACE: '單純停戰',
      CEDE_CITY: '割讓一城',
      INDEMNITY: '賠款求和'
    },
    PEACE_OFFER_CEDE_ACCEPT_BONUS: 0.32,
    PEACE_DEMAND_CEDE_ACCEPT_PENALTY: -0.30,
    PEACE_OFFER_INDEMNITY_ACCEPT_BONUS: 0.18,
    PEACE_DEMAND_INDEMNITY_ACCEPT_PENALTY: -0.16,
    PEACE_INDEMNITY_TREASURY_RATIO: 0.30,
    PEACE_INDEMNITY_MIN: 60,
    PEACE_INDEMNITY_MAX: 400,
    PEACE_AI_DEFEAT_TROOP_RATIO: 0.65,
    PEACE_AI_DEFEAT_CITY_CEDE_MIN_CITIES: 3,
    PEACE_AI_TO_PLAYER_COOLDOWN_MONTHS: 24,
    PEACE_PROPOSAL_EXPIRE_MONTHS: 3,

    // 2. C-3 戰後結算（破城戰利品、安撫 vs 劫掠）常數
    LOOT_CITY_SIZE_MULT: { 都: 1.5, 關: 1.15, 邑: 1.0 },
    LOOT_FOOD_YIELD_RATIO: 0.12,
    LOOT_TREASURY_POP_RATIO: 0.08,
    LOOT_CAPTIVE_GARRISON_RATIO: 0.22,
    LOOT_PACIFY_MULT: 0.65,
    LOOT_PLUNDER_MULT: 1.45,
    LOOT_PACIFY_ORDER_DELTA: 2,
    LOOT_PLUNDER_ORDER_DELTA: -12,
    LOOT_PLUNDER_NODE_DEFENSE_LOSS: 0.08,
    LOOT_PLUNDER_POP_LOSS_RATIO: 0.08,
    LOOT_AI_DEFAULT_MODE: 'pacify',
    LOOT_PENDING_MAX_KEEP: 6,

    // 3. C-4 目標導向選將適任分（0～100，純公開資訊計算）
    SUITABILITY_BASE_SCORE: 48,
    SUITABILITY_ABILITY_SCALE: 0.48,
    SUITABILITY_PRIME_AGE_MAX: 48,
    SUITABILITY_PRIME_AGE_BONUS: 4,
    SUITABILITY_OLD_AGE_MILD: 55,
    SUITABILITY_OLD_AGE_MILD_PENALTY: -8,
    SUITABILITY_OLD_AGE_HIGH: 60,
    SUITABILITY_OLD_AGE_HIGH_PENALTY: -15,
    SUITABILITY_TOO_OLD_AGE: 65,
    SUITABILITY_TOO_OLD_PENALTY: -24,
    SUITABILITY_SUSPICION_MAJOR_PENALTY: -20,
    SUITABILITY_SUSPICION_MILD_PENALTY: -6,
    SUITABILITY_HEAVY_TROOP_PCT: 25,
    SUITABILITY_HEAVY_TROOP_PENALTY: -8,
    SUITABILITY_VERY_HEAVY_TROOP_PCT: 35,
    SUITABILITY_VERY_HEAVY_TROOP_PENALTY: -14,
    SUITABILITY_GOOD_REPORT_BONUS: 5,
    SUITABILITY_BAD_REPORT_PENALTY: -8,
    SUITABILITY_LONG_MARCH_PENALTY: -6,
    SUITABILITY_LONG_MARCH_LOGISTICS_BONUS: 5,
    SUITABILITY_UNIT_BY_IMAGE: {
      驍勇武將: { label: '車騎銳師', 平原: 8, 丘陵: 4, 河川: -2, 山地: -6, 關隘: -6, siegeCity: 2 },
      深謀之士: { label: '奇正步陣', 平原: 2, 丘陵: 5, 河川: 4, 山地: 8, 關隘: 8, siegeCity: 4 },
      權重名臣: { label: '中軍正兵', 平原: 4, 丘陵: 2, 河川: 0, 山地: -2, 關隘: 2, siegeCity: 6 },
      忠直之臣: { label: '中軍正兵', 平原: 4, 丘陵: 3, 河川: 0, 山地: 0, 關隘: 2, siegeCity: 5 },
      圓滑老臣: { label: '輜重守禦', 平原: 2, 丘陵: 2, 河川: 4, 山地: 0, 關隘: 2, siegeCity: 2, logistics: true },
      幹練近臣: { label: '禁衛偏師', 平原: 2, 丘陵: 0, 河川: -4, 山地: -5, 關隘: -6, siegeCity: -2 },
      公室宗親: { label: '禁衛偏師', 平原: 2, 丘陵: 0, 河川: -4, 山地: -5, 關隘: -6, siegeCity: -2 }
    },

    // 4. C-5 官員叛心估計區間、能力評等與玩家賞賜調整
    REBEL_EST_BASE_HALF_WIDTH: 14,
    REBEL_EST_MIN_HALF_WIDTH: 4,
    REBEL_EST_MAX_HALF_WIDTH: 16,
    REBEL_EST_INV_NARROW: 5,
    REBEL_EST_INV_NARROW_CAP: 7,
    REBEL_EST_REPORT_NARROW_LOW: 2,
    REBEL_EST_REPORT_NARROW_HIGH: 4,
    REBEL_EST_SIGN_NARROW_PER: 2,
    REBEL_EST_SIGN_NARROW_CAP: 4,
    REBEL_EST_ROUND_STEP: 5,
    REBEL_EST_REFRESH_MONTHS: 3,
    ABILITY_RATING_THRESHOLDS: [
      { min: 80, label: '甲上' },
      { min: 68, label: '甲' },
      { min: 52, label: '乙' },
      { min: 36, label: '丙' },
      { min: 0, label: '丁' }
    ],

    // 5. C-6 戰役戰報
    WAR_SUMMARY_MAX_KEEP: 12
  };

  Game.Exp4b15c.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
