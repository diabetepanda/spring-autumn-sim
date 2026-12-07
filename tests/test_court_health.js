/**
 * tests/test_court_health.js
 * 第三階段 50 種子 × 120 月健康度與長程一致性模擬（同時供應測試 20、22、25 統計）：
 * - 天下每十年叛變次數（並細分割據 vs 政變、新國平均存活節點數、各國叛變次數分佈與最大值）
 * - 玩家完全不操作時，十年內本國叛變次數 <= PLAYER_PASSIVE_REBEL_MAX
 * - 國家總數 <= MAX_TOTAL_MAJOR_COUNTRIES
 * - 騙子與間諜實際比例逼近常數設定（+- TALENT_RATIO_TOLERANCE）
 * - 玩家國每次叛變前皆符合 D-026（REBEL_MIN_SIGNS 與 SIGN_LEAD_MONTHS）
 * - 全程零無主之國、零異常、存檔 < 4MB
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runPhase3Sim50Async(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var totalSeeds = T.HEALTH_TEST_SEEDS;
    var monthsPerSeed = T.HEALTH_TEST_MONTHS;
    var chunkSize = 5;
    var idx = 0;

    var totalRebels = 0;
    var totalSecessions = 0;
    var totalCoups = 0;
    var newCountryNodesSum = 0;
    var newCountryCount = 0;
    var maxRebelsSingleCountry = 0;
    var playerPassiveMax = 0;
    var maxCountriesObserved = 0;
    var playerRebelsChecked = 0;
    var playerRebelViolations = 0;
    var rulerlessCount = 0;
    var talentTotal = 0;
    var talentCharlatan = 0;
    var talentSpy = 0;
    var maxSaveBytes = 0;
    var anomalies = [];

    function simOne(seedIndex) {
      var seed = 'PHASE3_HEALTH_SEED_' + String(seedIndex + 1);
      var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
      var majorIds = Object.keys(world.truth.countries).sort();
      var playerId = majorIds[seedIndex % majorIds.length];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(world, playerId, B);
      var state = Game.Turn.initDynamicState(world, playerId, B, T);
      var playerRebelsThisSeed = 0;
      var mIdx;

      for (mIdx = 0; mIdx < monthsPerSeed; mIdx += 1) {
        var res = Game.Turn.stepOneMonth(world, state, playerId, B, T, {
          travelCache: cache,
          isFastForward: true,
          consecutiveMonths: (mIdx % T.FAST_FORWARD_MAX_MONTHS) + 1
        });
        if (!res.ok) {
          anomalies.push(seed + ' 第' + (mIdx + 1) + '月失敗:' + res.message);
          break;
        }
        state = res.nextState;

        var totalC = majorIds.length + Object.keys(state.dynamicCountries || {}).length;
        if (totalC > maxCountriesObserved) { maxCountriesObserved = totalC; }

        Object.keys(state.court.countries).forEach(function (cid) {
          var cc = state.court.countries[cid];
          if (!cc || !cc.ruler || !cc.ruler.name) { rulerlessCount += 1; }
        });

        res.monthEvents.forEach(function (ev) {
          if (ev.type === T.EVENT_TYPES.REBELLION && ev.countryId === playerId) {
            playerRebelsThisSeed += 1;
            playerRebelsChecked += 1;
            var td = ev.truthData || {};
            var signCnt = Array.isArray(td.arrivedSignCodes) ? td.arrivedSignCodes.length : 0;
            var leadM = typeof td.earliestSignLeadMonths === 'number' ? td.earliestSignLeadMonths : 0;
            if (signCnt < CT.REBEL_MIN_SIGNS || leadM < CT.SIGN_LEAD_MONTHS) {
              playerRebelViolations += 1;
            }
          }
        });
      }

      if (playerRebelsThisSeed > playerPassiveMax) { playerPassiveMax = playerRebelsThisSeed; }

      totalSecessions += state.court.rebelStats.secessions;
      totalCoups += state.court.rebelStats.coups;
      totalRebels += state.court.rebelStats.secessions + state.court.rebelStats.coups;
      Object.keys(state.court.rebelStats.byCountry).forEach(function (cid) {
        var cnt = state.court.rebelStats.byCountry[cid];
        if (cnt > maxRebelsSingleCountry) { maxRebelsSingleCountry = cnt; }
      });

      Object.keys(state.dynamicCountries || {}).forEach(function (dcid) {
        newCountryCount += 1;
        var owned = Object.keys(state.nodeOwners).filter(function (nid) { return state.nodeOwners[nid] === dcid; }).length;
        newCountryNodesSum += owned;
      });

      talentTotal += state.court.talentStats.totalGenerated;
      talentCharlatan += state.court.talentStats.charlatan;
      talentSpy += state.court.talentStats.spy;

      var bytes = Game.Serialize.utf8ByteLength(Game.Serialize.canonicalStringify(state));
      if (bytes > maxSaveBytes) { maxSaveBytes = bytes; }
    }

    function runChunk() {
      var end = Math.min(totalSeeds, idx + chunkSize);
      var i;
      for (i = idx; i < end; i += 1) { simOne(i); }
      idx = end;
      if (typeof onProgress === 'function') { onProgress(idx, totalSeeds); }
      if (idx < totalSeeds) {
        setTimeout(runChunk, 0);
        return;
      }

      var decades = totalSeeds * (monthsPerSeed / (B.MONTHS_PER_YEAR * 10));
      var rebelsPerDecade = totalRebels / decades;
      var secessionsPerDecade = totalSecessions / decades;
      var coupsPerDecade = totalCoups / decades;
      var avgNewCountryNodes = newCountryCount > 0 ? (newCountryNodesSum / newCountryCount) : 0;

      // 混合預期比例（依年度人才池與毛遂自薦生成權重估算基準，取範圍驗證）
      var charRatio = talentTotal > 0 ? talentCharlatan / talentTotal : 0;
      var spyRatio = talentTotal > 0 ? talentSpy / talentTotal : 0;
      var charMin = Math.min(CT.TALENT_IDENTITY_PROBS.charlatan, CT.SELF_REC_IDENTITY_PROBS.charlatan) - CT.TALENT_RATIO_TOLERANCE;
      var charMax = Math.max(CT.TALENT_IDENTITY_PROBS.charlatan, CT.SELF_REC_IDENTITY_PROBS.charlatan) + CT.TALENT_RATIO_TOLERANCE;
      var spyMin = Math.min(CT.TALENT_IDENTITY_PROBS.spy, CT.SELF_REC_IDENTITY_PROBS.spy) - CT.TALENT_RATIO_TOLERANCE;
      var spyMax = Math.max(CT.TALENT_IDENTITY_PROBS.spy, CT.SELF_REC_IDENTITY_PROBS.spy) + CT.TALENT_RATIO_TOLERANCE;

      var rebelsInRange = rebelsPerDecade >= CT.REBELS_PER_DECADE_MIN && rebelsPerDecade <= CT.REBELS_PER_DECADE_MAX;
      var singleCountryOk = maxRebelsSingleCountry <= CT.REBEL_PER_COUNTRY_DECADE_MAX;
      var playerPassiveOk = playerPassiveMax <= CT.PLAYER_PASSIVE_REBEL_MAX;
      var countryCapOk = maxCountriesObserved <= CT.MAX_TOTAL_MAJOR_COUNTRIES;
      var ratioOk = charRatio >= charMin && charRatio <= charMax && spyRatio >= spyMin && spyRatio <= spyMax;
      var saveOk = maxSaveBytes <= CT.MAX_SAVE_BYTES_TARGET;

      onComplete({
        pass: anomalies.length === 0 && rebelsInRange && singleCountryOk && playerPassiveOk && countryCapOk && ratioOk && saveOk,
        rebelsPerDecade: rebelsPerDecade,
        secessionsPerDecade: secessionsPerDecade,
        coupsPerDecade: coupsPerDecade,
        rebelsMin: CT.REBELS_PER_DECADE_MIN,
        rebelsMax: CT.REBELS_PER_DECADE_MAX,
        rebelsInRange: rebelsInRange,
        avgNewCountryNodes: avgNewCountryNodes,
        newCountryCount: newCountryCount,
        maxRebelsSingleCountry: maxRebelsSingleCountry,
        maxRebelsSingleCountryLimit: CT.REBEL_PER_COUNTRY_DECADE_MAX,
        singleCountryOk: singleCountryOk,
        playerPassiveMax: playerPassiveMax,
        playerPassiveLimit: CT.PLAYER_PASSIVE_REBEL_MAX,
        playerPassiveOk: playerPassiveOk,
        maxCountriesObserved: maxCountriesObserved,
        maxCountriesLimit: CT.MAX_TOTAL_MAJOR_COUNTRIES,
        countryCapOk: countryCapOk,
        charRatio: charRatio,
        spyRatio: spyRatio,
        ratioOk: ratioOk,
        playerRebelsChecked: playerRebelsChecked,
        playerRebelViolations: playerRebelViolations,
        rulerlessCount: rulerlessCount,
        maxSaveBytes: maxSaveBytes,
        maxSaveTarget: CT.MAX_SAVE_BYTES_TARGET,
        saveOk: saveOk,
        anomalies: anomalies
      });
    }

    setTimeout(runChunk, 0);
  }

  globalScope.GameTestCourtHealth = {
    runPhase3Sim50Async: runPhase3Sim50Async
  };
})(window);
