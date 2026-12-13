/**
 * logic/exp4app_const.js
 * 4A++ 試玩回饋修正（D-038～D-041＋異動徵兆標籤）專用常數表（Game.Exp4app.DEFAULT_CONST）。
 * 本檔僅包含純資料與深凍結；嚴禁使用非決定性來源或接觸 DOM。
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
    // 1. D-038 上朝規模、准奏上限與字數上限
    COURT_MIN_SPEAKERS: 3,
    COURT_MAX_SPEAKERS: 6,
    COURT_MAX_APPROVE: 3,
    AUDIENCE_SPEECH_MAX_CHARS: 60,
    AUDIENCE_STANCE_MAX_CHARS: 24,
    AUDIENCE_HISTORY_KEEP_MONTHS: 24,
    AUDIENCE_TEMPLATE_COOLDOWN: 6,

    // 2. D-038 朝會裁決之怨氣與忠誠調整（第 3 輪修正 C 選定候選 1：APP_OPP=1, REJ_PROP=3）
    AUDIENCE_REJECT_PROPOSER_GRIEV: 3,
    AUDIENCE_REJECT_SUPPORTER_GRIEV: 1,
    AUDIENCE_REJECT_PROPOSER_LOYALTY: -2,
    AUDIENCE_REJECT_OPPOSER_GRIEV: -2,
    AUDIENCE_APPROVE_PROPOSER_GRIEV: -3,
    AUDIENCE_APPROVE_PROPOSER_LOYALTY: 4,
    AUDIENCE_APPROVE_SUPPORTER_GRIEV: -1,
    AUDIENCE_APPROVE_OPPOSER_GRIEV: 1,
    AUDIENCE_LAPSE_PROPOSER_GRIEV: 1,

    // 3. D-038 緊急奏章（僅此 8 則危機類可於朝會外送達並中斷快轉，且不得出現在朝會議題池）
    URGENT_TEMPLATE_IDS: ['S01', 'S02', 'S04', 'M01', 'F01', 'P03', 'D02', 'C04'],
    URGENT_MAX_ACTIVE: 2,
    URGENT_ALIGN_EVEN_MONTH: true,
    URGENT_BASE_MONTH_PROB: 0.24,
    URGENT_CRISIS_BONUS_PER_CAT: 0.04,
    URGENT_CRISIS_BONUS_CAP: 2,
    URGENT_SECOND_PROB: 0.0,
    URGENT_MEMORIALS_PER_YEAR_MIN: 1.0,
    URGENT_MEMORIALS_PER_YEAR_MAX: 4.0,

    // 4. D-039 分欄關係常數
    COURT_COL_MAX_TIES: 2,
    COURT_COL_MAX_NAMED_CAMPS: 4,
    DIPLOMACY_REASON_MAX_CHARS: 24,

    // 5. D-040 外交資訊卡粗略國力（純依認知城池數，零真相讀取）
    POWER_STRONG_MIN_CITIES: 3,
    POWER_MED_MIN_CITIES: 2,

    // 6. D-041 地圖省份板塊與不詳迷霧常數
    MAP_VISIBLE_HOPS: 2,
    MAP_FOG_FILL: '#cbc5ba',
    MAP_FOG_STROKE: '#8f887d',
    MAP_MINOR_PALETTE: [
      '#c9b89c', '#b7c4a6', '#c8b0a4', '#a8bcc4',
      '#c5c09e', '#bdaec2', '#c7baab', '#aebfb4',
      '#c4b4a8', '#b5bcc7', '#bfb898', '#c6aeb0'
    ],

    // 7. 「有異動徵兆」標籤防過度飽和（純可觀察資訊計分，零真相讀取）
    SUSPICION_TAG_THRESHOLD: 40,
    SUSPICION_TAG_MAX_COUNT: 2,
    SUSPICION_RECENT_WINDOW_MONTHS: 12,
    SUSPICION_STALE_FACTOR: 0.5,
    SUSPICION_MULTI_SIGN_BONUS: 10,
    SUSPICION_BAD_REPORT_BONUS: 12,
    SUSPICION_COUP_LOCK_BONUS: 40,
    SUSPICION_SIGN_WEIGHTS: {
      S_RITUAL: 35,
      S_PRIVATE: 30,
      S_ENVOY: 30,
      S_ABSENT: 25,
      S_FACTION: 18,
      S_KIN: 18,
      S_FIEF: 15,
      S_TROOPS: 15
    },

    // 8. D-042 出兵勝算估計與建議常數（純認知估算，不改任何舊常數）
    ESTIMATE_RUNS: 200,
    ESTIMATE_TARGET_WIN: 0.7,
    ESTIMATE_TROOP_STEP: 500,
    ESTIMATE_MAX_SIM_MONTHS: 18,
    ESTIMATE_DISPLAY_MIN_CHENG: 1,
    ESTIMATE_DISPLAY_MAX_CHENG: 9,
    ESTIMATE_BASE_HALF_WIDTH: 0.05,
    ESTIMATE_AGE_WIDEN_RULES: [
      { maxAgeMonths: 1, extraHalfWidth: 0.00 },
      { maxAgeMonths: 3, extraHalfWidth: 0.05 },
      { maxAgeMonths: 6, extraHalfWidth: 0.10 },
      { maxAgeMonths: 12, extraHalfWidth: 0.15 },
      { maxAgeMonths: 9999, extraHalfWidth: 0.22 }
    ],
    ESTIMATE_AGE_GARRISON_NOISE_PER_MONTH: 0.02,
    ESTIMATE_AGE_GARRISON_NOISE_CAP: 0.28,
    ESTIMATE_SCOUT_INIT_NOISE: 0.06,
    ESTIMATE_INTEL_REFRESH_MONTHS: 3,
    ESTIMATE_INTEL_BORDER_HOPS: 2,
    // 依公開形象推導之能力先驗區間（對照公開規則，不含任何個人隱藏數值）
    ESTIMATE_GEN_IMAGE_ABILITY_RANGE: {
      深謀之士: [75, 95],
      權重名臣: [68, 92],
      忠直之臣: [50, 85],
      圓滑老臣: [45, 72],
      幹練近臣: [30, 60],
      驍勇武將: [22, 45],
      公室宗親: [15, 40]
    },
    ESTIMATE_GEN_DEFAULT_ABILITY_RANGE: [30, 75],
    ESTIMATE_GEN_RECORD_MIN_VERIFIED: 3,
    ESTIMATE_GEN_RECORD_SHIFT_MAX: 6,
    ESTIMATE_ATTACKER_MORALE_NOISE: 4,
    ESTIMATE_DEF_MORALE_UNCERT: 10,
    ESTIMATE_TIE_TOLERANCE: 0.03,
    ESTIMATE_CALIB_MIN_SAMPLES: 40,
    ESTIMATE_CALIB_MAX_GAP_PCT: 12,
    ESTIMATE_TOP_GENERALS_COUNT: 3,
    ESTIMATE_WARN_TROOP_SHARE_PCT: 25,
    ESTIMATE_WARN_LONG_MARCH_MONTHS: 6,
    ESTIMATE_WARN_OLD_AGE: 60,

    // 9. D-043 承認叛變新國關係數值常數（預覽與實際執行共用）
    DIPLOMACY_REL_SCORE_BY_STATUS: {
      war: -80,
      hostile: -50,
      wary: -20,
      unknown: 0,
      friendly: 25,
      allied: 60
    },
    DIPLOMACY_REL_SCORE_MIN: -100,
    DIPLOMACY_REL_SCORE_MAX: 100,
    RECOGNIZE_REBEL_PARENT_DELTA: -40,
    RECOGNIZE_REBEL_NEW_DELTA: 20,
    RECOGNIZE_REBEL_PARENT_ALLY_DELTA: -15,

    // 10. 4B-1.5 B-4（D-053）出兵推薦武將白話長短處常數（純公開資訊，零真相讀取）
    GENERAL_REASON_LOW_TROOP_PCT: 15,
    GENERAL_REASON_PRIME_MAX_AGE: 48,
    GENERAL_REASON_MAX_PROS: 2,
    GENERAL_REASON_MAX_CONS: 2,
    GENERAL_REASON_LOW_PRIOR_IMAGES: ['公室宗親', '幹練近臣', '驍勇武將'],
    GENERAL_PRO_BY_IMAGE: {
      深謀之士: '素有謀略之名，行軍調度較穩',
      權重名臣: '威望素著，統率大軍較易服眾',
      忠直之臣: '處事謹慎，治軍尚稱穩健',
      圓滑老臣: '閱歷豐富，處變較不急躁',
      幹練近臣: '辦事俐落，軍務傳達迅速',
      驍勇武將: '以勇武聞名，臨陣士氣較振',
      公室宗親: '出自公室，名分正順'
    },

    // 11. 4B-1.5 B-5a（D-054）玩家約盟共伐冷卻與純感知成功機會預估常數
    CALL_ALLY_PLAYER_COOLDOWN_MONTHS: 6,
    CALL_ALLY_HIGH_SCORE: 3,
    CALL_ALLY_MID_SCORE: 0,
    CALL_ALLY_GRADE_SCORE: {
      信義素著: 2,
      尚守盟信: 1,
      頗受疑忌: -1,
      失信於天下: -2
    },
    CALL_ALLY_EDGE_SCORE: {
      hostile: 2,
      wary: 1,
      unknown: 0,
      friendly: -2,
      allied: -3
    },

    // 12. 4B-1.5 B-5b（D-055）敵軍來犯斥候預警常數（純感知、模糊數值、零真相鍵）
    SCOUT_DETECT_MAX_HOPS: 3,
    SCOUT_DETECT_MAX_MONTHS: 6,
    SCOUT_NEAR_HOPS_NO_DELAY: 1,
    SCOUT_FAR_DELAY_MONTHS: 1,
    SCOUT_REPORT_REFRESH_MONTHS: 2,
    SCOUT_REPORT_TTL_MONTHS: 4,
    SCOUT_REPORT_MAX_KEEP: 8,
    SCOUT_TROOP_NOISE_RATIO: 0.20,
    SCOUT_TROOP_ROUND_UNIT: 500,
    SCOUT_TROOP_SMALL_THRESHOLD: 400,
    SCOUT_ETA_NOISE_MONTHS: 1
  };

  Game.Exp4app.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
