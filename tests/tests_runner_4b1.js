/**
 * tests/tests_runner_4b1.js
 * 4B-1 測試 55～60 串接。包住既有 renderReport，不改 tests_runner.js 的判定。
 */
(function (globalScope) {
  'use strict';

  function runPhase4b1() {
    var T = globalScope.GameTestPhase4b1;
    if (!T) {
      return { rows: [], detail: {} };
    }
    var t55 = T.runTest55GarrisonIgnoresTruth();
    var t56 = T.runTest56UnknownWithoutIntel();
    var t57 = T.runTest57CapBreakdown();
    var t58 = T.runTest58EffectMatches();
    var t59 = T.runTest59EvidencePerceptionOnly();
    var t60 = T.runTest60InspectLine();
    var t61 = T.runTest61FactionListAndStability();
    return {
      rows: [
        { id: 55, name: 'D-044 改真實兵力而感知不變時，建議守軍不變', pass: t55.pass },
        { id: 56, name: 'D-044 無鄰境情報時建議守軍顯示不詳', pass: t56.pass },
        { id: 57, name: 'D-045 兵力上限拆解各項加總等於實際上限', pass: t57.pass },
        { id: 58, name: 'D-046 科技白話估算與實際效果誤差 ≤ 1%', pass: t58.pass },
        { id: 59, name: 'D-047 證據強弱只依感知資料', pass: t59.pass },
        { id: 60, name: 'D-048 有情報時資訊列不再出現遠邦虛實不詳', pass: t60.pass },
        { id: 61, name: 'D-049 朝堂派系人數與名單一致，且不因結盟邊或舉報塌縮', pass: t61.pass }
      ],
      t55: t55, t56: t56, t57: t57, t58: t58, t59: t59, t60: t60, t61: t61
    };
  }

  var report = globalScope.GameTestReport;
  if (report && typeof report.renderReport === 'function') {
    var baseRender = report.renderReport;
    report.renderReport = function (root, results) {
      var extra = runPhase4b1();
      var merged = (results.testsSummary || []).concat(extra.rows);
      var next = Object.assign({}, results, {
        testsSummary: merged,
        passedTotal: merged.filter(function (x) { return x.pass; }).length,
        p4b1: extra
      });
      baseRender(root, next);
      if (root && typeof document !== 'undefined') {
        var box = document.createElement('div');
        var html = ['<div class="card"><h2>4B-1 資訊清楚化（測試 55～60）</h2><ul>'];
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

  globalScope.GameTestRunnerPhase4B1 = { runPhase4b1: runPhase4b1 };
})(window);
