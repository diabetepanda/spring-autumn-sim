/**
 * tests/tests_runner.js
 * 第一階段全自動測試套件（9 大項目），執行後交由 tests_report.js 渲染報表。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest1Determinism() {
    var C = Game.Balance.DEFAULT_CONST;
    var hashOf = function (seed) {
      var res = Game.WorldGen.generatePlayableWorld(seed, C);
      if (!res.ok || !res.world) {
        return 'FAIL:' + res.error;
      }
      return Game.Serialize.crc32(Game.Serialize.canonicalStringify(res.world));
    };

    var hashes10 = [];
    var i;
    for (i = 0; i < 10; i += 1) {
      hashes10.push(hashOf('DET_SEED_A'));
    }
    var same10 = hashes10.every(function (h) { return h === hashes10[0] && h.indexOf('FAIL:') !== 0; });

    var hA1 = hashOf('DET_SEED_A');
    var hB1 = hashOf('DET_SEED_B');
    var hA2 = hashOf('DET_SEED_A');
    var hB2 = hashOf('DET_SEED_B');
    var hA3 = hashOf('DET_SEED_A');
    var interleaveOk = (hA1 === hA2) && (hA2 === hA3) && (hB1 === hB2) && (hA1 !== hB1);

    return {
      pass: same10 && interleaveOk,
      hashes10Ok: same10,
      interleaveOk: interleaveOk,
      sampleHashA: hA1,
      sampleHashB: hB1
    };
  }

  function runTest3BadWorlds() {
    var C = Game.Balance.DEFAULT_CONST;
    var bads = globalScope.GameTestFixtures.getBadWorlds();
    var rows = [];
    var allPass = true;
    var b13Detail = null;
    var i;

    for (i = 0; i < bads.length; i += 1) {
      var item = bads[i];
      var res = Game.Balance.check(item.world, C);
      var expectOk = false;
      if (!res.pass) {
        if (item.expect.mode === 'all') {
          expectOk = item.expect.ids.every(function (id) { return res.failedIds.indexOf(id) !== -1; });
        } else {
          expectOk = item.expect.ids.some(function (id) { return res.failedIds.indexOf(id) !== -1; });
        }
      }

      if (item.id === 'B13') {
        var ccRes = res.countries.CC;
        var c1Check = ccRes.checks.filter(function (c) { return c.id === 'C1'; })[0];
        var correctVal = c1Check ? c1Check.value : NaN;
        var wrongVal = globalScope.GameTestFixtures.computeB13WrongC1(item.world, C);
        var straddle = (correctVal > C.THREAT_RATIO_MAX) && (wrongVal <= C.THREAT_RATIO_MAX);
        if (!straddle) {
          expectOk = false;
        }
        b13Detail = {
          correctVal: correctVal,
          wrongVal: wrongVal,
          threshold: C.THREAT_RATIO_MAX,
          straddle: straddle
        };
      }

      if (!expectOk) {
        allPass = false;
      }
      rows.push({
        id: item.id,
        name: item.name,
        pass: expectOk,
        actualFailed: res.failedIds,
        expect: item.expect
      });
    }

    return { pass: allPass, rows: rows, b13Detail: b13Detail };
  }

  function runTest4GoodWorlds() {
    var C = Game.Balance.DEFAULT_CONST;
    var goods = globalScope.GameTestFixtures.getGoodWorlds();
    var rows = [];
    var allPass = true;
    var i;
    for (i = 0; i < goods.length; i += 1) {
      var item = goods[i];
      var res = Game.Balance.check(item.world, C);
      var focus = res.countries[item.focusId];
      var pathOk = focus && focus.paths.indexOf(item.requirePath) !== -1;
      var ok = res.pass && pathOk;
      if (!ok) {
        allPass = false;
      }
      rows.push({
        id: item.id,
        name: item.name,
        pass: ok,
        failedIds: res.failedIds,
        focusPaths: focus ? focus.paths : []
      });
    }
    return { pass: allPass, rows: rows };
  }

  function runTest6MapAndNames(mapChecks200) {
    var total = mapChecks200.length;
    var passCount = 0;
    var w1PassCount = 0;
    var w2PassCount = 0;
    var territoryPassCount = 0;
    var failedRows = [];
    var i;

    for (i = 0; i < total; i += 1) {
      var row = mapChecks200[i];
      if (row.w1Pass) {
        w1PassCount += 1;
      }
      if (row.w2Pass) {
        w2PassCount += 1;
      }
      if (row.territoryAndMinors && row.territoryAndMinors.ok) {
        territoryPassCount += 1;
      }
      if (row.w1Pass && row.w2Pass && row.territoryAndMinors && row.territoryAndMinors.ok) {
        passCount += 1;
      } else {
        failedRows.push(row);
      }
    }

    return {
      pass: total > 0 && passCount === total,
      total: total,
      passCount: passCount,
      w1PassCount: w1PassCount,
      w2PassCount: w2PassCount,
      territoryPassCount: territoryPassCount,
      failedRows: failedRows
    };
  }

  function runTest7TruthIsolation() {
    var C = Game.Balance.DEFAULT_CONST;
    var testSeed = 'ISOLATION_TEST_SEED';
    var hasTruthFnOnSession = typeof Game.Session.getTruth === 'function' ||
      typeof Game.Session.getWorld === 'function' ||
      Object.keys(Game.Session).some(function (k) { return /truth/i.test(k); });

    var genRef = Game.WorldGen.generatePlayableWorld(testSeed, C);
    var refTruthHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(genRef.world.truth));
    var refWorldHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(genRef.world));

    var secretTokens = [];
    Object.keys(genRef.world.truth.countries).forEach(function (cid) {
      (genRef.world.truth.countries[cid].secretTokens || []).forEach(function (tok) {
        secretTokens.push(tok);
      });
    });

    Game.Session.generateWorld(testSeed);
    var meta = Game.Session.getWorldMeta();
    var mapView = Game.Session.getPublicMap();
    var list = Game.Session.getPublicCountryList();
    var profiles = list.map(function (c) {
      return Game.Session.getPublicCountryProfile(c.id);
    });

    var leakBundle = { meta: meta, mapView: mapView, list: list, profiles: profiles };
    var leaked = Game.Balance._public.scanObjectForTruthLeaks(leakBundle, secretTokens);

    meta.inputSeed = 'MUTATED';
    mapView.nodes[0].name = 'MUTATED_NODE';
    mapView.nodes.push({ id: 'FAKE', name: 'FAKE' });
    list[0].name = 'MUTATED_COUNTRY';
    profiles[0].oneLiner = 'MUTATED_ONELINER';
    profiles[0].relations.push({ targetId: 'FAKE', type: 'alliance', label: 'FAKE' });

    var freshProfile = Game.Session.getPublicCountryProfile(list[0].id);
    var unpollutedPublic = freshProfile.oneLiner !== 'MUTATED_ONELINER' &&
      freshProfile.relations.every(function (r) { return r.targetId !== 'FAKE'; });

    Game.Session.confirmSelectCountry(list[0].id);
    var savedVerify = Game.Storage.loadState();
    var worldHashMatchesTruth = savedVerify.ok && savedVerify.data.worldHash === refWorldHash;

    var genAfter = Game.WorldGen.generatePlayableWorld(testSeed, C);
    var afterTruthHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(genAfter.world.truth));
    var truthUnchanged = (refTruthHash === afterTruthHash) && worldHashMatchesTruth;

    Game.Storage.remove();

    return {
      pass: !hasTruthFnOnSession && !leaked && unpollutedPublic && truthUnchanged,
      hasTruthFnOnSession: hasTruthFnOnSession,
      leaked: leaked,
      unpollutedPublic: unpollutedPublic,
      truthUnchanged: truthUnchanged,
      refTruthHash: refTruthHash,
      afterTruthHash: afterTruthHash
    };
  }

  function runTest8StorageAndTamper() {
    var C = Game.Balance.DEFAULT_CONST;
    var gen = Game.WorldGen.generatePlayableWorld('STORAGE_TEST_SEED', C);
    var worldHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(gen.world));

    var playerCid = Object.keys(gen.world.public.countries).sort()[0];
    var initDyn = Game.Turn.initDynamicState(gen.world, playerCid, C, Game.Turn.DEFAULT_CONST);
    var basePayload = {
      inputSeed: gen.world.meta.inputSeed,
      actualSeed: gen.world.meta.actualSeed,
      attempt: gen.world.meta.attempt,
      generatorVersion: Game.WorldGen.GENERATOR_VERSION,
      worldHash: worldHash,
      playerCountryId: playerCid,
      year: 1,
      month: C.START_MONTH,
      dynamicState: initDyn
    };

    var memStore = {};
    var origDriver = Game.Storage.getDriver();
    Game.Storage.setDriver({
      save: function (k, v) { memStore[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(memStore, k); },
      remove: function (k) { delete memStore[k]; }
    });

    var saveRes = Game.Storage.saveState(basePayload);
    var loadOkRes = Game.Storage.loadState();
    var roundtripOk = saveRes.ok && loadOkRes.ok &&
      Game.Serialize.canonicalStringify(basePayload) === Game.Serialize.canonicalStringify(loadOkRes.data);

    var rawKey = Game.Storage.DEFAULT_SAVE_KEY;
    var origRaw = memStore[rawKey];
    memStore[rawKey] = origRaw.replace('"year":1', '"year":2');
    var checksumFailRes = Game.Storage.loadState();
    var checksumDetected = !checksumFailRes.ok && checksumFailRes.code === 'CHECKSUM_MISMATCH';

    var curVerToken = '"schemaVersion":' + String(Game.Storage.SCHEMA_VERSION);
    memStore[rawKey] = origRaw.replace(curVerToken, '"schemaVersion":99');
    var versionFailRes = Game.Storage.loadState();
    var versionDetected = !versionFailRes.ok && versionFailRes.code === 'VERSION_MISMATCH';

    var badGenPayload = Game.Serialize.deepClone(basePayload);
    badGenPayload.generatorVersion = '0.9.9';
    Game.Storage.saveState(badGenPayload);
    var genVerRes = Game.Session.loadExistingSave();
    var genVerDetected = !genVerRes.ok && genVerRes.code === 'GENERATOR_MISMATCH';

    var badHashPayload = Game.Serialize.deepClone(basePayload);
    badHashPayload.worldHash = 'DEADBEEF';
    Game.Storage.saveState(badHashPayload);
    var worldHashRes = Game.Session.loadExistingSave();
    var worldHashDetected = !worldHashRes.ok && worldHashRes.code === 'GENERATOR_MISMATCH';

    Game.Storage.setDriver(origDriver);

    return {
      pass: roundtripOk && checksumDetected && versionDetected && genVerDetected && worldHashDetected,
      roundtripOk: roundtripOk,
      checksumDetected: checksumDetected,
      versionDetected: versionDetected,
      genVerDetected: genVerDetected,
      worldHashDetected: worldHashDetected
    };
  }

  function runTest9CheckImmutability() {
    var C = Game.Balance.DEFAULT_CONST;
    var world = globalScope.GameTestFixtures.buildCleanBaseWorld();
    var beforeWorld = Game.Serialize.canonicalStringify(world);
    var beforeConst = Game.Serialize.canonicalStringify(C);

    Game.Balance.check(world, C);

    var afterWorld = Game.Serialize.canonicalStringify(world);
    var afterConst = Game.Serialize.canonicalStringify(C);

    return {
      pass: beforeWorld === afterWorld && beforeConst === afterConst,
      worldMatch: beforeWorld === afterWorld,
      constMatch: beforeConst === afterConst
    };
  }

  function runAllTests() {
    var root = document.getElementById('test-report-root');
    if (!root) {
      return;
    }

    root.textContent = '正在執行基礎測試與 200 種子批量驗證（0 / 200）...';

    var t1 = runTest1Determinism();
    var t3 = runTest3BadWorlds();
    var t4 = runTest4GoodWorlds();
    var t5 = globalScope.GameTestSensitivity.runSensitivitySuite(
      globalScope.GameTestFixtures.getGoodWorlds(),
      globalScope.GameTestFixtures.getBadWorlds()
    );
    var t7 = runTest7TruthIsolation();
    var t8 = runTest8StorageAndTamper();
    var t9 = runTest9CheckImmutability();

    globalScope.GameTestAiClient.runAiClientTests().then(function (t10) {
      globalScope.GameTestBatch200.runBatch200Async(
        200,
        function onProgress(done, total) {
          root.textContent = '正在執行 200 種子批量驗證（' + done + ' / ' + total + '）...';
        },
        function onComplete(t2) {
          var t6 = runTest6MapAndNames(t2.mapChecks200);
          var phase1Summary = [
            { id: 1, name: '同種子重複 10 次與交錯生成決定性', pass: t1.pass },
            { id: 2, name: '200 種子批量報告', pass: t2.pass },
            { id: 3, name: 'B1~B13 壞世界與 B13 雙算法', pass: t3.pass },
            { id: 4, name: 'G1~G3 好世界對照組', pass: t4.pass },
            { id: 5, name: '常數敏感度測試（v0.4 雙極端）', pass: t5.pass },
            { id: 6, name: '全部 200 種子地圖連通（含領地自身連通與小邦相鄰）與無重名', pass: t6.pass },
            { id: 7, name: '真相與公開隔離、無外洩與變更測試', pass: t7.pass },
            { id: 8, name: '存檔序列化、檢查碼、版本與生成器版本／雜湊竄改偵測', pass: t8.pass },
            { id: 9, name: '檢查器純函式（world 與 CONST 完全不變）', pass: t9.pass },
            { id: 10, name: 'OpenAI 相容 AI 連線與假網址金鑰不外洩測試', pass: t10.pass }
          ];

          globalScope.GameTestRunnerPhase2.runPhase2Async(
            function onP2Progress(done, total) {
              root.textContent = '正在執行第二階段 50 種子 × 120 月健康度模擬（' + done + ' / ' + total + '）...';
            },
            function onP2Complete(p2) {
              globalScope.GameTestRunnerPhase3.runPhase3Async(
                function onP3Progress(done, total) {
                  root.textContent = '正在執行第三階段 50 種子 × 120 月朝廷健康度模擬（' + done + ' / ' + total + '）...';
                },
                function onP3Complete(p3) {
                  var run4a = globalScope.GameTestRunnerPhase4A;
                  var finishAll = function (p4) {
                    var testsSummary = phase1Summary.concat(p2.summaryRows, p3.summaryRows, p4 ? p4.summaryRows : []);
                    var passedTotal = testsSummary.filter(function (x) { return x.pass; }).length;
                    globalScope.GameTestReport.renderReport(root, {
                      passedTotal: passedTotal, testsSummary: testsSummary,
                      t1: t1, t2: t2, t3: t3, t4: t4, t5: t5, t6: t6, t7: t7, t8: t8, t9: t9, t10: t10, p2: p2, p3: p3
                    });
                    if (p4 && run4a) {
                      var div4 = document.createElement('div');
                      div4.innerHTML = run4a.renderPhase4aSectionHtml(p4);
                      root.appendChild(div4);
                    }
                  };
                  if (run4a) {
                    run4a.runPhase4aAsync(function (d, tot) { root.textContent = '正在執行第四階段 A 健康度模擬（' + d + ' / ' + tot + '）...'; }, finishAll);
                  } else { finishAll(null); }
                }
              );
            }
          );
        }
      );
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runAllTests);
  } else {
    runAllTests();
  }
})(window);
