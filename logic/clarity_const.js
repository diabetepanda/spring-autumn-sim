/**
 * logic/clarity_const.js
 * 4B-1 資訊清楚化（D-044～D-048）顯示用常數與文案。
 * 純資料、深凍結。不改任何既有戰爭／朝堂／收成公式。
 * 嚴禁使用非決定性來源或接觸 DOM。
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
    // D-044 守城建議：只吃感知資料，沿用攻城模擬，500 人一檔、守住機率目標七成
    GARRISON_THREAT_HOPS: 2,
    GARRISON_HOLD_TARGET: 0.7,
    GARRISON_TROOP_STEP: 500,
    GARRISON_MAX_TIERS: 24,
    GARRISON_ADVICE_RUNS: 24,
    GARRISON_MAX_CALCS_PER_VIEW: 6,
    // 來犯方糧草只作供給假設，禁止讀他國真實存糧
    GARRISON_ASSUMED_THREAT_FOOD: 80000,
    GARRISON_UNKNOWN_TEXT: '建議兵力：不詳（缺乏鄰境情報）',

    // D-046 效果白話模板（{pct}{amount}{raw}{before}{after}）
    COPY_HARVEST_BONUS: '每年糧食收成多 {pct}%，以你現有領地約每年多 {amount} 石',
    COPY_HARVEST_PENALTY: '當年糧食收成少 {pct}%，以你現有領地約每年少 {amount} 石',
    COPY_HARVEST_CAPPED: '收成加成已達上限，以你現有領地今年不會再多收糧食',
    COPY_POP_PCT: '戶口約增 {pct}%，以你現有戶口約多 {amount} 人',
    COPY_BORDER_DEFENSE: '邊城守備係數提高 {raw}，以你邊境城現況約從 {before} 升至 {after}',
    COPY_FORTIFY: '此城守備係數提高 {raw}，約從 {before} 升至 {after}',

    // D-047 朝堂局勢（只用於顯示）
    SITUATION_MAX_FACTIONS: 3,
    SITUATION_MAX_TASKS: 2,
    SITUATION_FACTION_NAMES: 4,
    ACCUSATION_TEMPLATE_IDS: ['C01', 'C04', 'P03'],
    ACCUSATION_LABELS: { C01: '彈劾', C04: '舉報', P03: '密奏' },

    // 證據強弱只吃玩家已見資料：奏報核實、已抵達徵兆、已確認的朝堂關係
    EVIDENCE_MIN_VERIFIED: 2,
    EVIDENCE_GOOD_ACC: 0.66,
    EVIDENCE_GOOD_POINTS: 2,
    EVIDENCE_FAIR_ACC: 0.45,
    EVIDENCE_FAIR_POINTS: 1,
    EVIDENCE_SIGN_MANY: 2,
    EVIDENCE_SIGN_MANY_POINTS: 2,
    EVIDENCE_SIGN_ONE_POINTS: 1,
    EVIDENCE_CONFIRMED_POINTS: 1,
    EVIDENCE_CREDIBLE_SCORE: 2,
    EVIDENCE_SOLID_SCORE: 4
  };

  Game.Clarity = Game.Clarity || {};
  Game.Clarity.DEFAULT_CONST = deepFreeze(DEFAULT_CONST);
})(window.Game);
