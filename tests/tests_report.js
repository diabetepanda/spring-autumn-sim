/**
 * tests/tests_report.js
 * 將測試結果渲染至 tests.html 畫面。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderReport(root, results) {
    var t1 = results.t1;
    var t2 = results.t2;
    var t3 = results.t3;
    var t4 = results.t4;
    var t5 = results.t5;
    var t6 = results.t6;
    var t7 = results.t7;
    var t8 = results.t8;
    var t9 = results.t9;
    var t10 = results.t10;
    var testsSummary = results.testsSummary;
    var passedTotal = results.passedTotal;
    var totalTests = testsSummary.length;

    var html = [];
    html.push('<div class="summary-box ' + (passedTotal === totalTests ? 'ok' : 'fail') + '">');
    html.push('<strong>總覽：' + passedTotal + ' / ' + totalTests + ' 項通過</strong>');
    html.push('<ul>');
    testsSummary.forEach(function (t) {
      html.push('<li class="' + (t.pass ? 'ok' : 'fail') + '">測試 ' + t.id + '（' + escapeHtml(t.name) + '）：' + (t.pass ? '通過' : '失敗') + '</li>');
    });
    html.push('</ul></div>');

    html.push('<section class="card"><h2>測試 1：決定性</h2>');
    html.push('<p>連續 10 次一致：' + t1.hashes10Ok + ' ｜ 交錯生成（A-B-A / B-A）一致：' + t1.interleaveOk + '</p>');
    html.push('<p>種子 A 雜湊：<code>' + escapeHtml(t1.sampleHashA) + '</code> ｜ 種子 B 雜湊：<code>' + escapeHtml(t1.sampleHashB) + '</code></p></section>');

    html.push('<section class="card"><h2>測試 2：200 種子批量報告</h2>');
    html.push('<p>通過數：<strong>' + t2.passCount + '</strong> ｜ 失敗數：<strong>' + t2.failCount + '</strong></p>');
    html.push('<p class="' + (t2.avgExceeded ? 'red-alert' : '') + '">平均重生次數：<strong>' + t2.avgAttempts.toFixed(3) +
      '</strong>（平均值警戒門檻 REGEN_AVG_WARN = ' + Game.Balance.DEFAULT_CONST.REGEN_AVG_WARN + '）' +
      (t2.avgExceeded ? ' 【警告：平均超過 ' + Game.Balance.DEFAULT_CONST.REGEN_AVG_WARN + '，生成器問題，應修生成邏輯，不得放寬檢查】' : '') + '</p>');
    html.push('<p>最大重生次數：<strong>' + t2.maxAttempts +
      '</strong>（單次重試上限 MAX_REGEN_ATTEMPTS = ' + Game.Balance.DEFAULT_CONST.MAX_REGEN_ATTEMPTS + '）</p>');
    html.push('<p>國力級別分佈：T1=' + t2.tierDist[1] + '、T2=' + t2.tierDist[2] + '、T3=' + t2.tierDist[3] + '、T4=' + t2.tierDist[4] + '、T5=' + t2.tierDist[5] + '</p>');

    html.push('<h3>各檢查編號失敗次數排行（含重生淘汰世界）</h3>');
    if (t2.failRank.length === 0) {
      html.push('<p>所有 200 個種子皆初次生成即通過，無淘汰紀錄。</p>');
    } else {
      html.push('<table><tr><th>編號</th><th>失敗次數</th></tr>');
      t2.failRank.forEach(function (r) {
        html.push('<tr><td>' + escapeHtml(r.id) + '</td><td>' + r.count + '</td></tr>');
      });
      html.push('</table>');
    }

    html.push('<h3>數值檢查分布（最小 / 中位數 / 最大）</h3><table><tr><th>檢查</th><th>最小</th><th>中位數</th><th>最大</th></tr>');
    t2.numericStats.forEach(function (ns) {
      html.push('<tr><td>' + escapeHtml(ns.id) + '</td><td>' + ns.min.toFixed(3) + '</td><td>' + ns.median.toFixed(3) + '</td><td>' + ns.max.toFixed(3) + '</td></tr>');
    });
    html.push('</table></section>');

    html.push('<section class="card"><h2>測試 3：B1~B13 壞世界與 B13 雙算法</h2>');
    if (t3.b13Detail) {
      html.push('<p class="' + (t3.b13Detail.straddle ? 'ok' : 'fail') + '">B13 雙算法數值對照（門檻 THREAT_RATIO_MAX = ' + t3.b13Detail.threshold + '）：正確算法 C1 = <strong>' +
        t3.b13Detail.correctVal.toFixed(4) + '</strong>（應失敗） vs 錯誤算法 C1 = <strong>' +
        t3.b13Detail.wrongVal.toFixed(4) + '</strong>（誤判通過） → 分居門檻兩側：' + t3.b13Detail.straddle + '</p>');
    }
    html.push('<table><tr><th>編號</th><th>名稱</th><th>預期</th><th>實際 failedIds</th><th>結果</th></tr>');
    t3.rows.forEach(function (r) {
      html.push('<tr><td>' + r.id + '</td><td>' + escapeHtml(r.name) + '</td><td>' + r.expect.mode + ': ' + r.expect.ids.join(', ') +
        '</td><td>' + (r.actualFailed.join(', ') || '（無）') + '</td><td class="' + (r.pass ? 'ok' : 'fail') + '">' + (r.pass ? '通過' : '失敗') + '</td></tr>');
    });
    html.push('</table></section>');

    html.push('<section class="card"><h2>測試 4：G1~G3 好世界對照組</h2><table><tr><th>編號</th><th>名稱</th><th>關注國活路</th><th>failedIds</th><th>結果</th></tr>');
    t4.rows.forEach(function (r) {
      html.push('<tr><td>' + r.id + '</td><td>' + escapeHtml(r.name) + '</td><td>' + r.focusPaths.join(', ') +
        '</td><td>' + (r.failedIds.join(', ') || '（無）') + '</td><td class="' + (r.pass ? 'ok' : 'fail') + '">' + (r.pass ? '通過' : '失敗') + '</td></tr>');
    });
    html.push('</table></section>');

    html.push('<section class="card"><h2>測試 5：常數敏感度（v0.4 雙極端）</h2>');
    var dualPassCount = t5.results.filter(function (r) { return r.reacted; }).length;
    html.push('<p>雙邊通過數：<strong>' + dualPassCount + ' / ' + t5.results.length + '</strong></p>');
    html.push('<p>未雙邊翻轉清單（' + t5.unresponsive.length + ' 項）：' +
      (t5.unresponsive.length
        ? '<strong class="fail">' + escapeHtml(t5.unresponsive.map(function (u) {
            return u.key + '（嚴格端=' + u.strictOk + ', 寬鬆端=' + u.lenientOk + '）';
          }).join('；')) + '</strong>'
        : '<strong class="ok">無（全部通過）</strong>') + '</p>');
    html.push('<p>免測常數：' + t5.nonCheckerConsts.map(function (n) { return n.key + '（' + n.note + '）'; }).join('；') + '</p>');
    html.push('<table><tr><th>常數</th><th>對應編號</th><th>嚴格端世界</th><th>嚴格端數值（前 → 後）</th><th>寬鬆端世界</th><th>寬鬆端數值（前 → 後）</th><th>結果</th></tr>');
    t5.results.forEach(function (r) {
      var sTxt = r.strict.ok ? (r.strict.flippedId + '：' + r.strict.beforeVal + ' → ' + r.strict.afterVal) : '未翻轉';
      var lTxt = r.lenientExempt
        ? (r.lenient.note || '寬鬆端免測（預設已為最小值）')
        : (r.lenient.ok ? (r.lenient.flippedId + '：' + r.lenient.beforeVal + ' → ' + r.lenient.afterVal) : '未翻轉');
      html.push('<tr><td>' + escapeHtml(r.key) + '</td><td>' + escapeHtml(r.targetId) +
        '</td><td>' + escapeHtml(r.strict.worldName) + '</td><td>' + escapeHtml(sTxt) +
        '</td><td>' + escapeHtml(r.lenient.worldName) + '</td><td>' + escapeHtml(lTxt) +
        '</td><td class="' + (r.reacted ? 'ok' : 'fail') + '">' + (r.reacted ? '通過' : '失敗') + '</td></tr>');
    });
    html.push('</table></section>');

    html.push('<section class="card"><h2>測試 6：地圖連通、領地自身連通、小邦相鄰與無重名（全部 ' + t6.total + ' 顆種子）</h2>');
    html.push('<p>總通過數：<strong>' + t6.passCount + ' / ' + t6.total + '</strong> ｜ W1 全圖連通：' + t6.w1PassCount + ' / ' + t6.total +
      ' ｜ W2 無重名：' + t6.w2PassCount + ' / ' + t6.total +
      ' ｜ 領地自身連通與小邦相鄰：' + t6.territoryPassCount + ' / ' + t6.total + '</p>');
    if (t6.failedRows.length === 0) {
      html.push('<p class="ok">全部 ' + t6.total + ' 顆種子皆通過，無異常紀錄。</p></section>');
    } else {
      html.push('<table><tr><th>失敗種子</th><th>W1 全圖連通</th><th>W2 無重名</th><th>領地自身連通與小邦相鄰</th></tr>');
      t6.failedRows.forEach(function (r) {
        html.push('<tr><td>' + escapeHtml(r.seed) + '</td><td>' + r.w1Pass + '</td><td>' + r.w2Pass + '</td><td>' + escapeHtml(r.territoryAndMinors.reason) + '</td></tr>');
      });
      html.push('</table></section>');
    }

    html.push('<section class="card"><h2>測試 7、8、9、10：隔離、存檔竄改偵測、純函式、AI 金鑰不外洩</h2><ul>');
    html.push('<li>測試 7（Session 無真相函式=' + !t7.hasTruthFnOnSession + '、無外洩=' + !t7.leaked + '、公開防污染=' + t7.unpollutedPublic + '、truth/worldHash 未變=' + t7.truthUnchanged + '）：<strong class="' + (t7.pass ? 'ok' : 'fail') + '">' + (t7.pass ? '通過' : '失敗') + '</strong></li>');
    html.push('<li>測試 8（往返=' + t8.roundtripOk + '、檢查碼偵測=' + t8.checksumDetected + '、版本偵測=' + t8.versionDetected + '、generatorVersion 偵測=' + t8.genVerDetected + '、worldHash 偵測=' + t8.worldHashDetected + '）：<strong class="' + (t8.pass ? 'ok' : 'fail') + '">' + (t8.pass ? '通過' : '失敗') + '</strong></li>');
    html.push('<li>測試 9（world 不變=' + t9.worldMatch + '、CONST 不變=' + t9.constMatch + '）：<strong class="' + (t9.pass ? 'ok' : 'fail') + '">' + (t9.pass ? '通過' : '失敗') + '</strong></li>');
    html.push('<li>測試 10（主控台無外洩=' + !t10.consoleLeak + '、場景：' +
      escapeHtml(t10.scenarios.map(function (s) { return s.name + '=' + s.pass; }).join('，')) +
      '）：<strong class="' + (t10.pass ? 'ok' : 'fail') + '">' + (t10.pass ? '通過' : '失敗') + '</strong></li>');
    html.push('</ul></section>');

    if (results.p2 && globalScope.GameTestRunnerPhase2) {
      html.push(globalScope.GameTestRunnerPhase2.renderPhase2Html(results.p2));
    }
    if (results.p3 && globalScope.GameTestRunnerPhase3) {
      html.push(globalScope.GameTestRunnerPhase3.renderPhase3Html(results.p3));
    }

    root.innerHTML = html.join('');
  }

  globalScope.GameTestReport = {
    renderReport: renderReport
  };
})(window);
