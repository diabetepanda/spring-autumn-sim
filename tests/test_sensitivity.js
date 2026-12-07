/**
 * tests/test_sensitivity.js
 * 常數敏感度測試（PLAYABILITY_CHECK.md v0.4 第 11 節第 2 點）：
 * 對常數表中每一個檢查常數各推兩次極端，兩端都必須成立：
 * - 嚴格端：至少一個原本沒有該編號失敗的世界，failedIds 新增該編號
 * - 寬鬆端：至少一個原本在該編號失敗的世界，該編號從 failedIds 消失（不論整個世界是否通過）
 * - 無單一對應編號之係數／權重常數：兩端各使至少一個世界的任一檢查編號判定改變
 * - 每個常數記錄：常數名、使用的世界名、翻轉編號、推極端前後對應數值
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function clone(obj) {
    return Game.Serialize.deepClone(obj);
  }

  function worldLabel(w, idx) {
    return (w && (w._worldName || (w.meta && w.meta.inputSeed))) || ('WORLD_' + idx);
  }

  function extractMetricForCheck(res, checkId) {
    if (!checkId) {
      return res.failedIds.join(',') || 'PASS';
    }
    var i;
    if (res.world) {
      for (i = 0; i < res.world.length; i += 1) {
        if (res.world[i].id === checkId) {
          var v = res.world[i].value;
          return typeof v === 'number' ? Number(v.toFixed(4)) : JSON.stringify(v);
        }
      }
    }
    var cKeys = Object.keys(res.countries || {}).sort();
    var targetVals = [];
    for (i = 0; i < cKeys.length; i += 1) {
      var cr = res.countries[cKeys[i]];
      var j;
      for (j = 0; j < cr.checks.length; j += 1) {
        if (cr.checks[j].id === checkId && !cr.checks[j].pass) {
          var cv = cr.checks[j].value;
          targetVals.push(cKeys[i] + ':' + (typeof cv === 'number' ? Number(cv.toFixed(4)) : JSON.stringify(cv)));
        }
      }
    }
    if (targetVals.length > 0) {
      return targetVals[0];
    }
    // 全部通過時取極端代表值
    if (cKeys.length > 0) {
      for (i = 0; i < cKeys.length; i += 1) {
        var first = res.countries[cKeys[i]].checks.filter(function (c) { return c.id === checkId; })[0];
        if (first) {
          return cKeys[i] + ':' + (typeof first.value === 'number' ? Number(first.value.toFixed(4)) : JSON.stringify(first.value));
        }
      }
    }
    return '-';
  }

  function findStrictFlip(worlds, getBase, mutatedConst, expectedId) {
    var i;
    for (i = 0; i < worlds.length; i += 1) {
      var w = worlds[i];
      var baseRes = getBase(w);
      var mutRes = Game.Balance.check(w, mutatedConst);

      if (expectedId) {
        if (baseRes.failedIds.indexOf(expectedId) === -1 && mutRes.failedIds.indexOf(expectedId) !== -1) {
          return {
            ok: true,
            worldName: worldLabel(w, i),
            flippedId: expectedId,
            beforeVal: extractMetricForCheck(baseRes, expectedId),
            afterVal: extractMetricForCheck(mutRes, expectedId)
          };
        }
      } else {
        var added = mutRes.failedIds.filter(function (id) {
          return baseRes.failedIds.indexOf(id) === -1;
        });
        if (added.length > 0) {
          return {
            ok: true,
            worldName: worldLabel(w, i),
            flippedId: added[0],
            beforeVal: extractMetricForCheck(baseRes, added[0]),
            afterVal: extractMetricForCheck(mutRes, added[0])
          };
        }
      }
    }
    return { ok: false, worldName: '-', flippedId: expectedId || '-', beforeVal: '-', afterVal: '-' };
  }

  function findLenientFlip(worlds, getBase, mutatedConst, expectedId) {
    var i;
    for (i = 0; i < worlds.length; i += 1) {
      var w = worlds[i];
      var baseRes = getBase(w);
      var mutRes = Game.Balance.check(w, mutatedConst);

      if (expectedId) {
        if (baseRes.failedIds.indexOf(expectedId) !== -1 && mutRes.failedIds.indexOf(expectedId) === -1) {
          return {
            ok: true,
            worldName: worldLabel(w, i),
            flippedId: expectedId,
            beforeVal: extractMetricForCheck(baseRes, expectedId),
            afterVal: extractMetricForCheck(mutRes, expectedId)
          };
        }
      } else {
        var removed = baseRes.failedIds.filter(function (id) {
          return mutRes.failedIds.indexOf(id) === -1;
        });
        if (removed.length > 0) {
          return {
            ok: true,
            worldName: worldLabel(w, i),
            flippedId: removed[0],
            beforeVal: extractMetricForCheck(baseRes, removed[0]),
            afterVal: extractMetricForCheck(mutRes, removed[0])
          };
        }
      }
    }
    return { ok: false, worldName: '-', flippedId: expectedId || '-', beforeVal: '-', afterVal: '-' };
  }

  function buildWorldPool(baseGoodWorlds, baseBadWorlds) {
    var pool = [];
    baseGoodWorlds.forEach(function (g) {
      g.world._worldName = g.id;
      pool.push(g.world);
    });
    baseBadWorlds.forEach(function (b) {
      b.world._worldName = b.id;
      pool.push(b.world);
    });
    if (globalScope.GameTestBoundaryFixtures) {
      globalScope.GameTestBoundaryFixtures.getBoundaryWorlds().forEach(function (bw) {
        pool.push(bw);
      });
    }
    return pool;
  }

  function runSensitivitySuite(baseGoodWorlds, baseBadWorlds) {
    var C0 = Game.Balance.DEFAULT_CONST;
    var allWorlds = buildWorldPool(baseGoodWorlds, baseBadWorlds);

    var baseCache = new WeakMap();
    function getBase(w) {
      if (!baseCache.has(w)) {
        baseCache.set(w, Game.Balance.check(w, C0));
      }
      return baseCache.get(w);
    }

    var seasonKeys = Object.keys(C0.SEASON_COEF);
    var maxSeason = seasonKeys[0];
    var minSeason = seasonKeys[0];
    seasonKeys.forEach(function (sk) {
      if (C0.SEASON_COEF[sk] > C0.SEASON_COEF[maxSeason]) {
        maxSeason = sk;
      }
      if (C0.SEASON_COEF[sk] < C0.SEASON_COEF[minSeason]) {
        minSeason = sk;
      }
    });
    var refSeasonIsMin = C0.SEASON_COEF[C0.REF_SEASON] <= C0.SEASON_COEF[minSeason];

    var specs = [
      { key: 'MONTHS_PER_YEAR', strictVal: 200, lenientVal: 1, id: 'C4' },
      { key: 'START_MONTH', strictVal: 2, lenientVal: 9, id: 'C3' },
      { key: 'HARVEST_MONTH', strictVal: 12, lenientVal: 3, id: 'C3' },
      { key: 'WINTER_MONTHS', strictVal: [11, 12, 1, 2], lenientVal: [3], id: 'C3' },
      { key: 'TERRAIN_COEF', strictVal: { 平原: 100, 丘陵: 100, 山地: 100, 河川: 100, 關隘: 100 }, lenientVal: { 平原: 0.01, 丘陵: 0.01, 山地: 0.01, 河川: 0.01, 關隘: 0.01 }, id: null },
      { key: 'SEASON_COEF', strictVal: { 春: 100, 夏: 1.2, 秋: 1.0, 冬: 1.8 }, lenientVal: { 春: 0.01, 夏: 1.2, 秋: 1.0, 冬: 1.8 }, id: null },
      { key: 'REF_SEASON', strictVal: maxSeason, lenientVal: minSeason, id: null, lenientExempt: refSeasonIsMin, lenientExemptNote: '寬鬆端免測（預設已為最小值）' },
      { key: 'FORD_PENALTY', strictVal: 50, lenientVal: 0, id: null },
      { key: 'THREAT_REACH_MONTHS', strictVal: 0.001, lenientVal: 100, id: 'C9' },
      { key: 'ALLY_REACH_MONTHS', strictVal: 0.001, lenientVal: 100, id: null },
      { key: 'MIN_COMMIT_RATE', strictVal: 0.50, lenientVal: 0.20, id: 'C1' },
      { key: 'RESERVE_RATE', strictVal: 0, lenientVal: 0.50, id: 'C1' },
      { key: 'ALLY_CONTRIB_RATE', strictVal: 0, lenientVal: 5.0, id: 'C1' },
      { key: 'POTENTIAL_ALLY_RATE', strictVal: 0, lenientVal: 5.0, id: 'C1' },
      { key: 'TERRAIN_DEFENSE_BONUS', strictVal: 0, lenientVal: 5.0, id: 'C1' },
      { key: 'COMBINED_DISCOUNT', strictVal: 20, lenientVal: 0.001, id: 'C2' },
      { key: 'THREAT_RATIO_MAX', strictVal: 0.001, lenientVal: 100, id: 'C1' },
      { key: 'COMBINED_THREAT_MAX', strictVal: 0.001, lenientVal: 100, id: 'C2' },
      { key: 'THREAT_WARN_RATIO', strictVal: 0.01, lenientVal: 100, id: null },
      { key: 'FOOD_PER_CAPITA', strictVal: 100, lenientVal: 0.0001, id: 'C3' },
      { key: 'FOOD_BUFFER_MONTHS', strictVal: 100, lenientVal: -100, id: 'C3' },
      { key: 'ANNUAL_FOOD_MIN', strictVal: 100, lenientVal: 0, id: 'C4' },
      { key: 'FOOD_SURPLUS_MIN', strictVal: 100, lenientVal: 0.01, id: null },
      { key: 'FOOD_TIGHT_MAX', strictVal: 0, lenientVal: 100, id: null },
      { key: 'MIN_PATHS', strictVal: 10, lenientVal: 0, id: 'C5' },
      { key: 'MIN_PATHS_WEDGE', strictVal: 10, lenientVal: 0, id: 'C5' },
      { key: 'MIN_INTERACTIONS', strictVal: 100, lenientVal: 0, id: 'C9' },
      { key: 'MIN_DISADV_STRONG', strictVal: 10, lenientVal: 0, id: 'C7' },
      { key: 'BALANCE_BAND_BY_TIER', strictVal: { 1: [99, 100], 2: [99, 100], 3: [99, 100], 4: [99, 100], 5: [99, 100] }, lenientVal: { 1: [-99, 99], 2: [-99, 99], 3: [-99, 99], 4: [-99, 99], 5: [-99, 99] }, id: 'C8' },
      { key: 'BALANCE_BAND_WEDGE', strictVal: [99, 100], lenientVal: [-99, 99], id: 'C8' },
      { key: 'STRONG_TIER_MAX', strictVal: 5, lenientVal: 0, id: null },
      { key: 'WEAK_TIER_MIN', strictVal: 6, lenientVal: 1, id: 'W4' },
      { key: 'MINOR_TIER_MIN', strictVal: 6, lenientVal: 1, id: null },
      { key: 'WEDGE_STRONG_NEIGHBORS_MIN', strictVal: 20, lenientVal: 1, id: 'W4' },
      { key: 'MIN_RECRUITABLE', strictVal: 20, lenientVal: 0, id: null },
      { key: 'ANNEX_RATIO', strictVal: 1000, lenientVal: 0.01, id: null },
      { key: 'FORTRESS_MIN', strictVal: 1.5, lenientVal: 0, id: null },
      { key: 'FORTRESS_HOLD_RATIO', strictVal: 100, lenientVal: 0, id: null },
      { key: 'MUTUAL_DETER_RATIO', strictVal: 1.0, lenientVal: 100, id: null },
      { key: 'POP_ADV_RATIO', strictVal: 100, lenientVal: 0.01, id: 'C6' },
      { key: 'TROOP_ADV_RATIO', strictVal: 100, lenientVal: 0.01, id: 'C6' },
      { key: 'RISK_SEVERE', strictVal: 99, lenientVal: 1, id: null },
      { key: 'CROWDED_MIN', strictVal: 99, lenientVal: 1, id: null },
      { key: 'W', strictVal: { A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 0, D1: 10, D2: 10, D3: 10, D4: 10, D5: 10, D6: 10, D7: 10 }, lenientVal: { A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 0, D1: 0, D2: 0, D3: 0, D4: 0, D5: 0, D6: 0, D7: 0 }, id: 'C8' },
      { key: 'MAJOR_COUNT_MIN', strictVal: 25, lenientVal: 1, id: 'W0' },
      { key: 'MAJOR_COUNT_MAX', strictVal: 15, lenientVal: 99, id: 'W0' },
      { key: 'TIER_COUNT_RANGE', strictVal: { 1: [3, 3], 2: [3, 5], 3: [4, 8], 4: [3, 6], 5: [2, 4] }, lenientVal: { 1: [0, 30], 2: [0, 30], 3: [0, 30], 4: [0, 30], 5: [0, 30] }, id: 'W3' },
      { key: 'WEDGE_MIN', strictVal: 10, lenientVal: 0, id: 'W4' },
      { key: 'WEDGE_MAX', strictVal: 0, lenientVal: 25, id: 'W4' },
      { key: 'HEGEMON_SHARE_MAX', strictVal: 0.01, lenientVal: 1.0, id: 'W5' },
      { key: 'MIN_HOSTILE_PAIRS', strictVal: 999, lenientVal: 0, id: 'W6' },
      { key: 'MAX_AVG_ENEMIES', strictVal: 0.01, lenientVal: 99, id: 'W7' },
      { key: 'EXPANSIONIST_MIN', strictVal: 20, lenientVal: 0, id: 'W8' },
      { key: 'EXPANSIONIST_MAX', strictVal: 0, lenientVal: 25, id: 'W8' }
    ];

    var results = [];
    var unresponsive = [];
    var i;

    for (i = 0; i < specs.length; i += 1) {
      var sp = specs[i];
      var cStrict = clone(C0);
      cStrict[sp.key] = sp.strictVal;
      var cLenient = clone(C0);
      cLenient[sp.key] = sp.lenientVal;

      var strictRes = findStrictFlip(allWorlds, getBase, cStrict, sp.id);
      var lenientRes;
      var reacted;
      if (sp.lenientExempt) {
        lenientRes = { ok: true, exempt: true, note: sp.lenientExemptNote, worldName: '—', flippedId: '—', beforeVal: '—', afterVal: '—' };
        reacted = strictRes.ok;
      } else {
        lenientRes = findLenientFlip(allWorlds, getBase, cLenient, sp.id);
        reacted = strictRes.ok && lenientRes.ok;
      }

      if (!reacted) {
        unresponsive.push({
          key: sp.key,
          strictOk: strictRes.ok,
          lenientOk: lenientRes.ok
        });
      }

      results.push({
        key: sp.key,
        targetId: sp.id || '（任意）',
        strict: strictRes,
        lenient: lenientRes,
        lenientExempt: Boolean(sp.lenientExempt),
        reacted: reacted
      });
    }

    var nonCheckerConsts = [
      { key: 'MAX_REGEN_ATTEMPTS', note: '世界生成器重試上限（免測，非檢查器門檻）' },
      { key: 'REGEN_AVG_WARN', note: '200 種子報告平均重生警示門檻（免測，非檢查器門檻）' }
    ];

    return {
      results: results,
      unresponsive: unresponsive,
      nonCheckerConsts: nonCheckerConsts,
      pass: unresponsive.length === 0
    };
  }

  globalScope.GameTestSensitivity = {
    runSensitivitySuite: runSensitivitySuite
  };
})(window);
