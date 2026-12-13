/**
 * logic/pressure_const.js
 * 4B-4「壓迫感與亂世程度」專用常數表（Game.Pressure.DEFAULT_CONST）。
 * 純資料、深凍結，不含任何邏輯或 DOM。
 */
(function (Game) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') { return obj; }
    Object.keys(obj).forEach(function (k) { deepFreeze(obj[k]); });
    return Object.freeze(obj);
  }

  var DEFAULT_CONST = {
    DIFFICULTY_LEVELS: ['peaceful', 'standard', 'chaotic'],
    DEFAULT_DIFFICULTY: 'standard',
    DIFFICULTY_LABELS: {
      peaceful: '太平',
      standard: '標準',
      chaotic: '亂世'
    },
    DIFFICULTY_DESCS: {
      peaceful: '列強尚守禮法，邊釁較稀，同時至多一國來犯。',
      standard: '群雄逐鹿有度，強鄰伺機屯兵勒索，攻守並重。',
      chaotic: '禮崩樂壞，強敵頻仍屯兵逼壓，數線告急。'
    },
    DIFFICULTY_PROFILES: {
      peaceful: {
        covetThreshold: 70,
        maxConcurrentPlayerWars: 1,
        ultimatumProbBase: 0.50,
        massingCheckIntervalMonths: 4,
        massingBaseProb: 0.14,
        massingPlayerCooldownMonths: 24,
        globalPlayerMassingCooldown: 18,
        minTroopRatio: 1.15,
        allowNearMassing: false,
        avoidPileOn: true,
        expandTroopRatioMult: 1.08
      },
      standard: {
        covetThreshold: 22,
        maxConcurrentPlayerWars: 2,
        ultimatumProbBase: 0.68,
        massingCheckIntervalMonths: 2,
        massingBaseProb: 0.86,
        massingPlayerCooldownMonths: 6,
        globalPlayerMassingCooldown: 3,
        minTroopRatio: 0.68,
        allowNearMassing: true,
        avoidPileOn: true,
        expandTroopRatioMult: 0.88
      },
      chaotic: {
        covetThreshold: 14,
        maxConcurrentPlayerWars: 3,
        ultimatumProbBase: 0.76,
        massingCheckIntervalMonths: 1,
        massingBaseProb: 0.90,
        massingPlayerCooldownMonths: 4,
        globalPlayerMassingCooldown: 1,
        minTroopRatio: 0.55,
        allowNearMassing: true,
        avoidPileOn: false,
        expandTroopRatioMult: 0.72
      }
    },

    // A1. 鄰國覬覦分數因子權重
    COVET_REACH_MAX_MONTHS: 4,
    COVET_ADJACENT_DIRECT: 22,
    COVET_ADJACENT_NEAR: 6,
    COVET_WEIGHT_WEALTH: 14,
    COVET_WEALTH_TREASURY_REF: 220,
    COVET_WEALTH_FOOD_REF: 24000,
    COVET_WEIGHT_TROOP_WEAK: 26,
    COVET_WEIGHT_BORDER_EMPTY: 22,
    COVET_BORDER_GARRISON_REF: 1400,
    COVET_FEUD_BONUS: 12,
    COVET_RECENT_WAR_BONUS: 14,
    COVET_BETRAYAL_BONUS: 20,
    COVET_GRUDGE_LOOKBACK_MONTHS: 60,
    COVET_CREDIT_REF: 75,
    COVET_WEIGHT_LOW_CREDIT: 18,
    COVET_EXPANSIONIST_BONUS: 6,
    COVET_PICK_EXP: 1.6,
    COVET_PERSONALITY_MOD: {
      雄猜好戰: 10,
      陰鷙善斷: 8,
      剛愎自用: 6,
      深沉多謀: 4,
      老成持重: -6,
      仁厚守禮: -10
    },

    // A2. 邊境屯兵預警與勒索使者
    MASSING_MIN_START_ABS_MONTH: 6,
    MASSING_MIN_MONTHS: 2,
    MASSING_MAX_MONTHS: 4,
    MASSING_MIN_TROOP_RATIO: 0.95,
    MASSING_PLAN_SEND_RATIO: 0.58,
    ULTIMATUM_WAR_SEND_RATIO: 0.45,
    MASSING_SURPRISE_WAR_RATIO: 2.0,
    MASSING_INTEL_MISS_THRESHOLD: 0.28,
    MASSING_MISS_PROB_LOW_INTEL: 0.45,
    MASSING_ERR_MIN: 0.08,
    MASSING_ERR_MAX: 0.45,
    MASSING_ROUND_UNIT: 500,
    MASSING_ABORT_DEFENSE_MULT: 1.35,
    MASSING_ABORT_TROOP_RATIO: 1.10,
    MASSING_ABORT_PROB_BASE: 0.55,
    MASSING_ABORT_PERSONALITY_MOD: {
      雄猜好戰: -0.18,
      剛愎自用: -0.15,
      陰鷙善斷: 0.0,
      深沉多謀: 0.14,
      老成持重: 0.18,
      仁厚守禮: 0.20
    },
    ULTIMATUM_DEADLINE_MONTHS: 2,
    ULTIMATUM_TRUCE_MONTHS: 18,
    ULTIMATUM_WITHDRAW_TRUCE_MONTHS: 12,
    ULTIMATUM_TRIBUTE_GOLD_RATIO: 0.25,
    ULTIMATUM_TRIBUTE_GOLD_MIN: 40,
    ULTIMATUM_TRIBUTE_GOLD_MAX: 320,
    ULTIMATUM_TRIBUTE_FOOD_RATIO: 0.14,
    ULTIMATUM_TRIBUTE_FOOD_MIN: 400,
    ULTIMATUM_TRIBUTE_FOOD_MAX: 3500,
    ULTIMATUM_CEDE_MIN_RATIO: 1.25,
    ULTIMATUM_VASSAL_MIN_RATIO: 1.60,
    ULTIMATUM_HOSTAGE_MONTHS: 24,
    ULTIMATUM_VASSAL_MONTHS: 36,
    ULTIMATUM_VASSAL_MONTHLY_GOLD_RATIO: 0.15,
    ULTIMATUM_PERSONALITY_MOD: {
      雄猜好戰: -0.05,
      剛愎自用: 0.05,
      陰鷙善斷: 0.12,
      深沉多謀: 0.15,
      老成持重: 0.10,
      仁厚守禮: 0.08
    },

    // A3 / 存檔剪枝與真相鍵保護
    MAX_PERCEIVED_MASSINGS: 6,
    MAX_PERCEIVED_ULTIMATUMS: 4,
    MAX_PRESSURE_NOTICES_AGE: 6,
    PRESSURE_TRUTH_ONLY_KEYS: [
      'trueTroops', 'covetScore', 'readyAbsMonth', 'bottomLine',
      'patience', 'maxPatience', 'envoyAbility', 'powerRatio', 'grudges'
    ],

    // A4 統計門檻（供測試 86 使用）
    TEST86_SEEDS: 12,
    TEST86_MONTHS: 120,
    TEST86_STD_MASSING_MIN: 2.0,
    TEST86_STD_ULTIMATUM_MIN: 1.0,
    TEST86_STD_SURVIVAL_MIN: 0.75
  };

  Game.Pressure.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
