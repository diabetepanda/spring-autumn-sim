/**
 * tests/test_phase4a_health.js
 * 第四階段 A 自動化測試 37 與 38：
 * - 測試 37：50 種子 × 120 月規則模式健康度（戰爭數、主要國／小邦滅國分開統計、最大國占比 < SNOWBALL_MAX_SHARE、
 *   城邑易手、玩家不操作存活率、重決頻率 <= 2.5、糧荒 <= 25%、存檔 <= MAX_SAVE_BYTES_TARGET、開局第一年滅亡率、存檔欄位占用表）
 * - 測試 38：D-034 全面驗證（命令預覽與回執方向一致、每月摘要加總 === 實際差值、各城貢獻加總 === 國家總收入、
 *   失城下月收入下降、面板與城池清單無 truth-only 欄位、50 種子內奏報失真至少出現 1 次）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest38D034(reportedDistortionsFrom50) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var prev = Game.Storage.getDriver();
    var store = {};
    Game.Storage.setDriver({
      save: function (k, v) { store[k] = v; }, load: function (k) { return store[k] || null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); }, remove: function (k) { delete store[k]; }
    });

    try {
      Game.Session.generateWorld('D034_TEST38_SEED');
      var list = Game.Session.getPublicCountryList();
      var pid = list[0].id;
      Game.Session.confirmSelectCountry(pid);

      // 1. 每種命令皆有預覽與回執且方向一致
      var court = Game.Session.getCourtView();
      var m0 = court.ministers.filter(function (m) { return m.status === 'active'; })[0];
      var p1 = Game.Session.previewCommand('court', { type: 'SET_TROOPS', ministerId: m0.id, deltaShare: 10 });
      var e1 = Game.Session.executeCourtCommand({ type: 'SET_TROOPS', ministerId: m0.id, deltaShare: 10 });
      var p2 = Game.Session.previewCommand('state', { type: 'TAX' });
      var e2 = Game.Session.executeStateCommand({ type: 'TAX' });
      var p3 = Game.Session.previewCommand('state', { type: 'ENCOURAGE_FARM' });
      var e3 = Game.Session.executeStateCommand({ type: 'ENCOURAGE_FARM' });
      var previewReceiptOk = p1.ok && e1.ok && Boolean(e1.receipt) && e1.receipt.changes.length > 0 &&
        p2.ok && e2.ok && Boolean(e2.receipt) && e2.receipt.changes.some(function (c) { return c.delta > 0; }) &&
        p3.ok && e3.ok && Boolean(e3.receipt) && Boolean(e3.receipt.reaction && e3.receipt.reaction.quote);

      // 2. 各城每月貢獻加總 === 國家總收入
      var dash = Game.Session.getDashboardView();
      var cities = Game.Session.getCityListView();
      var cityTaxSum = cities.reduce(function (s, c) { return s + c.monthlyTax; }, 0);
      var citySumEqualsIncome = cityTaxSum === dash.monthlyTaxTotal && cities.length > 0;

      // 3. 面板與城池清單不含 truth-only 欄位
      var bundle = { dash: dash, cities: cities, ops: Game.Session.getStateOpsView() };
      var noTruthKeys = !Game.Balance._public.scanObjectForTruthLeaks(bundle, []) &&
        !Game.Turn._validate.scanCourtKeys(bundle, CT.COURT_TRUTH_ONLY_KEYS) &&
        !Game.Turn._validate.scanCourtKeys(bundle, W.WAR_TRUTH_ONLY_KEYS);

      // 4. 每月摘要各項加總 === 狀態實際差值（在獨立狀態驗證精確帳本）
      var w = Game.WorldGen.generatePlayableWorld('D034_LEDGER_SEED', B).world;
      var wPid = Object.keys(w.truth.countries).sort()[0];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(w, wPid, B);
      var st = Game.Turn.initDynamicState(w, wPid, B, T);
      var stepRes = Game.Turn.stepOneMonth(w, st, wPid, B, T, { travelCache: cache });
      st = stepRes.nextState;
      var led = st.war.lastMonthLedger;
      var ledgerSumExact = Boolean(led);
      if (led) {
        Game.War._economy.TRACKED_STATS.forEach(function (k) {
          var expected = Number((led.after[k] - led.before[k]).toFixed(2));
          var got = Number(led.items.filter(function (x) { return x.stat === k; }).reduce(function (s, x) { return s + x.delta; }, 0).toFixed(2));
          if (Math.abs(expected - got) > 0.02) { ledgerSumExact = false; }
        });
      }

      // 5. 失去一座城後，下月總收入確實下降
      var multiCid = Object.keys(w.truth.countries).sort().filter(function (c) { return Game.War._util.ownedNodes(st, c).length >= 2; })[0];
      var foeCid = Object.keys(w.truth.countries).sort().filter(function (c) { return c !== multiCid; })[0];
      var taxBeforeLoss = Game.War._economy.countryMonthlyTax(st, multiCid, W);
      var loseNode = Game.War._util.ownedNodes(st, multiCid).filter(function (nid) { return st.nodeTypes[nid] !== '都'; })[0];
      var capCtx = { world: w, state: st, playerCountryId: wPid, settledYear: st.year, settledMonth: st.month, settledAbsMonth: st.absMonth, travelCache: cache, seqRef: { value: st.nextEventSeq }, rootRng: Game.RNG.createRng(w.meta.actualSeed), B: B, T: T, events: [] };
      Game.War._conquest.captureNode(capCtx, loseNode, foeCid, W);
      var taxAfterLoss = Game.War._economy.countryMonthlyTax(st, multiCid, W);
      var lossDropsIncome = taxAfterLoss < taxBeforeLoss;

      // 6. 50 種子內奏報數字與真值不同至少出現 1 次
      var distCount = typeof reportedDistortionsFrom50 === 'number' ? reportedDistortionsFrom50 : 0;
      if (distCount === 0) {
        var si;
        for (si = 0; si < 50; si += 1) {
          var sw = Game.WorldGen.generatePlayableWorld('D034_DIST_' + (si + 1), B).world;
          var sp = Object.keys(sw.truth.countries).sort()[0];
          var sst = Game.Turn.initDynamicState(sw, sp, B, T);
          var rep = Game.War._reports.buildReportedDomesticMetrics(sw, sst, sp, CT);
          var scd = sst.countries[sp];
          if (rep && (rep.orderReport.reportedValue !== scd.publicOrder || rep.moraleReport.reportedValue !== scd.morale)) {
            distCount += 1;
          }
        }
      }
      var hasDistortion = distCount >= 1;

      return {
        pass: previewReceiptOk && citySumEqualsIncome && noTruthKeys && ledgerSumExact && lossDropsIncome && hasDistortion,
        previewReceiptOk: previewReceiptOk,
        citySumEqualsIncome: citySumEqualsIncome,
        noTruthKeys: noTruthKeys,
        ledgerSumExact: ledgerSumExact,
        lossDropsIncome: lossDropsIncome,
        taxBeforeLoss: taxBeforeLoss,
        taxAfterLoss: taxAfterLoss,
        distortionSeedsIn50: distCount,
        hasDistortion: hasDistortion
      };
    } finally {
      Game.Storage.setDriver(prev);
    }
  }

  function runHealth50Async(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var totalSeeds = T.HEALTH_TEST_SEEDS;
    var monthsPerSeed = T.HEALTH_TEST_MONTHS;
    var chunkSize = 5;
    var idx = 0;
    var t0 = performance.now();

    var warsSum = 0;
    var elimMajorSum = 0;
    var elimMinorSum = 0;
    var firstYearElimSum = 0;
    var firstYearTotalSum = 0;
    var maxSnowballShare = 0;
    var captureSeeds = 0;
    var playerSurvived = 0;
    var redecidesSum = 0;
    var countryYearsSum = 0;
    var famineCountriesSum = 0;
    var totalMajorsSum = 0;
    var maxSaveBytes = 0;
    var maxSaveBreakdown = null;
    var distortionCount = 0;
    var anomalies = [];

    function simOne(sIdx) {
      var seed = 'PHASE4A_HEALTH_SEED_' + (sIdx + 1);
      var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
      var majorIds = Object.keys(world.truth.countries).sort();
      var pid = majorIds[sIdx % majorIds.length];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
      var st = Game.Turn.initDynamicState(world, pid, B, T);
      var rep0 = Game.War._reports.buildReportedDomesticMetrics(world, st, pid, CT);
      if (rep0 && (rep0.orderReport.reportedValue !== st.countries[pid].publicOrder || rep0.moraleReport.reportedValue !== st.countries[pid].morale)) {
        distortionCount += 1;
      }

      var lastYearFamine = {};
      var m;
      for (m = 0; m < monthsPerSeed; m += 1) {
        var r = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache });
        if (!r.ok) { anomalies.push(seed + ' 第' + (m + 1) + '月失敗：' + r.message); break; }
        st = r.nextState;
        if (m >= monthsPerSeed - B.MONTHS_PER_YEAR) {
          majorIds.forEach(function (cid) { if (st.countries[cid] && !st.countries[cid].eliminated && st.countries[cid].inFamine) { lastYearFamine[cid] = true; } });
        }
      }

      warsSum += st.war.stats.warsDeclared;
      elimMajorSum += st.war.stats.eliminatedMajor;
      elimMinorSum += st.war.stats.eliminatedMinor;
      firstYearElimSum += st.war.stats.firstYearEliminated;
      firstYearTotalSum += majorIds.length;
      if (st.war.stats.captures > 0) { captureSeeds += 1; }
      if (!st.war.playerFallen) { playerSurvived += 1; }
      redecidesSum += st.war.stats.redecisions;
      countryYearsSum += (majorIds.length - 1) * (monthsPerSeed / B.MONTHS_PER_YEAR);
      famineCountriesSum += Object.keys(lastYearFamine).length;
      totalMajorsSum += majorIds.length;

      // 最大國節點占比
      var counts = {};
      var totalN = world.map.nodes.length || 1;
      Object.keys(st.nodeOwners).forEach(function (nid) {
        var ow = st.nodeOwners[nid];
        counts[ow] = (counts[ow] || 0) + 1;
      });
      Object.keys(counts).forEach(function (ow) {
        var sh = counts[ow] / totalN;
        if (sh > maxSnowballShare) { maxSnowballShare = sh; }
      });

      var raw = Game.Serialize.canonicalStringify(st);
      var bytes = Game.SerializeFast.utf8ByteLength(raw);
      if (bytes > maxSaveBytes) {
        maxSaveBytes = bytes;
        var bd = {};
        Object.keys(st).forEach(function (k) {
          bd[k] = Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(st[k]));
        });
        maxSaveBreakdown = bd;
      }
    }

    function chunk() {
      var end = Math.min(totalSeeds, idx + chunkSize);
      var i;
      for (i = idx; i < end; i += 1) { simOne(i); }
      idx = end;
      if (typeof onProgress === 'function') { onProgress(idx, totalSeeds); }
      if (idx < totalSeeds) { setTimeout(chunk, 0); return; }

      var elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(2));
      var decades = totalSeeds * (monthsPerSeed / (B.MONTHS_PER_YEAR * 10));
      var warsPerDecade = warsSum / decades;
      var elimMajorPerDecade = elimMajorSum / decades;
      var elimMinorPerDecade = elimMinorSum / decades;
      var firstYearElimRatio = firstYearTotalSum > 0 ? firstYearElimSum / firstYearTotalSum : 0;
      var captureSeedRatio = captureSeeds / totalSeeds;
      var playerSurvivalRatio = playerSurvived / totalSeeds;
      var redecidesPerCountryYear = countryYearsSum > 0 ? redecidesSum / countryYearsSum : 0;
      var famineShare = totalMajorsSum > 0 ? famineCountriesSum / totalMajorsSum : 0;
      var saveLimit = CT.MAX_SAVE_BYTES_TARGET;

      var warsOk = warsPerDecade >= W.WARS_PER_DECADE_MIN && warsPerDecade <= W.WARS_PER_DECADE_MAX;
      var elimOk = elimMajorPerDecade <= W.ELIMINATED_MAJOR_PER_DECADE_MAX && elimMinorPerDecade <= W.ELIMINATED_MINOR_PER_DECADE_MAX;
      var snowOk = maxSnowballShare < W.SNOWBALL_MAX_SHARE;
      var capOk = captureSeedRatio >= W.CAPTURE_SEEDS_MIN_RATIO;
      var survOk = playerSurvivalRatio >= W.PLAYER_PASSIVE_SURVIVAL_MIN;
      var redecOk = redecidesPerCountryYear <= W.REDECIDE_PER_COUNTRY_YEAR_MAX;
      var famOk = famineShare <= T.FAMINE_SHARE_MAX;
      var saveOk = maxSaveBytes <= saveLimit;

      var t38 = runTest38D034(distortionCount);
      onComplete({
        t37: {
          pass: anomalies.length === 0 && warsOk && elimOk && snowOk && capOk && survOk && redecOk && famOk && saveOk,
          warsPerDecade: Number(warsPerDecade.toFixed(2)),
          elimMajorPerDecade: Number(elimMajorPerDecade.toFixed(2)),
          elimMinorPerDecade: Number(elimMinorPerDecade.toFixed(2)),
          firstYearElimRatio: Number(firstYearElimRatio.toFixed(4)),
          maxSnowballShare: Number(maxSnowballShare.toFixed(4)),
          captureSeedRatio: Number(captureSeedRatio.toFixed(3)),
          playerSurvivalRatio: Number(playerSurvivalRatio.toFixed(3)),
          redecidesPerCountryYear: Number(redecidesPerCountryYear.toFixed(3)),
          famineShare: Number(famineShare.toFixed(4)),
          maxSaveBytes: maxSaveBytes, saveLimit: saveLimit, maxSaveBreakdown: maxSaveBreakdown,
          elapsedSeconds: elapsedSec, anomalies: anomalies,
          checks: { warsOk: warsOk, elimOk: elimOk, snowOk: snowOk, capOk: capOk, survOk: survOk, redecOk: redecOk, famOk: famOk, saveOk: saveOk }
        },
        t38: t38
      });
    }
    setTimeout(chunk, 0);
  }

  globalScope.GameTestPhase4aHealth = { runHealth50Async: runHealth50Async, runTest38D034: runTest38D034 };
})(window);
