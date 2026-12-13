/**
 * logic/turn_const.js
 * 第二階段回合系統與事件驅動快轉專用常數表（Game.Turn.DEFAULT_CONST）。
 * 本檔僅包含純資料與深凍結；曆法基礎常數（MONTHS_PER_YEAR、START_MONTH、
 * HARVEST_MONTH、WINTER_MONTHS、SEASON_COEF、REF_SEASON、TERRAIN_COEF、
 * FORD_PENALTY、FOOD_PER_CAPITA）一律直接沿用 Game.Balance.DEFAULT_CONST，絕不重複定義。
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
    // 季節與月份旗標（D-024，與 D-006 及 SEASON_COEF 鍵一致）
    SEASON_MONTHS: {
      春: [2, 3, 4],
      夏: [5, 6, 7],
      秋: [8, 9, 10],
      冬: [11, 12, 1]
    },
    RAINY_MONTHS: [5, 6],
    FARM_BUSY_MONTHS: [4, 5, 9],

    // 人口與糧荒（猜測，待模擬調整）
    POP_GROWTH_RATE: 0.0015,               // 猜測，待模擬調整：有糧且具餘力時每月滿額人口成長率
    POP_GROWTH_FULL_MARGIN: 0.2,           // 猜測，待模擬調整：年度糧食比 r 超過 1 達此幅度時滿額成長
    POP_STARVE_LOSS_RATE: 0.015,           // 猜測，待模擬調整：斷糧時每月折損率
    POP_MIN: 50,                           // 猜測，待模擬調整：人口保底正整數下限
    FAMINE_MONTHS: 1.5,                    // 猜測，待模擬調整：月底存糧低於此月數判糧荒
    FAMINE_SEVERE_MONTHS: 0.5,             // 猜測，待模擬調整：低於此月數為嚴重度 2（0 為 3）
    FAMINE_REPEAT_INTERVAL_MONTHS: 3,      // 猜測，待模擬調整：持續糧荒復報冷卻月數

    // 本國糧倉描述性分級門檻（以剩餘口糧月數計；猜測，待模擬調整）
    FOOD_STATUS_MONTHS: {
      ABUNDANT: 12,
      STABLE: 6,
      TIGHT: 3,
      CRITICAL: 1.5
    },
    FOOD_STATUS_TEXTS: {
      ABUNDANT: '倉廩豐實，足支歲餘，國中無虞匱乏。',
      STABLE: '倉儲尚稱安穩，可敷數月軍民口糧。',
      TIGHT: '存糧漸薄，宜早籌備秋收與節用之道。',
      CRITICAL: '倉廩告急，民有菜色，已有糧荒之兆。',
      EMPTY: '倉廩已罄，餓殍漸生，大饑當前。',
      UNKNOWN: '遠邦消息未至，倉廩虛實尚待傳報。'
    },

    // 事件機率與嚴重度權重（猜測，待模擬調整）
    EVENT_PROB_HARVEST_BUMPER: 0.08,       // 猜測，待模擬調整：收成月豐收機率
    EVENT_PROB_HARVEST_POOR: 0.06,         // 猜測，待模擬調整：收成月歉收機率
    EVENT_PROB_FLOOD: 0.035,               // 猜測，待模擬調整：雨季＋河川／渡口水患機率
    EVENT_PROB_DROUGHT: 0.015,             // 猜測，待模擬調整：夏季旱災機率
    EVENT_PROB_PLAGUE: 0.003,              // 猜測，待模擬調整：全年每月疫病機率
    EVENT_SEVERITY_WEIGHTS: {
      1: 0.55,
      2: 0.30,
      3: 0.15
    },
    SEVERITY_LABELS: {
      1: '輕微',
      2: '顯著',
      3: '重大'
    },

    // 事件對糧食與人口之影響係數（猜測，待模擬調整）
    HARVEST_BUMPER_BONUS: { 1: 0.15, 2: 0.25, 3: 0.40 },
    HARVEST_POOR_PENALTY: { 1: 0.15, 2: 0.28, 3: 0.42 },
    FLOOD_FOOD_LOSS_RATE: { 1: 0.05, 2: 0.12, 3: 0.20 },
    FLOOD_HARVEST_PENALTY: { 1: 0.05, 2: 0.12, 3: 0.22 },
    DROUGHT_FOOD_LOSS_RATE: { 1: 0.04, 2: 0.10, 3: 0.18 },
    DROUGHT_HARVEST_PENALTY: { 1: 0.08, 2: 0.18, 3: 0.30 },
    HARVEST_MOD_MIN: 0.35,                 // 猜測，待模擬調整：當年收成倍率下限
    HARVEST_MOD_MAX: 1.50,                 // 猜測，待模擬調整：當年收成倍率上限
    PLAGUE_POP_LOSS_RATE: { 1: 0.015, 2: 0.035, 3: 0.065 },

    // 開局既有盟約期限派生（猜測，待模擬調整）
    ALLIANCE_TERM_MIN_MONTHS: 18,          // 猜測，待模擬調整：開局盟約最短剩餘月數
    ALLIANCE_TERM_MAX_MONTHS: 72,          // 猜測，待模擬調整：開局盟約最長剩餘月數
    ALLIANCE_EXPIRE_SEVERITY: 2,           // 猜測，待模擬調整：盟約到期事件嚴重度

    // 情報延遲（猜測，待模擬調整）
    INTEL_MONTHS_PER_DELAY: 1.5,           // 猜測，待模擬調整：行軍月數除數
    INTEL_MAX_DELAY: 4,                    // 猜測，待模擬調整：最大延遲月數上限

    // 快轉與停下規則（猜測，待模擬調整）
    STOP_SEVERITY: 3,                      // 猜測，待模擬調整：停下條件 (a) 最低嚴重度
    SEVERE_DISASTER_SEVERITY: 3,           // 觸發 AI 重決策之天災嚴重度門檻
    FAST_FORWARD_MAX_MONTHS: 12,           // 猜測，待模擬調整：快轉條件 (e) 最大月數

    // 健康度測試門檻（測試 16 讀取用；猜測，待模擬調整）
    HEALTH_TEST_SEEDS: 50,
    HEALTH_TEST_MONTHS: 120,
    EVENTS_PER_YEAR_MIN: 2.0,              // 猜測，待模擬調整：全天下年均事件數下限
    EVENTS_PER_YEAR_MAX: 18.0,             // 猜測，待模擬調整：全天下年均事件數上限
    FF_AVG_MIN: 2.0,                       // 猜測，待模擬調整：平均每次快轉月數下限
    FF_AVG_MAX: 10.0,                      // 猜測，待模擬調整：平均每次快轉月數上限
    FAMINE_SHARE_MAX: 0.25,                // 猜測，待模擬調整：第 10 年糧荒國家占比上限

    // 結構化列舉常數
    EVENT_TYPES: {
      HARVEST_BUMPER: 'HARVEST_BUMPER',
      HARVEST_POOR: 'HARVEST_POOR',
      FLOOD: 'FLOOD',
      DROUGHT: 'DROUGHT',
      PLAGUE: 'PLAGUE',
      FAMINE: 'FAMINE',
      ALLIANCE_EXPIRED: 'ALLIANCE_EXPIRED',
      RULER_DEATH: 'RULER_DEATH',
      REBELLION: 'REBELLION',
      WAR_DECLARED: 'WAR_DECLARED',
      BATTLE_RESULT: 'BATTLE_RESULT',
      CITY_CAPTURED: 'CITY_CAPTURED',
      PEACE_SIGNED: 'PEACE_SIGNED',
      ALLIANCE_FORMED: 'ALLIANCE_FORMED',
      COUNTRY_ELIMINATED: 'COUNTRY_ELIMINATED'
    },
    TRIGGER_TYPES: {
      FAMINE: 'FAMINE',
      SEVERE_DISASTER: 'SEVERE_DISASTER',
      ALLIANCE_EXPIRED: 'ALLIANCE_EXPIRED',
      RULER_DEATH: 'RULER_DEATH',
      REBELLION: 'REBELLION',
      WAR_DECLARED_ON_SELF: 'WAR_DECLARED_ON_SELF',
      ENEMY_NEAR_CAPITAL: 'ENEMY_NEAR_CAPITAL',
      ALLY_BETRAYED: 'ALLY_BETRAYED',
      MAJOR_DEFEAT: 'MAJOR_DEFEAT',
      NODE_LOST: 'NODE_LOST',
      NEIGHBOR_OPPORTUNITY: 'NEIGHBOR_OPPORTUNITY'
    },
    INTEL_SOURCES: {
      DISPATCH: '傳報',
      MINISTER_REPORT: '大臣奏報'
    },
    STOP_REASON_CODES: {
      SEVERE_INTEL: 'SEVERE_INTEL',
      PLAYER_EVENT_OR_FAMINE: 'PLAYER_EVENT_OR_FAMINE',
      PLAYER_ALLIANCE_EXPIRED: 'PLAYER_ALLIANCE_EXPIRED',
      RELEVANT_REDECISION_TRIGGER: 'RELEVANT_REDECISION_TRIGGER',
      MAX_MONTHS_REACHED: 'MAX_MONTHS_REACHED',
      PLAYER_RULER_DEATH: 'PLAYER_RULER_DEATH',
      PLAYER_REBELLION: 'PLAYER_REBELLION',
      COURT_INVESTIGATION_DONE: 'COURT_INVESTIGATION_DONE',
      COURT_SIGN_WARNING: 'COURT_SIGN_WARNING',
      WAR_DECLARED_ON_PLAYER: 'WAR_DECLARED_ON_PLAYER',
      ENEMY_ENTERED_PLAYER_NODE: 'ENEMY_ENTERED_PLAYER_NODE',
      PLAYER_ARMY_BATTLE_REPORT: 'PLAYER_ARMY_BATTLE_REPORT',
      PLAYER_CITY_CHANGED: 'PLAYER_CITY_CHANGED',
      ALLY_CALL_TO_ARMS: 'ALLY_CALL_TO_ARMS',
      TRUCE_EXPIRED: 'TRUCE_EXPIRED',
      CMD_EFFECT_OR_FAIL: 'CMD_EFFECT_OR_FAIL',
      NEW_MEMORIAL: 'NEW_MEMORIAL',
      PLAYER_FALLEN: 'PLAYER_FALLEN',
      PLAYER_SIEGE_HEAVY_LOSS: 'PLAYER_SIEGE_HEAVY_LOSS',
      SCOUT_INCOMING_WARNING: 'SCOUT_INCOMING_WARNING',
      PEACE_PROPOSAL_RECEIVED: 'PEACE_PROPOSAL_RECEIVED',
      THREAT_MASSING: 'THREAT_MASSING',
      ULTIMATUM_RECEIVED: 'ULTIMATUM_RECEIVED',
      NEGOTIATION_TURN: 'NEGOTIATION_TURN',
      SUMMIT_INVITE: 'SUMMIT_INVITE',
      SUMMIT_SESSION: 'SUMMIT_SESSION',
      COURT_DEBATE: 'COURT_DEBATE'
    }
  };

  Game.Turn.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
