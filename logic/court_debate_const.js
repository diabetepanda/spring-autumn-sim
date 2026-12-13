/**
 * logic/court_debate_const.js
 * 4B-5「廷議」專用常數表（Game.CourtDebate.DEFAULT_CONST）。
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
    TOPICS: [
      'ULTIMATUM',
      'DIPLOMACY_PROPOSAL',
      'SUMMIT_INVITE',
      'WAR_DECISION',
      'CRISIS_REBEL_DISASTER'
    ],
    TOPIC_LABELS: {
      ULTIMATUM: '強敵勒索應對廷議',
      DIPLOMACY_PROPOSAL: '邦交和盟廷議',
      SUMMIT_INVITE: '諸侯會盟赴會廷議',
      WAR_DECISION: '興兵邊備廷議',
      CRISIS_REBEL_DISASTER: '內憂災變弭患廷議'
    },
    STANCES: ['HAWK', 'DOVE', 'NEUTRAL'],
    STANCE_LABELS: {
      HAWK: '主戰派',
      DOVE: '主和派',
      NEUTRAL: '中立派'
    },

    // B1. 頻率上限與規模
    DEBATE_MAX_PER_YEAR: 3,
    DEBATE_MIN_SPEAKERS: 3,
    DEBATE_MAX_SPEAKERS: 5,
    DEBATE_REBUTTAL_MIN: 1,
    DEBATE_REBUTTAL_MAX: 2,

    // B2/B3. 建議品質與性格模型參數
    ACCURACY_BASE_MIN: 0.22,
    ACCURACY_ABILITY_WEIGHT: 0.65,
    ACCURACY_LOYALTY_WEIGHT: 0.14,
    CAPABLE_ABILITY_MIN: 68,
    CAPABLE_BONUS: 0.14,
    MEDIOCRE_ABILITY_MAX: 48,
    MEDIOCRE_PENALTY: -0.22,
    FLATTERER_FOLLOW_PROB: 0.88,
    LOYAL_BLUNT_PROB: 0.85,

    // B4. 拍板後果（忠誠、影響力、派系怨氣）
    DEBATE_ADOPT_LOYALTY_GAIN: 5,
    DEBATE_ADOPT_GRIEVANCE_RELIEF: 4,
    DEBATE_ADOPT_INFLUENCE_GAIN: 1,
    DEBATE_REJECT_LOYALTY_LOSS: 2,
    DEBATE_REJECT_GRIEVANCE_GAIN: 3,
    DEBATE_FACTION_STREAK_THRESHOLD: 2,
    DEBATE_FACTION_STREAK_GRIEVANCE: 6,
    DEBATE_FACTION_STREAK_LOYALTY_LOSS: 2,

    // B5. 事後回饋保留上限
    DEBATE_PENDING_RETRO_MAX: 6,
    DEBATE_RETRO_LOG_MAX: 8,
    DEBATE_RETRO_WAR_MONTHS: 6,
    DEBATE_RETRO_CRISIS_MONTHS: 3,

    // 玩家傾向分數邊界
    TENDENCY_HAWK_THRESHOLD: 2,
    TENDENCY_DOVE_THRESHOLD: -2,
    TENDENCY_CLAMP: 6,

    // 各議題選項定義
    TOPIC_OPTIONS: {
      ULTIMATUM: [
        { id: 'NEGOTIATE', label: '遣使談判周旋', stance: 'NEUTRAL' },
        { id: 'REJECT', label: '斷然拒絕備戰', stance: 'HAWK' },
        { id: 'ACCEPT', label: '屈從保境息兵', stance: 'DOVE' }
      ],
      DIPLOMACY_PROPOSAL: [
        { id: 'ACCEPT', label: '應允其請', stance: 'DOVE' },
        { id: 'NEGOTIATE', label: '遣使議定細節', stance: 'NEUTRAL' },
        { id: 'REJECT', label: '堅拒不從', stance: 'HAWK' }
      ],
      SUMMIT_INVITE: [
        { id: 'ATTEND', label: '如期赴會折衝', stance: 'NEUTRAL' },
        { id: 'DECLINE', label: '辭卻不赴強兵自守', stance: 'HAWK' }
      ],
      WAR_DECISION: [
        { id: 'DECLARE_WAR', label: '興師問罪開戰', stance: 'HAWK' },
        { id: 'FORTIFY', label: '築城練兵固守', stance: 'NEUTRAL' },
        { id: 'HOLD', label: '按兵不動觀變', stance: 'DOVE' }
      ],
      CRISIS_REBEL_DISASTER: [
        { id: 'RELIEF', label: '開倉賑撫安民', stance: 'DOVE' },
        { id: 'CONSERVE', label: '節用固本整飭', stance: 'NEUTRAL' },
        { id: 'SUPPRESS', label: '增稅嚴令彈壓', stance: 'HAWK' }
      ]
    },

    // 真相鍵隔離清單（絕不可出現在 perception 或 courtDebateView）
    DEBATE_TRUTH_ONLY_KEYS: [
      'optionScores', 'bestOptionId', 'speakerCorrect', 'speakerRoleTruth', 'trueUtility'
    ]
  };

  Game.CourtDebate.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
