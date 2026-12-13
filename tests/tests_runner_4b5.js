/**
 * tests/tests_runner_4b5.js
 * 4B-5「會盟與廷議」（測試 87～94）串接器。
 * 包住既有 renderReport，不改 tests_runner.js 與舊測試判定。
 */
(function (globalScope) {
  'use strict';

  function runPhase4b5() {
    var rows = [];
    var out = { rows: rows };
    var TS = globalScope.GameTestPhase4b5Summit;
    if (TS) {
      var t87 = TS.runTest87SummitFrequencyAndBg();
      var t88 = TS.runTest88AgendaGuessAndIsolation();
      var t89 = TS.runTest89DarkDealsAndBribeExpose();
      var t90 = TS.runTest90VotesPactsCallArmsAndBetrayal();
      rows.push({ id: 87, name: 'D-072 會盟觸發頻率、單場上限與 AI 背景結算入情報', pass: t87.pass, detail: t87.detail });
      rows.push({ id: 88, name: 'D-073 隱藏盤算真相隔離與情報品質提升推測準確度', pass: t88.pass, detail: t88.detail });
      rows.push({ id: 89, name: 'D-073 會前暗盤四行動雙分支、AP 限制與收買揭發扣信', pass: t89.pass, detail: t89.detail });
      rows.push({ id: 90, name: 'D-074 盟主加權表決、條款生效、停下、號召出兵與背盟記仇', pass: t90.pass, detail: t90.detail });
      out.t87 = t87; out.t88 = t88; out.t89 = t89; out.t90 = t90;
    }
    var TD = globalScope.GameTestPhase4b5CourtDebate;
    if (TD) {
      var t91 = TD.runTest91TriggersCapStanceAndIsolation();
      var t92 = TD.runTest92QualityStats();
      var t93 = TD.runTest93AdoptImpactRebelEstAndB6();
      var t94 = TD.runTest94SaveDeterminismAndStats();
      rows.push({ id: 91, name: 'D-075 廷議觸發、年上限、合併停下、立場互駁與真相隔離', pass: t91.pass, detail: t91.detail });
      rows.push({ id: 92, name: 'D-076 多種子統計：能臣優於庸臣、佞臣迎合與忠臣直言', pass: t92.pass, detail: t92.detail });
      rows.push({ id: 93, name: 'D-077/078 忠誠怨氣叛變連動、採納執行操作、事後回饋與 B6 對話', pass: t93.pass, detail: t93.detail });
      rows.push({ id: 94, name: 'D-072~078 存讀檔往返、同種子重現、最大存檔與三亂世 10 年統計', pass: t94.pass, detail: t94.detail });
      out.t91 = t91; out.t92 = t92; out.t93 = t93; out.t94 = t94;
    }
    return out;
  }

  var report = globalScope.GameTestReport;
  if (report && typeof report.renderReport === 'function') {
    var baseRender = report.renderReport;
    report.renderReport = function (root, results) {
      var extra = runPhase4b5();
      var merged = (results.testsSummary || []).concat(extra.rows);
      var next = Object.assign({}, results, {
        testsSummary: merged,
        passedTotal: merged.filter(function (x) { return x.pass; }).length,
        p4b5: extra
      });
      baseRender(root, next);
      if (root && typeof document !== 'undefined') {
        var box = document.createElement('div');
        var html = ['<div class="card"><h2>4B-5 會盟與廷議（測試 87～94）</h2><ul>'];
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

  globalScope.GameTestRunnerPhase4B5 = { runPhase4b5: runPhase4b5 };
})(window);
