/**
 * logic/worldgen_internal.js
 * 背景小邦宗主庇護與各國內部隱憂配置（由 worldgen_diplomacy.js 呼叫）。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  var RISK_TEMPLATES = [
    { clueTag: 'risk_regent', desc: '卿大夫掌兵權日久，朝堂政令漸出私門' },
    { clueTag: 'risk_succession', desc: '儲君未定而諸公子各結黨羽，宮廷暗流湧動' },
    { clueTag: 'risk_clan', desc: '公室旁支封邑坐大，常託病不赴朝會' },
    { clueTag: 'risk_unrest', desc: '連年築城徵發甚急，國人私語怨望' }
  ];

  function compareIds(a, b) {
    if (a < b) {
      return -1;
    }
    if (a > b) {
      return 1;
    }
    return 0;
  }

  function assignMinorsAndRisks(rng, truthCountries, minorStates, feuds, isWedgeMap, trueAllyCount, C) {
    var majorIds = Object.keys(truthCountries).sort(compareIds);
    var minorIds = Object.keys(minorStates).sort(compareIds);
    var vassalAssigned = {};
    var i;

    for (i = 0; i < minorIds.length; i += 1) {
      var ms = minorStates[minorIds[i]];
      var anc = truthCountries[ms.anchorCountryId];
      if (anc && anc.tier <= C.STRONG_TIER_MAX && !vassalAssigned[anc.id] && rng.bool(0.75)) {
        ms.protectorId = anc.id;
        ms.protectorSincere = !anc.expansionist && rng.bool(0.6);
        ms.vassal = true;
        ms.loyal = true;
        vassalAssigned[anc.id] = true;
      } else if (anc && anc.tier <= C.STRONG_TIER_MAX && rng.bool(0.35)) {
        ms.protectorId = anc.id;
        ms.protectorSincere = true;
        ms.vassal = false;
      }
    }

    for (i = 0; i < majorIds.length; i += 1) {
      var mc = truthCountries[majorIds[i]];
      var risks = [];
      var tight = (mc.foodYield / (mc.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR)) < C.FOOD_TIGHT_MAX;
      var hasFeud = feuds[mc.id].length > 0;

      if (mc.tier <= C.STRONG_TIER_MAX) {
        var r1Pick = rng.pick(RISK_TEMPLATES);
        risks.push({
          severity: C.RISK_SEVERE,
          clueTag: r1Pick.clueTag,
          summary: r1Pick.desc
        });
        if (trueAllyCount[mc.id] >= 2) {
          var r2Pick = RISK_TEMPLATES[(RISK_TEMPLATES.indexOf(r1Pick) + 1) % RISK_TEMPLATES.length];
          risks.push({ severity: C.RISK_SEVERE, clueTag: r2Pick.clueTag, summary: r2Pick.desc });
        }
      } else if (mc.tier === 3) {
        if ((!tight && !hasFeud) || trueAllyCount[mc.id] > 0) {
          var r3Pick = rng.pick(RISK_TEMPLATES);
          risks.push({
            severity: C.RISK_SEVERE,
            clueTag: r3Pick.clueTag,
            summary: r3Pick.desc
          });
        }
      } else {
        if ((!tight && !hasFeud && !isWedgeMap[mc.id]) || trueAllyCount[mc.id] > 0) {
          var r4Pick = rng.pick(RISK_TEMPLATES);
          risks.push({
            severity: C.RISK_SEVERE,
            clueTag: r4Pick.clueTag,
            summary: r4Pick.desc
          });
        }
      }
      mc.internalRisks = risks;
    }
  }

  Game.WorldGen._internal = {
    assignMinorsAndRisks: assignMinorsAndRisks
  };
})(window.Game);
