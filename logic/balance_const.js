/**
 * logic/balance_const.js
 * 可玩性檢查專用常數表（Game.Balance.DEFAULT_CONST），完全對應 PLAYABILITY_CHECK.md 第 7 節。
 * 本檔只包含純資料常數，並以深凍結防止任何程式意外修改。
 * 呼叫端（世界生成器或測試頁）須明確將常數表傳入 Game.Balance.check(world, CONST)。
 */
(function (Game) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }
    var keys = Object.keys(obj);
    var i;
    for (i = 0; i < keys.length; i += 1) {
      deepFreeze(obj[keys[i]]);
    }
    return Object.freeze(obj);
  }

  var DEFAULT_CONST = {
    // 時間（第二階段必須沿用）
    MONTHS_PER_YEAR: 12,
    START_MONTH: 3,
    HARVEST_MONTH: 9,
    WINTER_MONTHS: [11, 12, 1],

    // 行軍
    TERRAIN_COEF: {
      平原: 1.0,
      丘陵: 1.4,
      山地: 2.0,
      河川: 1.6,
      關隘: 2.5
    },
    SEASON_COEF: {
      春: 1.0,
      夏: 1.2,
      秋: 1.0,
      冬: 1.8
    },
    REF_SEASON: '春',
    FORD_PENALTY: 0.5,
    THREAT_REACH_MONTHS: 3,
    ALLY_REACH_MONTHS: 4,

    // 兵力
    MIN_COMMIT_RATE: 0.35,
    RESERVE_RATE: 0.30,
    ALLY_CONTRIB_RATE: 0.40,
    POTENTIAL_ALLY_RATE: 0.40,
    TERRAIN_DEFENSE_BONUS: 0.6,
    COMBINED_DISCOUNT: 0.7,

    // 單國檢查
    THREAT_RATIO_MAX: 2.5,
    COMBINED_THREAT_MAX: 3.5,
    THREAT_WARN_RATIO: 1.2,
    FOOD_PER_CAPITA: 1,
    FOOD_BUFFER_MONTHS: 0.5,
    ANNUAL_FOOD_MIN: 0.9,
    FOOD_SURPLUS_MIN: 1.25,
    FOOD_TIGHT_MAX: 1.0,
    MIN_PATHS: 1,
    MIN_PATHS_WEDGE: 2,
    MIN_INTERACTIONS: 2,
    MIN_DISADV_STRONG: 2,
    BALANCE_BAND_BY_TIER: {
      1: [-2, 2],
      2: [-2, 3],
      3: [-3, 3],
      4: [-4, 2],
      5: [-5, 1]
    },
    BALANCE_BAND_WEDGE: [-6, 1],

    // 級別界線（檢查器內不得寫 tier 數字）
    STRONG_TIER_MAX: 2,
    WEAK_TIER_MIN: 4,
    MINOR_TIER_MIN: 5,
    WEDGE_STRONG_NEIGHBORS_MIN: 2,

    // 活路
    MIN_RECRUITABLE: 1,
    ANNEX_RATIO: 2.0,
    FORTRESS_MIN: 0.5,
    FORTRESS_HOLD_RATIO: 0.6,
    MUTUAL_DETER_RATIO: 1.5,

    // 優劣勢
    POP_ADV_RATIO: 1.2,
    TROOP_ADV_RATIO: 1.2,
    RISK_SEVERE: 3,
    CROWDED_MIN: 5,
    W: {
      A1: 1, A2: 1, A3: 2, A4: 1, A5: 1, A6: 1, A7: 2,
      D1: 2, D2: 1, D3: 1, D4: 2, D5: 1, D6: 2, D7: 1
    },

    // 世界層級
    MAJOR_COUNT_MIN: 15,
    MAJOR_COUNT_MAX: 25,
    TIER_COUNT_RANGE: {
      1: [1, 2],
      2: [3, 5],
      3: [4, 8],
      4: [3, 6],
      5: [2, 4]
    },
    WEDGE_MIN: 3,
    WEDGE_MAX: 4,
    HEGEMON_SHARE_MAX: 0.20,
    MIN_HOSTILE_PAIRS: 6,
    MAX_AVG_ENEMIES: 2.5,
    EXPANSIONIST_MIN: 2,
    EXPANSIONIST_MAX: 5,

    // 重生
    MAX_REGEN_ATTEMPTS: 50,
    REGEN_AVG_WARN: 10
  };

  Game.Balance.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
