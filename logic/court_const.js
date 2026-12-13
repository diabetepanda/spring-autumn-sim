/**
 * logic/court_const.js
 * 第三階段「大臣、進言、招募、毛遂自薦、叛變與繼承」專用常數表（Game.Court.DEFAULT_CONST）。
 * 本檔僅包含純資料與深凍結，所有數值皆標註為「猜測，待模擬調整」。
 * 嚴禁使用非決定性來源或接觸 DOM。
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
    // 1. 朝廷規模與初始配置（猜測，待模擬調整）
    MINISTER_COUNT_MIN: 5,
    MINISTER_COUNT_MAX: 9,
    INITIAL_TOTAL_TROOP_SHARE_MIN: 65,
    INITIAL_TOTAL_TROOP_SHARE_MAX: 88,
    FOREIGN_TIE_INIT_PROB_BASE: 0.08,
    FOREIGN_TIE_INTEGRITY_MAX: 40,
    TIE_INIT_MIN: -60,
    TIE_INIT_MAX: 75,
    CLAN_SAME_TIE_BONUS: 25,
    MINISTER_TITLES: ['太宰', '大司馬', '司徒', '宗伯', '大夫', '將軍', '司空', '中大夫', '客卿'],

    // 2. 八種性格模板（權重總和 100；猜測，待模擬調整）
    ARCHETYPE_KEYS: [
      'LOYAL_UPRIGHT',
      'SMOOTH_VETERAN',
      'AMBITIOUS_POWER',
      'MEDIOCRE_KIN',
      'DEEP_STRATEGIST',
      'GREEDY_VILLAIN',
      'TWO_FACED',
      'FIERCE_GENERAL'
    ],
    ARCHETYPES: {
      LOYAL_UPRIGHT: {
        weight: 18,
        publicImage: '忠直之臣',
        publicDesc: '素以忠謹聞名，直言敢諫。',
        ability: [50, 78],
        loyalty: [75, 95],
        ambition: [5, 25],
        integrity: [75, 95],
        troopWeight: [10, 20],
        grievance: [0, 15],
        adviceWeights: { recommend: 35, warn: 35, interpret: 30 },
        reportBonus: 0.05
      },
      SMOOTH_VETERAN: {
        weight: 16,
        publicImage: '圓滑老臣',
        publicDesc: '歷事久遠，善於折衝調和。',
        ability: [45, 72],
        loyalty: [42, 65],
        ambition: [25, 50],
        integrity: [20, 42],
        troopWeight: [5, 15],
        grievance: [10, 30],
        adviceWeights: { recommend: 40, warn: 20, interpret: 40 },
        reportBonus: 0.0
      },
      AMBITIOUS_POWER: {
        weight: 10,
        publicImage: '權重名臣',
        publicDesc: '才幹出眾，朝野多所依重。',
        ability: [68, 92],
        loyalty: [15, 40],
        ambition: [75, 95],
        integrity: [25, 50],
        troopWeight: [25, 40],
        grievance: [20, 45],
        adviceWeights: { recommend: 45, warn: 35, interpret: 20 },
        reportBonus: 0.05
      },
      MEDIOCRE_KIN: {
        weight: 14,
        publicImage: '公室宗親',
        publicDesc: '出自公室支脈，世居卿位。',
        ability: [15, 40],
        loyalty: [45, 75],
        ambition: [20, 55],
        integrity: [30, 60],
        troopWeight: [10, 22],
        grievance: [15, 40],
        adviceWeights: { recommend: 50, warn: 30, interpret: 20 },
        reportBonus: -0.05
      },
      DEEP_STRATEGIST: {
        weight: 12,
        publicImage: '深謀之士',
        publicDesc: '深諳列國形勢，料事多中。',
        ability: [75, 95],
        loyalty: [55, 82],
        ambition: [20, 50],
        integrity: [55, 85],
        troopWeight: [0, 10],
        grievance: [5, 25],
        adviceWeights: { recommend: 25, warn: 35, interpret: 40 },
        reportBonus: 0.15
      },
      GREEDY_VILLAIN: {
        weight: 10,
        publicImage: '幹練近臣',
        publicDesc: '善理庶務，長於奉承應對。',
        ability: [30, 60],
        loyalty: [20, 45],
        ambition: [40, 70],
        integrity: [5, 25],
        troopWeight: [5, 15],
        grievance: [20, 45],
        adviceWeights: { recommend: 45, warn: 35, interpret: 20 },
        reportBonus: -0.05
      },
      TWO_FACED: {
        weight: 8,
        publicImage: '忠直之臣',
        publicDesc: '素以忠謹聞名，言行端方。',
        ability: [60, 85],
        loyalty: [15, 38],
        ambition: [72, 94],
        integrity: [15, 38],
        troopWeight: [15, 30],
        grievance: [20, 42],
        adviceWeights: { recommend: 30, warn: 40, interpret: 30 },
        reportBonus: 0.05
      },
      FIERCE_GENERAL: {
        weight: 12,
        publicImage: '驍勇武將',
        publicDesc: '久歷戎行，善戰而寡於文謀。',
        ability: [22, 45],
        loyalty: [45, 75],
        ambition: [35, 68],
        integrity: [40, 70],
        troopWeight: [30, 45],
        grievance: [15, 38],
        adviceWeights: { recommend: 20, warn: 45, interpret: 35 },
        reportBonus: -0.10
      }
    },

    // 3. 內憂真相強制對照常數（D-025；猜測，待模擬調整）
    RISK_REGENT_AMBITION_MIN: 78,
    RISK_REGENT_TROOP_MIN: 35,
    RISK_SUCC_OLD_RULER_MIN: 52,
    RISK_SUCC_BROTHER_AMBITION_MIN: 72,
    RISK_SUCC_BROTHER_LOYALTY_MAX: 40,
    RISK_CLAN_AMBITION_MIN: 60,
    RISK_CLAN_LOYALTY_MAX: 42,
    RISK_UNREST_GRIEV_BONUS: 10,

    // 4. 大臣奏報與說謊扭曲（D-027；猜測，待模擬調整）
    MINISTER_EARLY_REPORT_PROB: 0.45,
    MINISTER_REPORT_LEAD_MONTHS: 1,
    REPORT_BASE_ACC_MIN: 0.35,
    REPORT_BASE_ACC_MAX: 0.92,
    LIE_INTEGRITY_THRESHOLD: 45,
    LIE_PROB_LOW_INTEGRITY_MAX: 0.55,
    LIE_PROB_FOREIGN_TIE: 0.65,
    FABRICATE_MONTHLY_PROB: 0.06,
    FABRICATE_VERIFY_DELAY_MONTHS: 5,
    DISTORTION_WEIGHTS: { exaggerate: 35, downplay: 30, conceal: 20, fabricate: 15 },
    ADVICE_MONTHLY_COUNT_MAX: 2,
    COURT_HISTORY_KEEP_MONTHS: 24,
    PLAYER_REPORTS_HISTORY_CAP: 120,
    PLAYER_ADVICES_HISTORY_CAP: 80,

    // 5. 招募與毛遂自薦（猜測，待模擬調整）
    TALENT_POOL_PER_YEAR_MIN: 2,
    TALENT_POOL_PER_YEAR_MAX: 4,
    SELF_REC_QUARTERLY_PROB: 0.35,
    SELF_REC_EXPIRE_MONTHS: 6,
    SELF_REC_IDENTITY_PROBS: { genuine: 0.60, charlatan: 0.25, spy: 0.15 },
    TALENT_IDENTITY_PROBS: { genuine: 0.78, charlatan: 0.12, spy: 0.10 },
    CHARLATAN_ABILITY_RANGE: [10, 32],
    SPY_INTEGRITY_RANGE: [8, 30],

    // 6. 玩家朝廷命令效果與副作用（4B-6：玩家賞罰採獨立倍率常數，AI 朝廷沿用原值以守住測試 25／45 錨點）
    AI_REWARD_GIFT_LOYALTY: 8,
    AI_REWARD_GIFT_GRIEVANCE: -10,
    PLAYER_REWARD_LOYALTY_MULT: 1.75,
    PLAYER_REWARD_GRIEVANCE_MULT: 1.8,
    PLAYER_PUNISH_LOYALTY_MULT: 1.65,
    PLAYER_PUNISH_GRIEVANCE_MULT: 1.6,
    PLAYER_PUNISH_AMBITION_MULT: 1.7,
    INVESTIGATE_MONTHS: 3,
    CMD_TROOPS_STEP_MAX: 20,
    CMD_TROOPS_INCREASE_LOYALTY: 4,
    CMD_TROOPS_INCREASE_AMBITION: 6,
    CMD_TROOPS_DECREASE_GRIEVANCE: 10,
    CMD_TROOPS_DECREASE_LOYALTY: -5,
    CMD_REWARD_GIFT_LOYALTY: Math.round(8 * 1.75),
    CMD_REWARD_GIFT_GRIEVANCE: Math.round(-10 * 1.8),
    CMD_REWARD_GIFT_AMBITION: 5,
    CMD_REWARD_FIEF_LOYALTY: Math.round(6 * 1.75),
    CMD_REWARD_FIEF_GRIEVANCE: Math.round(-12 * 1.8),
    CMD_REWARD_FIEF_AMBITION: 12,
    CMD_STRIP_TROOPS_DELTA: -15,
    CMD_STRIP_GRIEVANCE: 16,
    CMD_STRIP_LOYALTY: -10,
    CMD_STRIP_FIEF_EXTRA_GRIEVANCE: 12,
    CMD_DISMISS_CLAN_GRIEVANCE: 12,
    CMD_PUNISH_GRIEVANCE: Math.round(22 * 1.6),
    CMD_PUNISH_LOYALTY: Math.round(-18 * 1.65),
    CMD_PUNISH_AMBITION: Math.round(-6 * 1.7),
    CMD_PUNISH_CLAN_GRIEVANCE: Math.round(18 * 1.6),
    CMD_PUNISH_CLAN_LOYALTY: Math.round(-10 * 1.65),
    CMD_REJECT_SELF_REC_GRIEVANCE: 0,

    // 7. 叛變壓力 P、徵兆、有跡可循與政變（D-026、D-028；猜測，待模擬調整）
    REBEL_W_AMBITION: 0.45,
    REBEL_W_GRIEVANCE: 0.40,
    REBEL_W_TROOP: 0.35,
    REBEL_W_FIEF: 0.20,
    FIEF_NODE_SCORE: 35,
    REBEL_W_FOREIGN_BRIBED: 15,
    REBEL_W_FOREIGN_SPY: 22,
    REBEL_W_LOYALTY: 0.45,
    REBEL_THRESHOLD: 56,
    REBEL_OPPORTUNITY_PROB: 0.45,
    REBEL_MIN_SIGNS: 2,
    SIGN_LEAD_MONTHS: 3,
    SIGN_TROOPS_MIN: 30,
    SIGN_FIEF_WINDOW_MONTHS: 12,
    SIGN_GRIEV_MIN: 55,
    SIGN_FACTION_AMBITION_MIN: 55,
    SIGN_TIE_MIN: 60,
    SIGN_P_HIGH: 44,
    SIGN_RITUAL_AMBITION_MIN: 65,
    SIGN_ENVOY_REPORT_PROB: 0.30,
    SIGN_ENVOY_FALSE_ACCUSATION_PROB: 0.025,
    SIGN_COOLDOWN_MONTHS: 12,
    REBEL_COUNTRY_COOLDOWN_MONTHS: 36,
    COUP_TROOPS_GAIN: 15,
    COUP_LOCK_MONTHS: 12,
    MAX_TOTAL_MAJOR_COUNTRIES: 35,
    REBEL_NEW_COUNTRY_COLORS: [
      '#A64B2A', '#2B6E6E', '#8A6F2E', '#3E6B48', '#7C4D82',
      '#2E5A88', '#A85C32', '#52733A', '#8C3F5E', '#3A7880',
      '#9E7B2F', '#4E5B85', '#737835', '#913D52', '#35785B'
    ],

    // 8. 繼承與年齡死亡率（猜測，待模擬調整）
    ADULT_AGE: 16,
    RULER_INIT_AGE_RANGE: [25, 48],
    MINISTER_INIT_AGE_RANGE: [24, 58],
    MONTHLY_DEATH_PROB_BY_AGE: [
      { minAge: 0, maxAge: 39, prob: 0.0004 },
      { minAge: 40, maxAge: 54, prob: 0.0018 },
      { minAge: 55, maxAge: 64, prob: 0.0055 },
      { minAge: 65, maxAge: 74, prob: 0.0140 },
      { minAge: 75, maxAge: 999, prob: 0.0320 }
    ],

    // 9. AI 朝廷簡易規則參數（猜測，待模擬調整）
    AI_REWARD_GRIEVANCE_MIN: 50,
    AI_STRIP_PRESSURE_MIN: 58,
    AI_ACTION_PROB: 0.12,

    // 10. 描述性分級門檻（絕不向玩家輸出精確數字）
    TROOP_GRADE_THRESHOLDS: [
      { min: 35, label: '獨攬重兵' },
      { min: 22, label: '兵權頗重' },
      { min: 10, label: '頗有兵權' },
      { min: 1, label: '兵權微薄' },
      { min: 0, label: '無兵權' }
    ],
    TIE_GRADE_THRESHOLDS: [
      { min: 70, label: '結為死黨' },
      { min: 45, label: '往來甚密' },
      { min: -25, label: '泛泛之交' },
      { min: -60, label: '素有嫌隙' },
      { min: -100, label: '形同水火' }
    ],

    // 11. 第三階段真相專屬鍵（供 turn_validate 與測試 23 掃描）
    COURT_TRUTH_ONLY_KEYS: [
      'ability',
      'loyalty',
      'ambition',
      'integrity',
      'troopShare',
      'grievance',
      'ties',
      'foreignTie',
      'trueArchetype',
      'rebelPressure',
      'trueIdentity',
      'isLie',
      'distortionType',
      'beneficiaryId',
      'trueMotive',
      'isAccurate',
      'isFalseAccusation',
      'isTruthful'
    ],

    // 12. 第三階段測試門檻（全部由測試讀取；猜測，待模擬調整）
    REPORT_ACC_GAP_MIN: 0.20,
    REBELS_PER_DECADE_MIN: 2.0,
    REBELS_PER_DECADE_MAX: 25.0,
    REBEL_PER_COUNTRY_DECADE_MAX: 3,
    PLAYER_PASSIVE_REBEL_MAX: 2,
    MAX_SAVE_BYTES_TARGET: 600000,
    TALENT_RATIO_TOLERANCE: 0.08
  };

  Game.Court.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
