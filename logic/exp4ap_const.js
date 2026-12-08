/**
 * logic/exp4ap_const.js
 * 4A+ 遊戲體驗（D-035～D-037）專用常數表（Game.Exp4ap.DEFAULT_CONST）。
 * 本檔僅包含純資料與深凍結，所有數值皆標註為「猜測，待 50 種子模擬校準」。
 * 調整平衡時僅改動本檔；嚴禁使用非決定性來源或接觸 DOM。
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
    // 1. 文字長度硬上限（裁定 9，由測試 42 驗證）
    HEADLINE_MAX_CHARS: 24,
    MEMORIAL_TITLE_MAX_CHARS: 24,
    MEMORIAL_SUMMARY_MAX_CHARS: 60,
    MEMORIAL_OPTION_LABEL_MAX_CHARS: 8,
    MINISTER_DETAIL_FIRST_SCREEN_MAX_CHARS: 80,
    TOP_HIGHLIGHTS_COUNT: 3,
    TOP_COURT_MINISTERS_COUNT: 6,
    MINISTER_RECENT_ACTIONS_MAX: 5,

    // 2. 四個公開政治派系與印章色碼（D-036、裁定 2）
    FACTION_KEYS: ['royal', 'military', 'clan', 'scholar'],
    FACTIONS: {
      royal: { id: 'royal', name: '公室派', color: '#8b3a3a', short: '公室' },
      military: { id: 'military', name: '武將派', color: '#2f4f6f', short: '武將' },
      clan: { id: 'clan', name: '世族派', color: '#7a5529', short: '世族' },
      scholar: { id: 'scholar', name: '清流派', color: '#2f6347', short: '清流' }
    },

    // 3. 官職權重（朝堂 Top 6 排序；猜測）
    TITLE_WEIGHTS: {
      太宰: 45,
      大司馬: 42,
      司徒: 36,
      宗伯: 32,
      公子卿: 30,
      將軍: 28,
      司空: 24,
      大夫: 20,
      中大夫: 16,
      客卿: 10
    },
    RANK_TROOP_MULT: 1.2,
    RANK_FIEF_BONUS: 12,
    RANK_REGENT_BONUS: 100,
    RANK_COMMANDING_BONUS: 15,

    // 4. 人物一行標籤門檻（純公開認知欄位；猜測）
    TAG_VETERAN_AGE: 50,
    TAG_YOUNG_AGE: 32,
    TAG_HEAVY_TROOP_PCT: 35,
    TAG_TROOP_PCT: 18,
    TAG_REPORT_GOOD_MIN_VERIFIED: 3,
    TAG_REPORT_GOOD_ACC: 0.75,
    TAG_REPORT_BAD_MIN_VERIFIED: 2,
    TAG_REPORT_BAD_ACC: 0.50,

    // 5. 朝廷關係傳聞可信度門檻（D-036；猜測）
    RUMOR_HIGH_MIN_VERIFIED: 3,
    RUMOR_HIGH_MIN_ACC: 0.70,

    // 6. 本月要事排序權重（D-035；純函式常數）
    EVENT_TYPE_WEIGHTS: {
      PLAYER_REBELLION: 95,
      RULER_DEATH: 95,
      ENEMY_ENTERED: 90,
      CITY_CAPTURED: 90,
      WAR_DECLARED: 85,
      SCOUT_INCOMING_WARNING: 82,
      NEW_MEMORIAL: 75,
      COURT_SIGN_WARNING: 70,
      BATTLE_REPORT: 65,
      FAMINE: 65,
      SEVERE_DISASTER: 65,
      MEMORIAL_DELAYED: 60,
      ALLIANCE_EXPIRED: 60,
      ALLY_CALL: 60,
      MEMORIAL_EXPIRED: 55,
      PEACE_SIGNED: 50,
      ALLIANCE_FORMED: 48,
      COUNTRY_ELIMINATED: 48,
      DISPATCH_FOREIGN: 35,
      MINISTER_REPORT: 30,
      DOMESTIC_DONE: 25
    },
    EVENT_SCOPE_PLAYER_BONUS: 20,
    EVENT_SCOPE_KNOWN_BONUS: 8,
    EVENT_SEV_MAJOR_BONUS: 15,
    EVENT_SEV_MEDIUM_BONUS: 8,
    EVENT_MEMORIAL_URGENT_BONUS: 12,
    EVENT_DECISION_URGENCY_BONUS: 10,

    // 7. 奏章生成頻率、冷卻與期限（D-037、裁定 7；猜測，待 50 種子模擬校準）
    MEMORIAL_CATEGORIES: ['MIL', 'FIN', 'PER', 'DIP', 'DIS', 'FAC'],
    MEMORIAL_CATEGORY_LABELS: {
      MIL: '軍事',
      FIN: '財政',
      PER: '人事',
      DIP: '外交',
      DIS: '災荒',
      FAC: '派系'
    },
    MAX_ACTIVE_MEMORIALS: 2,
    MEMORIAL_DEADLINE_MONTHS: 3,
    MEMORIAL_TEMPLATE_COOLDOWN: 10,
    MEMORIAL_BASE_MONTH_PROB: 0.19,
    MEMORIAL_CRISIS_BONUS_PER_CAT: 0.04,
    MEMORIAL_CRISIS_BONUS_CAP: 2,
    MEMORIAL_SECOND_PROB: 0.85,
    MEMORIAL_HISTORY_KEEP_MONTHS: 24,
    MEMORIAL_NOTICES_KEEP_MONTHS: 24,

    // 8. 大臣不滿對奏報說謊機率之有界修正（裁定 10；若破壞測試 24 改 0）
    GRIEVANCE_LIE_THRESHOLD: 60,
    GRIEVANCE_LIE_BONUS: 0.06,

    // 9. 逾期未批之統一輕中度懲罰（保護測試 25 不暴增；猜測）
    EXPIRE_PROPOSER_GRIEVANCE: 1,
    EXPIRE_PROPOSER_LOYALTY: 0,

    // 10. 4A+ 真相專屬鍵（嚴禁出現於 perception 與公開視圖，測試 40 與 scan.sh S7 掃描）
    MEMORIAL_TRUTH_ONLY_KEYS: [
      'hiddenMotive',
      'hiddenBeneficiaryId',
      'isSchemerVariant',
      'schemerEffect',
      'secretDelayedSpec',
      'isTrueSpy',
      'isFalseCharge'
    ],

    // 11. 健康度測試 43 門檻（裁定 7；全部由測試讀取）
    MEMORIALS_PER_YEAR_MIN: 5.0,
    MEMORIALS_PER_YEAR_MAX: 12.0,
    MEMORIAL_CAT_SHARE_MIN: 0.06,
    MEMORIAL_CAT_SHARE_MAX: 0.35,
    EXPIRE_VS_HANDLE_GRIEV_GAP_MIN: 3.0,
    REBEL_SURGE_RATIO_MAX: 1.25
  };

  Game.Exp4ap.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
