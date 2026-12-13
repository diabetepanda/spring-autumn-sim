/**
 * logic/negotiation_const.js
 * 4B-4 通用談判引擎專用常數表（Game.Negotiation.DEFAULT_CONST）。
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
    KINDS: ['ULTIMATUM', 'PEACE', 'ALLIANCE'],
    KIND_LABELS: {
      ULTIMATUM: '邊境勒索談判',
      PEACE: '兩國議和談判',
      ALLIANCE: '遣使結盟談判'
    },
    ACTIONS: ['CONCEDE', 'FIRM', 'STALL', 'THREATEN', 'BRIBE'],
    ACTION_LABELS: {
      CONCEDE: '讓步',
      FIRM: '強硬',
      STALL: '拖延',
      THREATEN: '威脅',
      BRIBE: '利誘'
    },
    ACTION_HINTS: {
      CONCEDE: '減輕我方要價或追加承諾，大幅推進成約',
      FIRM: '堅持原議並微減代價，但消耗對方耐心',
      STALL: '拖延時日以待轉機，略減對方耐心與底線',
      THREATEN: '以兵勢壓人（兵力不足則成虛張聲勢，識破將破局損信）',
      BRIBE: '另贈財糧厚禮以促成協議，緩和對方態度'
    },

    MIN_ROUNDS: 2,
    MAX_ROUNDS: 4,

    // 真實耐心與底線初值（隱藏）
    PATIENCE_BASE: 58,
    PATIENCE_PERSONALITY_MOD: {
      雄猜好戰: -12,
      剛愎自用: -15,
      陰鷙善斷: -4,
      深沉多謀: 10,
      老成持重: 12,
      仁厚守禮: 14
    },
    PATIENCE_POWER_WEIGHT: 10,
    PATIENCE_CREDIT_WEIGHT: 0.25,
    PATIENCE_GRUDGE_PENALTY: 14,
    PATIENCE_MIN: 24,
    PATIENCE_MAX: 90,

    BOTTOM_LINE_BASE: 52,
    BOTTOM_LINE_PERSONALITY_MOD: {
      雄猜好戰: 10,
      剛愎自用: 12,
      陰鷙善斷: 6,
      深沉多謀: 4,
      老成持重: -4,
      仁厚守禮: -10
    },
    BOTTOM_LINE_MIN: 18,
    BOTTOM_LINE_MAX: 92,

    INIT_TERM_VALUE_ULTIMATUM: 42,
    INIT_TERM_VALUE_PEACE: 44,
    INIT_TERM_VALUE_ALLIANCE: 42,

    // 五大行動對條款價值、耐心與底線的影響
    EFFECTS: {
      CONCEDE: { termDelta: 20, patienceDelta: 4, bottomDelta: -2 },
      FIRM: { termDelta: -6, patienceDelta: -24, bottomDelta: -6 },
      STALL: { termDelta: 2, patienceDelta: -18, bottomDelta: -5 },
      THREATEN_REAL: { termDelta: 12, patienceDelta: -14, bottomDelta: -14 },
      THREATEN_BLUFF_OK: { termDelta: 16, patienceDelta: -10, bottomDelta: -16 },
      BRIBE: { termDelta: 18, patienceDelta: 8, bottomDelta: -6 }
    },

    // 虛張聲勢（B4）
    THREAT_REAL_STRENGTH_RATIO: 0.95,
    BLUFF_BASE_PROB: 0.28,
    BLUFF_ENVOY_WEIGHT: 0.42,
    BLUFF_GAP_PENALTY: 0.55,
    BLUFF_EXPOSED_CREDIT_PENALTY: 10,
    BLUFF_PROB_MIN: 0.08,
    BLUFF_PROB_MAX: 0.72,
    THREAT_INTIMIDATE_POWER_RATIO: 1.45,
    THREAT_INTIMIDATE_BASE_PROB: 0.35,

    // 利誘財糧代價
    BRIBE_GOLD_RATIO: 0.12,
    BRIBE_GOLD_MIN: 35,
    BRIBE_GOLD_MAX: 180,
    BRIBE_FOOD_RATIO: 0.06,
    BRIBE_FOOD_MIN: 150,
    BRIBE_FOOD_MAX: 900,

    // 結盟破裂扣好感／敵視
    ALLIANCE_BROKEN_CREDIT_LOSS: 0,
    ALLIANCE_BROKEN_WARY: true,

    // 感知估計區間（嚴格與真值分開）
    EST_BASE_HALF: 18,
    EST_ENVOY_NARROW: 7,
    EST_INTEL_NARROW: 6,
    EST_MIN_HALF: 5,
    EST_MAX_HALF: 20,
    EST_ROUND_STEP: 5,

    // 歷史保留上限
    MAX_RECENT_OUTCOMES: 4
  };

  Game.Negotiation.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
