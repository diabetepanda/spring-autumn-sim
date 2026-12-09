/**
 * tests/tests_runner_4b15c_4b3.js
 * 4B-1.5 C 回合（測試 70～75）與 4B-3 合縱外交（測試 76～79）串接器。
 * 包住既有 renderReport，不改 tests_runner.js 與舊測試判定。
 */
(function (globalScope) {
  'use strict';

  function runPhase4b15cAnd4b3() {
    var rows = [];
    var out = { rows: rows };
    var TC = globalScope.GameTestPhase4b15RoundC;
    if (TC) {
      var t70 = TC.runTest70PeaceProposalNoAutoDecide();
      var t71 = TC.runTest71ConditionalPeaceTerms();
      var t72 = TC.runTest72PostBattleLootAndSettlement();
      var t73 = TC.runTest73GeneralSuitabilityAndTruthIso();
      var t74 = TC.runTest74RebelIntervalAndRewardPreview();
      var t75 = TC.runTest75WarSummariesAndLegacySave();
      rows.push({ id: 70, name: 'D-057 C-1 AI 求和改建待覆提議（不替玩家擲骰、快轉停下、AI 間不變）', pass: t70.pass });
      rows.push({ id: 71, name: 'D-058 C-2 附條件和談（單純停戰／割讓一城／賠款、接受率與執行）', pass: t71.pass });
      rows.push({ id: 72, name: 'D-059 C-3 破城戰利品、玩家安撫／劫掠結算卡與 AI 固定預設', pass: t72.pass });
      rows.push({ id: 73, name: 'D-060 C-4 選將適任分（0～100、扣分明細、不建議分區與真相隔離）', pass: t73.pass });
      rows.push({ id: 74, name: 'D-061 C-5 官員叛心估計區間（含真值、耳目收窄、零洩漏）與賞罰預覽', pass: t74.pass });
      rows.push({ id: 75, name: 'D-059 C-6 戰役戰報總結（得失城池／兵損／戰利品／耗時）與舊檔相容', pass: t75.pass });
      out.t70 = t70; out.t71 = t71; out.t72 = t72; out.t73 = t73; out.t74 = t74; out.t75 = t75;
    }
    var T3 = globalScope.GameTestPhase4b3Coalition;
    if (T3) {
      var t76 = T3.runTest76PlayerCoalitionPreview();
      var t77 = T3.runTest77CoalitionDispatchMap();
      var t78 = T3.runTest78CoalitionBetrayal();
      var t79 = T3.runTest79AiCoalitionCapsRumors();
      rows.push({ id: 76, name: 'D-062 H-1 玩家發起合縱（1～3 國、分城約定、純感知預覽真相隔離）', pass: t76.pass });
      rows.push({ id: 77, name: 'D-062 H-2 盟軍限期實質出兵、地圖盟軍著色（零 S7）與聯軍進度', pass: t77.pass });
      rows.push({ id: 78, name: 'D-063 H-3 合縱背約與嫌隙（拖延出兵、私下議和、違反分城約定）', pass: t78.pass });
      rows.push({ id: 79, name: 'D-064 H-4/H-5 AI 合縱頻率上限、純感知傳聞不讀真相與舊存檔相容', pass: t79.pass });
      out.t76 = t76; out.t77 = t77; out.t78 = t78; out.t79 = t79;
    }
    return out;
  }

  var report = globalScope.GameTestReport;
  if (report && typeof report.renderReport === 'function') {
    var baseRender = report.renderReport;
    report.renderReport = function (root, results) {
      var extra = runPhase4b15cAnd4b3();
      var merged = (results.testsSummary || []).concat(extra.rows);
      var next = Object.assign({}, results, {
        testsSummary: merged,
        passedTotal: merged.filter(function (x) { return x.pass; }).length,
        p4b15c_4b3: extra
      });
      baseRender(root, next);
      if (root && typeof document !== 'undefined') {
        var box = document.createElement('div');
        var html = ['<div class="card"><h2>4B-1.5 C 回合 ＋ 4B-3 合縱外交（測試 70～79）</h2><ul>'];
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

  globalScope.GameTestRunnerPhase4B15C4B3 = { runPhase4b15cAnd4b3: runPhase4b15cAnd4b3 };
})(window);
