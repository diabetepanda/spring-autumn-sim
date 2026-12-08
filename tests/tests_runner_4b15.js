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
    var TB = globalScope.GameTestPhase4b15RoundB;
    var rows = [
      { id: 62, name: 'D-050 A-1 回師卡死回歸（AUDIT_STUCK_1、首邊／議和回師、無路拒令與非受阻禁突圍）', pass: t62.pass },
      { id: 63, name: 'D-050 A-1 連續受阻輾轉歸國、按鈕永不鎖死與舊存檔讀檔自動修復', pass: t63.pass },
      { id: 64, name: 'D-051 A-2 在外軍隊中文資訊、真剩餘月數（24月以上上限）與地圖小標籤', pass: t64.pass },
      { id: 65, name: 'D-051 A-2 攻城已圍月數、純己方戰況與折損過半停下奏報', pass: t65.pass }
    ];
    var out = { rows: rows, t62: t62, t63: t63, t64: t64, t65: t65 };
    if (TB) {
      var t66 = TB.runTest66DashboardMount();
      var t67 = TB.runTest67GeneralSuspicion();
      var t68 = TB.runTest68CallAllyPreviewAndExecution();
      var t69 = TB.runTest69ScoutWarningPerceptionAndMap();
      rows.push({ id: 66, name: 'D-052 B-3 國情總覽掛回、感知值標 *、近月折線趨勢與零真相外洩', pass: t66.pass });
      rows.push({ id: 67, name: 'D-053 B-4 異動警告與朝堂標籤一致（≤2 人）、白話選將理由與真相隔離', pass: t67.pass });
      rows.push({ id: 68, name: 'D-054 B-5(a) 約盟共伐按鈕、純感知預覽、冷卻與認知邊同步', pass: t68.pass });
      rows.push({ id: 69, name: 'D-055 B-5(b) 敵軍來犯斥候預警（延遲、模糊、地圖純感知繪製、零真相事件）', pass: t69.pass });
      out.t66 = t66; out.t67 = t67; out.t68 = t68; out.t69 = t69;
    }
    return out;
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
        var html = ['<div class="card"><h2>4B-1.5 A／B 回合（測試 62～69）</h2><ul>'];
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
