/**
 * tests/tests_runner_4b4.js
 * 4B-4「壓迫感與談判」（測試 80～86）串接器。
 * 包住既有 renderReport，不改 tests_runner.js 與舊測試判定。
 */
(function (globalScope) {
  'use strict';

  function runPhase4b4() {
    var rows = [];
    var out = { rows: rows };
    var TP = globalScope.GameTestPhase4b4Pressure;
    if (TP) {
      var t80 = TP.runTest80CovetScoringAndPick();
      var t81 = TP.runTest81MassingErrorIsolationAndReeval();
      var t82 = TP.runTest82UltimatumFlows();
      var t83 = TP.runTest83CapSaveAndDeterminism();
      rows.push({ id: 80, name: 'D-066 A1 覬覦分數六因子排序與加權抽選', pass: t80.pass });
      rows.push({ id: 81, name: 'D-067 A2 屯兵預警誤差收窄、真相隔離、單次停下與增防重評', pass: t81.pass });
      rows.push({ id: 82, name: 'D-068 A2 勒索完整流程（接受／拒絕／談判成交／談判破裂）', pass: t82.pass });
      rows.push({ id: 83, name: 'D-065/066 同時對玩家開戰上限、亂世存讀檔往返與決定性', pass: t83.pass });
      out.t80 = t80; out.t81 = t81; out.t82 = t82; out.t83 = t83;
    }
    var TN = globalScope.GameTestPhase4b4Negotiation;
    if (TN) {
      var t84 = TN.runTest84NegotiationEngine();
      var t85 = TN.runTest85BluffAndPeaceExpire();
      var t86 = TN.runTest86DifficultyStats();
      rows.push({ id: 84, name: 'D-069 B1~B6 通用談判三場合五行動、耐心歸零、估計收窄與停快轉', pass: t84.pass });
      rows.push({ id: 85, name: 'D-070 B4 虛張聲勢成敗扣信與 C-1 和議 3 月逾期規則', pass: t85.pass });
      rows.push({ id: 86, name: 'D-065 A4 三種亂世程度 10 年統計門檻與存檔上限', pass: t86.pass });
      out.t84 = t84; out.t85 = t85; out.t86 = t86;
    }
    return out;
  }

  var report = globalScope.GameTestReport;
  if (report && typeof report.renderReport === 'function') {
    var baseRender = report.renderReport;
    report.renderReport = function (root, results) {
      var extra = runPhase4b4();
      var merged = (results.testsSummary || []).concat(extra.rows);
      var next = Object.assign({}, results, {
        testsSummary: merged,
        passedTotal: merged.filter(function (x) { return x.pass; }).length,
        p4b4: extra
      });
      baseRender(root, next);
      if (root && typeof document !== 'undefined') {
        var box = document.createElement('div');
        var html = ['<div class="card"><h2>4B-4 壓迫感與談判（測試 80～86）</h2><ul>'];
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

  globalScope.GameTestRunnerPhase4B4 = { runPhase4b4: runPhase4b4 };
})(window);
