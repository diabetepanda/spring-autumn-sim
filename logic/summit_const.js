/**
 * logic/summit_const.js
 * 4B-5「諸侯會盟」專用常數表（Game.Summit.DEFAULT_CONST）。
 * 純資料、深凍結，不含任何邏輯、隨機或 DOM。
 */
(function (Game) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') { return obj; }
    Object.keys(obj).forEach(function (k) { deepFreeze(obj[k]); });
    return Object.freeze(obj);
  }

  var DEFAULT_CONST = {
    // A1. 召開頻率與規模（依亂世程度，約 5–8 年一次；守住測試 16 平均快轉月數）
    SUMMIT_MIN_START_ABS_MONTH: 30,
    SUMMIT_INTERVAL_BY_DIFFICULTY: {
      peaceful: { minMonths: 84, maxMonths: 96, majorEventProb: 0.20 },
      standard: { minMonths: 72, maxMonths: 90, majorEventProb: 0.25 },
      chaotic: { minMonths: 56, maxMonths: 72, majorEventProb: 0.45 }
    },
    SUMMIT_MAJOR_EVENT_COOLDOWN_MONTHS: 36,
    SUMMIT_RISE_CITY_THRESHOLD: 6,
    SUMMIT_MIN_INVITEES: 4,
    SUMMIT_MAX_INVITEES: 7,
    SUMMIT_INVITE_PLAYER_BASE_PROB: 0.58,
    SUMMIT_INVITE_EXPIRE_MONTHS: 1,
    SUMMIT_PREP_MONTHS_MIN: 1,
    SUMMIT_PREP_MONTHS_MAX: 2,
    SUMMIT_SESSION_MAX_MONTHS: 2,
    SUMMIT_DECLINE_GRUDGE_DELTA: 10,
    SUMMIT_DECLINE_CREDIT_PENALTY: 2,
    SUMMIT_PASSIVE_EXPIRE_GRUDGE_DELTA: 4,

    // A2. 隱藏盤算與情報推測
    AGENDA_TYPES: ['SEEK_HEGEMONY', 'COVE_CITY', 'AVENGE_FOE', 'SEEK_PROTECTION', 'WEAKEN_PLAYER'],
    AGENDA_LABELS: {
      SEEK_HEGEMONY: '欲爭盟主霸權',
      COVE_CITY: '意圖謀取邊城',
      AVENGE_FOE: '欲借會盟報仇',
      SEEK_PROTECTION: '依附大國求庇',
      WEAKEN_PLAYER: '陰圖削弱我國'
    },
    AGENDA_GUESS_ACC_MIN: 0.30,
    AGENDA_GUESS_ACC_MAX: 0.94,
    AGENDA_CONF_HIGH: 0.65,
    AGENDA_CONF_MID: 0.38,
    AGENDA_CONF_LABELS: {
      confirmed: '確鑿（已探實）',
      high: '高可信',
      mid: '中可信',
      low: '低可信（臆測）'
    },

    // A3. 會前暗盤（行動點數、機率、揭發懲罰與投票加權）
    DARK_DEAL_AP_MAX: 3,
    DARK_DEAL_ACTIONS: ['LOBBY', 'BRIBE', 'SOW_DISCORD', 'PROBE'],
    DARK_DEAL_LABELS: {
      LOBBY: '串聯拉票',
      BRIBE: '重金收買',
      SOW_DISCORD: '挑撥離間',
      PROBE: '打探虛實'
    },
    DARK_DEAL_HINTS: {
      LOBBY: '遣使私下串聯，換取對方在盟主與條款上的支持票。',
      BRIBE: '贈金糧換取死票，但若遭揭發將損及外交信譽並結怨。',
      SOW_DISCORD: '離間目標國與其盟黨／召集國之交情，削弱對方得票。',
      PROBE: '密探對方使節口風，揭露其此番會盟的真實盤算。'
    },
    DARK_DEAL_BRIBE_GOLD: 50,
    DARK_DEAL_BRIBE_FOOD: 400,
    DARK_DEAL_BASE_PROB: {
      LOBBY: 0.48,
      BRIBE: 0.62,
      SOW_DISCORD: 0.44,
      PROBE: 0.56
    },
    DARK_DEAL_ENVOY_WEIGHT: 0.30,
    DARK_DEAL_REL_BONUS: 0.16,
    DARK_DEAL_REL_PENALTY: -0.18,
    DARK_DEAL_BRIBE_EXPOSE_BASE: 0.28,
    SUMMIT_BRIBE_EXPOSE_CREDIT_PENALTY: 8,
    SUMMIT_BRIBE_EXPOSE_GRUDGE_DELTA: 12,
    DARK_DEAL_VOTE_WEIGHT_LOBBY: 1.5,
    DARK_DEAL_VOTE_WEIGHT_BRIBE: 2.0,
    DARK_DEAL_DISCORD_PENALTY: 1.4,

    // A4. 會盟議程、條款與玩家表態
    PACT_CLAUSES: ['NON_AGGRESSION', 'TRIBUTE_TO_HEGEMON', 'JOINT_WAR'],
    BG_CLAUSE_WEIGHTS: { NON_AGGRESSION: 55, TRIBUTE_TO_HEGEMON: 35, JOINT_WAR: 10 },
    PACT_CLAUSE_LABELS: {
      NON_AGGRESSION: '諸侯互不侵犯之盟',
      TRIBUTE_TO_HEGEMON: '尊盟主而行歲貢',
      JOINT_WAR: '合兵共伐不臣之國'
    },
    STANCES: ['SUPPORT', 'OPPOSE', 'OBJECT', 'WALK_OUT'],
    STANCE_LABELS: {
      SUPPORT: '贊同並附議',
      OPPOSE: '表態反對',
      OBJECT: '提出異議爭辯',
      WALK_OUT: '拂袖當場退席'
    },
    WALK_OUT_CREDIT_PENALTY: 4,
    WALK_OUT_GRUDGE_DELTA: 12,

    // A5 / A6. 會後效果、背盟與存檔修剪
    HEGEMON_CREDIT_GAIN: 10,
    HEGEMON_VOTE_TROOP_WEIGHT: 0.0012,
    HEGEMON_VOTE_CITY_WEIGHT: 0.45,
    HEGEMON_VOTE_CREDIT_WEIGHT: 0.04,
    HEGEMON_VOTE_AGENDA_BONUS: 0.9,
    PACT_DURATION_MONTHS: 36,
    TRIBUTE_INTERVAL_MONTHS: 12,
    TRIBUTE_GOLD_PER_MEMBER: 25,
    TRIBUTE_FOOD_PER_MEMBER: 250,
    HEGEMON_CALL_COOLDOWN_MONTHS: 12,
    SUMMIT_BETRAY_CHECK_INTERVAL_MONTHS: 6,
    SUMMIT_BETRAY_BASE_PROB: 0.04,
    SUMMIT_BETRAY_PERSONALITY_MOD: {
      雄猜好戰: 0.04,
      陰鷙善斷: 0.06,
      剛愎自用: 0.05,
      深沉多謀: 0.03,
      老成持重: -0.02,
      仁厚守禮: -0.03
    },
    SUMMIT_BETRAY_CREDIT_PENALTY: 12,
    SUMMIT_BETRAY_GRUDGE_DELTA: 22,
    SUMMIT_MAX_ACTIVE_PACTS: 2,
    SUMMIT_HISTORY_KEEP: 4,

    // 真相鍵隔離清單（絕不可出現在 perception 或 summitView）
    SUMMIT_TRUTH_ONLY_KEYS: [
      'trueAgendas', 'trueAgendaTargets', 'voteWeightsTruth', 'betrayalPropensity'
    ],

    // 統計門檻（測試 87～94 用）
    TEST_STAT_SEEDS: 8,
    TEST_STAT_MONTHS: 120
  };

  Game.Summit.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
