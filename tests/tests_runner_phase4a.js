/**
 * tests/tests_runner_phase4a.js
 * 第四階段 A 自動化測試 29～38 串接與 HTML 報表渲染器。
 */
(function (globalScope) {
  'use strict';

  function runPhase4aAsync(onProgress, onComplete) {
    var Core = globalScope.GameTestPhase4aCore;
    var War = globalScope.GameTestPhase4aWar;
    var t29 = Core.runTest29Determinism();
    var t30 = Core.runTest30SaveLoadConsistency();
    var t31 = Core.runTest31Atomicity();
    var t32 = Core.runTest32IsolationAndSpeed();
    var t33 = War.runTest33BattleReportsAndShare();
    var t34 = War.runTest34SiegeRelocateAndDelay();
    var t35 = War.runTest35Elimination();
    var t36 = War.runTest36DiplomacyCredit();

    globalScope.GameTestPhase4aHealth.runHealth50Async(onProgress, function (res) {
      var t37 = res.t37;
      var t38 = res.t38;
      var rows = [
        { id: 29, name: '4A 決定性（24 月規則模式）', pass: t29.pass },
        { id: 30, name: '4A 存讀一致與 schemaVersion=4', pass: t30.pass },
        { id: 31, name: '4A 命令與回合原子性回滾', pass: t31.pass },
        { id: 32, name: '4A 真相零外洩、加速雜湊不變與 serialize_fast 等價', pass: t32.pass },
        { id: 33, name: 'D-033 領兵兵權、戰報扭曲與次月核實', pass: t33.pass },
        { id: 34, name: '攻城易手、國都遷都與遠方城陷認知延遲', pass: t34.pass },
        { id: 35, name: '滅國移除活動國與狀態驗證', pass: t35.pass },
        { id: 36, name: '外交信用、背盟扣信與和約禁戰', pass: t36.pass },
        { id: 37, name: '4A 規則模式健康度（50 種子 × 120 月）', pass: t37.pass },
        { id: 38, name: 'D-034 預覽回執、摘要加總、城池貢獻與奏報失真', pass: t38.pass }
      ];
      var finish4a = function (p4ap) {
        var allRows = p4ap ? rows.concat(p4ap.summaryRows) : rows;
        onComplete({
          summaryRows: allRows,
          t29: t29, t30: t30, t31: t31, t32: t32, t33: t33, t34: t34, t35: t35, t36: t36, t37: t37, t38: t38,
          p4ap: p4ap
        });
      };
      if (globalScope.GameTestRunnerPhase4AP) {
        globalScope.GameTestRunnerPhase4AP.runPhase4apAsync(onProgress, finish4a);
      } else {
        finish4a(null);
      }
    });
  }

  function renderPhase4aSectionHtml(p4) {
    if (!p4) { return ''; }
    var h = ['<div class="card"><h2>第四階段 A 與 D-034 測試報表（測試 29～38）</h2><ul>'];
    p4.summaryRows.filter(function (r) { return r.id <= 38; }).forEach(function (r) {
      h.push('<li>測試 ' + r.id + '（' + r.name + '）：<strong class="' + (r.pass ? 'ok' : 'fail') + '">' + (r.pass ? '通過' : '失敗') + '</strong></li>');
    });
    h.push('</ul>');
    var t37 = p4.t37;
    h.push('<p>測試 37 健康度：戰爭/十年=' + t37.warsPerDecade + '｜主要國滅/十年=' + t37.elimMajorPerDecade +
      '｜小邦滅/十年=' + t37.elimMinorPerDecade + '｜最大國占比=' + (t37.maxSnowballShare * 100).toFixed(1) + '%' +
      '｜易手種子比=' + (t37.captureSeedRatio * 100).toFixed(1) + '%｜玩家存活率=' + (t37.playerSurvivalRatio * 100).toFixed(1) + '%' +
      '｜重決/國年=' + t37.redecidesPerCountryYear + '｜第10年糧荒=' + (t37.famineShare * 100).toFixed(1) + '%' +
      '｜最大存檔=' + t37.maxSaveBytes + ' B｜首年被攻滅比=' + (t37.firstYearElimRatio * 100).toFixed(2) + '%</p>');
    h.push('</div>');
    if (p4.p4ap && globalScope.GameTestRunnerPhase4AP) {
      h.push(globalScope.GameTestRunnerPhase4AP.renderPhase4apSectionHtml(p4.p4ap));
    }
    return h.join('');
  }

  globalScope.GameTestRunnerPhase4A = {
    runPhase4aAsync: runPhase4aAsync,
    renderPhase4aSectionHtml: renderPhase4aSectionHtml
  };
})(window);
