/**
 * tests/test_turn_health.js
 * 第二階段自動化測試 16（健康度模擬）：
 * - HEALTH_TEST_SEEDS（50）個種子各推進 HEALTH_TEST_MONTHS（120）個月
 * - 全程零 NaN、零負存糧、零人口歸零
 * - 年均事件數落在 [EVENTS_PER_YEAR_MIN, EVENTS_PER_YEAR_MAX]
 * - 平均每次快轉推進月數落在 [FF_AVG_MIN, FF_AVG_MAX]
 * - 報告最大存檔位元組數與執行耗時（秒），所有門檻一律讀 CONST。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function simulateOneSeed(seedIndex, B, T) {
    var seed = 'HEALTH_50_SEED_' + String(seedIndex + 1);
    var gen = Game.WorldGen.generatePlayableWorld(seed, B);
    if (!gen.ok || !gen.world) {
      return { ok: false, seed: seed, error: '世界生成失敗：' + gen.error };
    }
    var world = gen.world;
    var worldHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(world));
    var majorIds = Object.keys(world.truth.countries).sort();
    var playerId = majorIds[seedIndex % majorIds.length];
    var travelCache = Game.Turn._calendar.buildPlayerTravelCache(world, playerId, B);
    var state = Game.Turn.initDynamicState(world, playerId, B, T);

    var targetMonths = T.HEALTH_TEST_MONTHS;
    var lastYearStartMonth = targetMonths - B.MONTHS_PER_YEAR + 1;
    var elapsedMonths = 0;
    var ffStretches = 0;
    var ffMonthsSum = 0;
    var currentStretch = 0;
    var anomalies = [];
    var lastYearFamineSet = {};
    var lastYearFamineCountryMonths = 0;
    var lastYearTotalCountryMonths = 0;

    while (elapsedMonths < targetMonths) {
      currentStretch += 1;
      var stepRes = Game.Turn.stepOneMonth(world, state, playerId, B, T, {
        travelCache: travelCache,
        isFastForward: true,
        consecutiveMonths: currentStretch
      });
      if (!stepRes.ok) {
        anomalies.push(seed + ' 第 ' + (elapsedMonths + 1) + ' 月驗證失敗：' + stepRes.message);
        break;
      }
      state = stepRes.nextState;
      elapsedMonths += 1;

      if (elapsedMonths >= lastYearStartMonth) {
        var cIdx;
        for (cIdx = 0; cIdx < majorIds.length; cIdx += 1) {
          var cidK = majorIds[cIdx];
          if (state.countries[cidK] && state.countries[cidK].inFamine) {
            lastYearFamineSet[cidK] = true;
            lastYearFamineCountryMonths += 1;
          }
        }
        lastYearTotalCountryMonths += majorIds.length;
      }

      if (stepRes.stopReasons.length > 0 || currentStretch >= T.FAST_FORWARD_MAX_MONTHS) {
        ffStretches += 1;
        ffMonthsSum += currentStretch;
        currentStretch = 0;
      }
    }

    if (currentStretch > 0) {
      ffStretches += 1;
      ffMonthsSum += currentStretch;
    }

    // 計算第 120 月底完整存檔封套大小（UTF-8 位元組）
    var payload = {
      inputSeed: world.meta.inputSeed,
      actualSeed: world.meta.actualSeed,
      attempt: world.meta.attempt,
      generatorVersion: Game.WorldGen.GENERATOR_VERSION,
      worldHash: worldHash,
      playerCountryId: playerId,
      year: state.year,
      month: state.month,
      dynamicState: state
    };
    var canonicalPayload = Game.Serialize.canonicalStringify(payload);
    var envelope = {
      schemaVersion: Game.Storage.SCHEMA_VERSION,
      savedAt: '2026-12-06T00:00:00.000Z',
      checksum: Game.Serialize.crc32(canonicalPayload),
      payload: payload
    };
    var saveBytes = Game.Serialize.utf8ByteLength(Game.Serialize.canonicalStringify(envelope));

    return {
      ok: anomalies.length === 0 && elapsedMonths === targetMonths,
      seed: seed,
      eventCount: state.truthEvents.length,
      ffStretches: ffStretches,
      ffMonthsSum: ffMonthsSum,
      saveBytes: saveBytes,
      lastYearFamineCountries: Object.keys(lastYearFamineSet).length,
      totalMajorCountries: majorIds.length,
      lastYearFamineCountryMonths: lastYearFamineCountryMonths,
      lastYearTotalCountryMonths: lastYearTotalCountryMonths,
      anomalies: anomalies
    };
  }

  function runHealth50Async(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var totalSeeds = T.HEALTH_TEST_SEEDS;
    var monthsPerSeed = T.HEALTH_TEST_MONTHS;
    var startMs = nowMs();
    var chunkSize = 5;
    var idx = 0;

    var totalEvents = 0;
    var totalFFStretches = 0;
    var totalFFMonths = 0;
    var maxSaveBytes = 0;
    var maxSaveSeed = '';
    var lastYearFamineCountriesSum = 0;
    var lastYearMajorCountriesSum = 0;
    var lastYearFamineCountryMonthsSum = 0;
    var lastYearTotalCountryMonthsSum = 0;
    var anomalies = [];
    var completedSeeds = 0;

    function runChunk() {
      var end = Math.min(totalSeeds, idx + chunkSize);
      var i;
      for (i = idx; i < end; i += 1) {
        var r = simulateOneSeed(i, B, T);
        if (!r.ok) {
          anomalies.push(r.error || (r.anomalies || []).join('；'));
        } else {
          completedSeeds += 1;
          totalEvents += r.eventCount;
          totalFFStretches += r.ffStretches;
          totalFFMonths += r.ffMonthsSum;
          lastYearFamineCountriesSum += r.lastYearFamineCountries;
          lastYearMajorCountriesSum += r.totalMajorCountries;
          lastYearFamineCountryMonthsSum += r.lastYearFamineCountryMonths;
          lastYearTotalCountryMonthsSum += r.lastYearTotalCountryMonths;
          if (r.saveBytes > maxSaveBytes) {
            maxSaveBytes = r.saveBytes;
            maxSaveSeed = r.seed;
          }
        }
      }

      idx = end;
      if (typeof onProgress === 'function') {
        onProgress(idx, totalSeeds);
      }
      if (idx < totalSeeds) {
        setTimeout(runChunk, 0);
        return;
      }

      var elapsedSeconds = (nowMs() - startMs) / 1000;
      var totalYears = completedSeeds * (monthsPerSeed / B.MONTHS_PER_YEAR);
      var avgEventsPerYear = totalYears > 0 ? totalEvents / totalYears : 0;
      var avgFastForwardMonths = totalFFStretches > 0 ? totalFFMonths / totalFFStretches : 0;
      var year10FamineShare = lastYearMajorCountriesSum > 0
        ? lastYearFamineCountriesSum / lastYearMajorCountriesSum
        : 0;
      var year10FamineShareAvg = lastYearTotalCountryMonthsSum > 0
        ? lastYearFamineCountryMonthsSum / lastYearTotalCountryMonthsSum
        : 0;

      var eventsInRange = avgEventsPerYear >= T.EVENTS_PER_YEAR_MIN && avgEventsPerYear <= T.EVENTS_PER_YEAR_MAX;
      var ffInRange = avgFastForwardMonths >= T.FF_AVG_MIN && avgFastForwardMonths <= T.FF_AVG_MAX;
      var famineShareOk = year10FamineShare <= T.FAMINE_SHARE_MAX;
      var maxSaveLimit = (Game.Court && Game.Court.DEFAULT_CONST && Game.Court.DEFAULT_CONST.MAX_SAVE_BYTES_TARGET)
        ? Game.Court.DEFAULT_CONST.MAX_SAVE_BYTES_TARGET
        : Game.Storage.SIZE_WARN_BYTES;
      var saveUnder4MB = maxSaveBytes <= maxSaveLimit;

      onComplete({
        pass: anomalies.length === 0 && completedSeeds === totalSeeds &&
          eventsInRange && ffInRange && famineShareOk && saveUnder4MB,
        totalSeeds: totalSeeds,
        completedSeeds: completedSeeds,
        monthsPerSeed: monthsPerSeed,
        totalEvents: totalEvents,
        avgEventsPerYear: avgEventsPerYear,
        eventsMin: T.EVENTS_PER_YEAR_MIN,
        eventsMax: T.EVENTS_PER_YEAR_MAX,
        eventsInRange: eventsInRange,
        avgFastForwardMonths: avgFastForwardMonths,
        ffMin: T.FF_AVG_MIN,
        ffMax: T.FF_AVG_MAX,
        ffInRange: ffInRange,
        year10FamineShare: year10FamineShare,
        year10FamineShareAvg: year10FamineShareAvg,
        famineShareMax: T.FAMINE_SHARE_MAX,
        famineShareOk: famineShareOk,
        maxSaveBytes: maxSaveBytes,
        maxSaveSeed: maxSaveSeed,
        saveWarnBytes: Game.Storage.SIZE_WARN_BYTES,
        saveUnder4MB: saveUnder4MB,
        elapsedSeconds: elapsedSeconds,
        anomalies: anomalies
      });
    }

    setTimeout(runChunk, 0);
  }

  globalScope.GameTestTurnHealth = {
    runHealth50Async: runHealth50Async,
    simulateOneSeed: simulateOneSeed
  };
})(window);
