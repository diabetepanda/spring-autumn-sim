/**
 * logic/balance_public.js
 * 公開檔案線索與隔離檢查（V1~V3）：
 * - V1：致命威脅 D1、D4、D6 於公開檔案必須留有對應線索 clueTag
 * - V2：公開檔案不可說謊（不得無中生有或相反陳述）
 * - V3：公開資料不可夾帶任何真相欄位名稱或真相專屬值
 * 嚴格遵守 S4：除 0、1、-1 外不得出現任何數字字面值。
 */
(function (Game) {
  'use strict';

  var TRUTH_ONLY_FIELD_KEYS = [
    'truth',
    'ambitionLevel',
    'expansionist',
    'expansionTargetId',
    'expansionTargets',
    'effective',
    'sincere',
    'sincereSuzerain',
    'secretCollusion',
    'annexAmbition',
    'loyalty',
    'hiddenMotives',
    'internalRisks',
    'severity',
    'feuds',
    'troops',
    'foodStock',
    'foodYield',
    'population',
    'secretTokens'
  ];

  function containsValue(list, target) {
    return list.indexOf(target) !== -1;
  }

  function hasTruthRelationClaim(truth, countryId, pr, M) {
    var targetId = pr.targetId;
    var rel = M.getRelation(truth, countryId, targetId);
    var rev = M.getRelation(truth, targetId, countryId);
    if (pr.type === 'alliance') {
      return M.hasFormalAlliance(truth, countryId, targetId);
    }
    if (pr.type === 'suzerain') {
      return Boolean((rel && rel.suzerain === true) || (rev && rev.vassal === true));
    }
    if (pr.type === 'vassal') {
      return Boolean((rel && rel.vassal === true) || (rev && rev.suzerain === true));
    }
    if (pr.type === 'marriage') {
      return Boolean((rel && rel.marriage === true) || (rev && rev.marriage === true));
    }
    if (pr.type === 'hostage') {
      return Boolean((rel && rel.hostage === true) || (rev && rev.hostage === true));
    }
    if (pr.type === 'feud') {
      return M.hasFeudDirected(truth, countryId, targetId) || M.hasFeudDirected(truth, targetId, countryId);
    }
    if (pr.type === 'hostile') {
      return M.isHostileOrFeud(truth, countryId, targetId) || M.isHostileOrFeud(truth, targetId, countryId);
    }
    if (pr.type === 'friendly') {
      return Boolean((rel && rel.friendly === true) || (rev && rev.friendly === true) || M.hasMutualPeace(truth, countryId, targetId));
    }
    return false;
  }

  function scanObjectForTruthLeaks(obj, secretTokens) {
    if (obj === null || typeof obj !== 'object') {
      if (typeof obj === 'string' && secretTokens && secretTokens.length > 0) {
        var i;
        for (i = 0; i < secretTokens.length; i += 1) {
          if (secretTokens[i] && obj.indexOf(secretTokens[i]) !== -1) {
            return true;
          }
        }
      }
      return false;
    }
    if (Array.isArray(obj)) {
      var k;
      for (k = 0; k < obj.length; k += 1) {
        if (scanObjectForTruthLeaks(obj[k], secretTokens)) {
          return true;
        }
      }
      return false;
    }
    var keys = Object.keys(obj);
    var idx;
    for (idx = 0; idx < keys.length; idx += 1) {
      var key = keys[idx];
      if (TRUTH_ONLY_FIELD_KEYS.indexOf(key) !== -1) {
        return true;
      }
      if (scanObjectForTruthLeaks(obj[key], secretTokens)) {
        return true;
      }
    }
    return false;
  }

  /**
   * 執行公開檔案線索與隔離檢查 V1~V3
   */
  function evaluatePublicChecks(world, countryId, disadvantages, C) {
    var M = Game.Balance._metrics;
    var truth = world.truth;
    var c = truth.countries[countryId];
    var pubCountry = world.public && world.public.countries ? world.public.countries[countryId] : null;
    var clueTags = pubCountry && Array.isArray(pubCountry.clueTags) ? pubCountry.clueTags : [];
    var checks = [];
    var i;

    var vOnePass = Boolean(pubCountry);
    if (vOnePass && containsValue(disadvantages, 'D1')) {
      if (!containsValue(clueTags, 'threat_strong_enemy')) {
        vOnePass = false;
      }
    }
    if (vOnePass && containsValue(disadvantages, 'D4')) {
      var risks = Array.isArray(c.internalRisks) ? c.internalRisks : [];
      for (i = 0; i < risks.length; i += 1) {
        if (risks[i] && risks[i].severity >= C.RISK_SEVERE) {
          if (!risks[i].clueTag || !containsValue(clueTags, risks[i].clueTag)) {
            vOnePass = false;
            break;
          }
        }
      }
    }
    if (vOnePass && containsValue(disadvantages, 'D6')) {
      if (!containsValue(clueTags, 'suzerain_ambition')) {
        vOnePass = false;
      }
    }
    checks.push({ id: 'V1', value: vOnePass ? 1 : 0, threshold: 1, pass: vOnePass });

    var vTwoPass = Boolean(pubCountry);
    if (vTwoPass) {
      var pubRels = Array.isArray(pubCountry.relations) ? pubCountry.relations : [];
      for (i = 0; i < pubRels.length; i += 1) {
        if (!hasTruthRelationClaim(truth, countryId, pubRels[i], M)) {
          vTwoPass = false;
          break;
        }
      }
    }
    if (vTwoPass && pubCountry && pubCountry.tier !== c.tier) {
      vTwoPass = false;
    }
    checks.push({ id: 'V2', value: vTwoPass ? 1 : 0, threshold: 1, pass: vTwoPass });

    var tokens = Array.isArray(c.secretTokens) ? c.secretTokens : [];
    var leaked = pubCountry ? scanObjectForTruthLeaks(pubCountry, tokens) : false;
    checks.push({ id: 'V3', value: leaked ? 1 : 0, threshold: 0, pass: !leaked });

    return checks;
  }

  Game.Balance._public = {
    TRUTH_ONLY_FIELD_KEYS: TRUTH_ONLY_FIELD_KEYS,
    scanObjectForTruthLeaks: scanObjectForTruthLeaks,
    evaluatePublicChecks: evaluatePublicChecks
  };
})(window.Game);
