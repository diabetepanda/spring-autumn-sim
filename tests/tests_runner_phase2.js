/**
 * tests/tests_runner_phase2.js
 * 第二階段測試（編號 11~18）執行串接與報表 HTML 區塊產生器，
 * 避免 tests_runner.js 與 tests_report.js 逼近 400 行上限。
 */
(function (globalScope) {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function runPhase2Async(onProgress, onComplete) {
    var p2 = globalScope.GameTestTurnPhase2;
    var ia = globalScope.GameTestTurnIsoAtomic;
    var sc = globalScope.GameTestTurnStopsAndCal;
    var hl = globalScope.GameTestTurnHealth;

    var t11 = p2.runTest11Determinism24();
    var t12 = p2.runTest12SaveLoadConsistency();
    var t13 = p2.runTest13IntelDelay();
    var t14 = ia.runTest14TruthIsolation();
    var t15 = ia.runTest15Atomicity();
    var t17 = sc.runTest17StopRules();
    var t18 = sc.runTest18CalendarAndPureTriggers();

    hl.runHealth50Async(onProgress, function (t16) {
      var summaryRows = [
        { id: 11, name: '第二階段：24 個月推進決定性（含交錯執行）', pass: t11.pass },
        { id: 12, name: '第二階段：12＋12 存讀一致', pass: t12.pass },
        { id: 13, name: '第二階段：情報延遲、asOf 與本國盟約期限（構造情境）', pass: t13.pass },
        { id: 14, name: '第二階段：玩家認知與畫面層真相零外洩', pass: t14.pass },
        { id: 15, name: '第二階段：回合原子性（驗證失敗／例外／寫檔回滾）', pass: t15.pass },
        { id: 16, name: '第二階段：50 種子 × 120 個月健康度模擬', pass: t16.pass },
        { id: 17, name: '第二階段：快轉停下規則 (a)~(e) 專屬構造情境', pass: t17.pass },
        { id: 18, name: '第二階段：12 個月季節旗標、D-007 順序與觸發點純函式', pass: t18.pass }
      ];
      onComplete({
        summaryRows: summaryRows,
        t11: t11,
        t12: t12,
        t13: t13,
        t14: t14,
        t15: t15,
        t16: t16,
        t17: t17,
        t18: t18
      });
    });
  }

  function renderPhase2Html(p2) {
    if (!p2) {
      return '';
    }
    var h = [];
    h.push('<section class="card"><h2>測試 11~15：第二階段核心引擎（決定性、存讀、延遲、隔離、原子性）</h2><ul>');
    h.push('<li>測試 11（決定性 24 月）：A1=<code>' + escapeHtml(p2.t11.hashA1) + '</code>、A2=<code>' + escapeHtml(p2.t11.hashA2) + '</code>、B1=<code>' + escapeHtml(p2.t11.hashB1) + '</code> → <strong class="' + (p2.t11.pass ? 'ok' : 'fail') + '">' + (p2.t11.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 12（12+12 存讀一致）：連續=<code>' + escapeHtml(p2.t12.straightHash) + '</code> vs 讀檔續推=<code>' + escapeHtml(p2.t12.splitHash) + '</code> → <strong class="' + (p2.t12.pass ? 'ok' : 'fail') + '">' + (p2.t12.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 13（情報延遲）：遠方國=' + escapeHtml(p2.t13.remoteId) + '、延遲=' + p2.t13.expectedDelay + ' 月、抵達前隱藏=' + p2.t13.hiddenBeforeArrival + '、準時抵達=' + p2.t13.arrivedOnTime + '、他國快照隨抵達更新=' + p2.t13.remoteSnapUpdated + ' → <strong class="' + (p2.t13.pass ? 'ok' : 'fail') + '">' + (p2.t13.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 14（真相隔離）：無真相方法=' + !p2.t14.hasTruthMethod + '、零外洩=' + !p2.t14.leaked + '、無未抵達事件=' + !p2.t14.hasFutureIntel + '、防污染=' + p2.t14.unpolluted + ' → <strong class="' + (p2.t14.pass ? 'ok' : 'fail') + '">' + (p2.t14.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 15（原子性）：' + escapeHtml(p2.t15.cases.map(function (c) { return c.name + '=' + c.ok; }).join('，')) + ' → <strong class="' + (p2.t15.pass ? 'ok' : 'fail') + '">' + (p2.t15.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('</ul></section>');

    var t16 = p2.t16;
    h.push('<section class="card"><h2>測試 16：' + t16.totalSeeds + ' 種子 × ' + t16.monthsPerSeed + ' 個月健康度模擬</h2>');
    h.push('<table><tr><th>指標</th><th>實測數值</th><th>門檻（讀取 CONST）</th><th>判定</th></tr>');
    h.push('<tr><td>完成種子數／零異常</td><td>' + t16.completedSeeds + ' / ' + t16.totalSeeds + '（異常 ' + t16.anomalies.length + '）</td><td>全部無 NaN／負存糧／人口歸零</td><td class="' + (t16.anomalies.length === 0 ? 'ok' : 'fail') + '">' + (t16.anomalies.length === 0 ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>全天下年均事件數</td><td>' + t16.avgEventsPerYear.toFixed(3) + '（總計 ' + t16.totalEvents + ' 件）</td><td>[' + t16.eventsMin + ', ' + t16.eventsMax + ']</td><td class="' + (t16.eventsInRange ? 'ok' : 'fail') + '">' + (t16.eventsInRange ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>平均每次快轉推進月數</td><td>' + t16.avgFastForwardMonths.toFixed(3) + ' 月</td><td>[' + t16.ffMin + ', ' + t16.ffMax + ']</td><td class="' + (t16.ffInRange ? 'ok' : 'fail') + '">' + (t16.ffInRange ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>第 10 年糧荒國家占比</td><td>' + (t16.year10FamineShare * 100).toFixed(2) + '%（月均 ' + (t16.year10FamineShareAvg * 100).toFixed(2) + '%）</td><td>≤ ' + (t16.famineShareMax * 100).toFixed(0) + '%（FAMINE_SHARE_MAX）</td><td class="' + (t16.famineShareOk ? 'ok' : 'fail') + '">' + (t16.famineShareOk ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>最大存檔大小</td><td>' + t16.maxSaveBytes + ' 位元組（' + escapeHtml(t16.maxSaveSeed) + '）</td><td>≤ ' + t16.saveWarnBytes + ' 位元組（4MB）</td><td class="' + (t16.saveUnder4MB ? 'ok' : 'fail') + '">' + (t16.saveUnder4MB ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>執行耗時</td><td>' + t16.elapsedSeconds.toFixed(2) + ' 秒</td><td>資訊回報（>60秒須注意）</td><td>—</td></tr>');
    h.push('</table></section>');

    var t17 = p2.t17;
    var t18 = p2.t18;
    h.push('<section class="card"><h2>測試 17、18：停下條件 (a)~(e) 與 12 個月季節旗標</h2><ul>');
    h.push('<li>測試 17：(a) 重大情報=' + t17.a + '、(b) 本國事件/糧荒含冷卻=' + t17.b + '（事件=' + t17.bEvent + '、糧荒冷卻=' + t17.bFamineCooldown + '）、(c) 本國盟約到期=' + t17.c + '、(d) 認知相關觸發=' + t17.d + '（非認知靜默=' + t17.dSecretSilent + '）、(e) 滿月上限=' + t17.e + '（' + t17.eMonths + '月） → <strong class="' + (t17.pass ? 'ok' : 'fail') + '">' + (t17.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 18：12 月季節旗標全對=' + t18.calOk + '、D-007 收成先於口糧=' + t18.d007Ok + '、觸發點純函式=' + (t18.pureOk && t18.trigTypesOk) + ' → <strong class="' + (t18.pass ? 'ok' : 'fail') + '">' + (t18.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('</ul></section>');
    return h.join('');
  }

  globalScope.GameTestRunnerPhase2 = {
    runPhase2Async: runPhase2Async,
    renderPhase2Html: renderPhase2Html
  };
})(window);
