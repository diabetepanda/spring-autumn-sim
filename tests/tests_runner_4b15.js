/**
 * tests/tests_runner_4b15.js
 * 4B-1.5 A 回合測試 62～65 串接。包住既有 renderReport，不改 tests_runner.js 的判定。
 */
(function (globalScope) {
  'use strict';

  function runPhase4b15RoundA() {
    var T = globalScope.GameTestPhase4b15RoundA;
    if (!T) { return { rows: [] }; }
    var t62 = T.runTest62RecallStuckRegression();
    var t63 = T.runTest63FallbackButtonsAndSaveRepair();
    var t64 = T.runTest64FieldArmyInfoAndMapBadge();
    var t65 = T.runTest65SiegeStatusAndHalfLossStop();
    return {
      rows: [
        { id: 62, name: 'D-050 A-1 回師卡死回歸（AUDIT_STUCK_1、首邊／議和回師、無路拒令與非受阻禁突圍）', pass: t62.pass },
        { id: 63, name: 'D-050 A-1 連續受阻輾轉歸國、按鈕永不鎖死與舊存檔讀檔自動修復', pass: t63.pass },
        { id: 64, name: 'D-051 A-2 在外軍隊中文資訊、真剩餘月數（24月以上上限）與地圖小標籤', pass: t64.pass },
        { id: 65, name: 'D-051 A-2 攻城已圍月數、純己方戰況與折損過半停下奏報', pass: t65.pass }
      ],
      t62: t62, t63: t63, t64: t64, t65: t65
    };
  }

  var report = globalScope.GameTestReport;
  if (report && typeof report.renderReport === 'function') {
    var baseRender = report.renderReport;
    report.renderReport = function (root, results) {
      var extra = runPhase4b15RoundA();
      var merged = (results.testsSummary || []).concat(extra.rows);
      var next = Object.assign({}, results, {
        testsSummary: merged,
        passedTotal: merged.filter(function (x) { return x.pass; }).length,
        p4b15a: extra
      });
      baseRender(root, next);
      if (root && typeof document !== 'undefined') {
        var box = document.createElement('div');
        var html = ['<div class="card"><h2>4B-1.5 A 回合（測試 62～65）</h2><ul>'];
        extra.rows.forEach(function (r) {
          html.push('<li>測試 ' + r.id + '（' + r.name + '）：<strong class="' + (r.pass ? 'ok' : 'fail') + '">' +
            (r.pass ? '通過' : '失敗') + '</strong></li>');
        });
        html.push('</ul></div>');
        box.innerHTML = html.join('');
        if (box.firstChild) { root.appendChild(box.firstChild); }
      }
    };
  }

  globalScope.GameTestRunnerPhase4B15 = { runPhase4b15RoundA: runPhase4b15RoundA };
})(window);
