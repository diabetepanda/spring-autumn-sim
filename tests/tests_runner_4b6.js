/**
 * tests/tests_runner_4b6.js
 * 4B-6「體感加強與數值調整」（測試 95～98）串接器。
 * 包住既有 renderReport，不改 tests_runner.js 與舊測試判定。
 */
(function (globalScope) {
  'use strict';

  function runPhase4b6() {
    var rows = [];
    var out = { rows: rows };
    var T6 = globalScope.GameTestPhase4b6Tuning;
    if (T6) {
      var t95 = T6.runTest95InviteAndFirstSummit();
      var t96 = T6.runTest96RewardPunishMultAi();
      var t97 = T6.runTest97RewardPunishFeedbackAndQuotes();
      var t98 = T6.runTest98PactAndTributeStackingCap();
      rows.push({ id: 95, name: 'D-079/080 會盟受邀距離國力機率、標準首次會盟 24–48 月與常數單調性', pass: t95.pass, detail: t95.detail });
      rows.push({ id: 96, name: 'D-081 玩家賞罰獨立倍率、預覽實效一致與 AI 朝廷原值不變', pass: t96.pass, detail: t96.detail });
      rows.push({ id: 97, name: 'D-081 賞罰即時感知回饋、叛心前後區間、個性台詞與零真相外洩', pass: t97.pass, detail: t97.detail });
      rows.push({ id: 98, name: 'D-080 歲貢與活躍盟約疊加上限及單次納貢比例保護', pass: t98.pass, detail: t98.detail });
      out.t95 = t95; out.t96 = t96; out.t97 = t97; out.t98 = t98;
    }
    return out;
  }

  var report = globalScope.GameTestReport;
  if (report && typeof report.renderReport === 'function') {
    var baseRender = report.renderReport;
    report.renderReport = function (root, results) {
      var extra = runPhase4b6();
      var merged = (results.testsSummary || []).concat(extra.rows);
      var next = Object.assign({}, results, {
        testsSummary: merged,
        passedTotal: merged.filter(function (x) { return x.pass; }).length,
        p4b6: extra
      });
      baseRender(root, next);
      if (root && typeof document !== 'undefined') {
        var box = document.createElement('div');
        var html = ['<div class="card"><h2>4B-6 體感加強與數值調整（測試 95～98）</h2><ul>'];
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

  globalScope.GameTestRunnerPhase4B6 = { runPhase4b6: runPhase4b6 };
})(window);
