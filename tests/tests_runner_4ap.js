/**
 * tests/tests_runner_4ap.js
 * 4A+ 自動化測試 39～44 串接與 HTML 報表渲染器。
 */
(function (globalScope) {
  'use strict';

  function runPhase4apAsync(onProgress, onComplete) {
    var Core = globalScope.GameTestPhase4apCore;
    var Mem = globalScope.GameTestPhase4apMemorials;
    var t39 = Core.runTest39DeterminismAndLegacySave();
    var t40 = Core.runTest40IsolationAndSchemerParity();
    var t41 = Mem.runTest41MemorialFlowAndExpiry();
    var t42 = Core.runTest42RankLengthsAndCards();
    var t44 = Mem.runTest44Layout1280x800();

    globalScope.GameTestPhase4apHealth.runHealth4ap50Async(onProgress, function (t43) {
      var rows = [
        { id: 39, name: '4A+ 決定性、存讀一致與舊 4A 存檔相容推進 12 月', pass: t39.pass },
        { id: 40, name: '4A+ 零真相洩漏、他國不詳延遲與奸臣版預覽回執逐字一致', pass: t40.pass },
        { id: 41, name: '奏章預覽與執行一致、延遲後果、逾期預設後果與快轉停下', pass: t41.pass },
        { id: 42, name: '本月要事 Top 3 排序、全部文字長度上限與 Top 6 人物卡', pass: t42.pass },
        { id: 43, name: '4A+ 健康度模擬（50 種子 × 120 月）與測試 25 叛變對照', pass: t43.pass },
        { id: 44, name: '1280×800 一屏版面無整頁捲動與地圖／6 分頁切換', pass: t44.pass }
      ];
      if (globalScope.GameTestRunnerPhase4APP) {
        globalScope.GameTestRunnerPhase4APP.runPhase4appAsync(onProgress, function (p4app) {
          onComplete({ summaryRows: rows.concat(p4app.summaryRows), t39: t39, t40: t40, t41: t41, t42: t42, t43: t43, t44: t44, p4app: p4app });
        });
      } else {
        onComplete({ summaryRows: rows, t39: t39, t40: t40, t41: t41, t42: t42, t43: t43, t44: t44 });
      }
    });
  }

  function renderPhase4apSectionHtml(p4ap) {
    if (!p4ap) { return ''; }
    var h = ['<div class="card"><h2>4A+ 遊戲體驗測試報表（測試 39～44）</h2><ul>'];
    p4ap.summaryRows.slice(0, 6).forEach(function (r) {
      h.push('<li>測試 ' + r.id + '（' + r.name + '）：<strong class="' + (r.pass ? 'ok' : 'fail') + '">' + (r.pass ? '通過' : '失敗') + '</strong></li>');
    });
    h.push('</ul>');
    var t43 = p4ap.t43;
    h.push('<p>測試 43 健康度：緊急奏章年均(批閱組)=' + t43.memPerYear + '／年（被動組=' + t43.memPerYearPassive + '）｜六類占比=' + JSON.stringify(t43.catShares) +
      '｜叛變/十年=' + t43.rebelsPerDecade + '｜玩家被動叛變上限=' + t43.playerPassiveMax + '｜最大存檔=' + t43.maxSaveBytes + ' B</p>');
    h.push('</div>');
    if (p4ap.p4app && globalScope.GameTestRunnerPhase4APP) {
      h.push(globalScope.GameTestRunnerPhase4APP.renderPhase4appSectionHtml(p4ap.p4app));
    }
    return h.join('');
  }

  globalScope.GameTestRunnerPhase4AP = {
    runPhase4apAsync: runPhase4apAsync,
    renderPhase4apSectionHtml: renderPhase4apSectionHtml
  };
})(window);
