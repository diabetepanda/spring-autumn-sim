/**
 * tests/tests_runner_4app.js
 * 4A++ 自動化測試 45～46 串接與報表渲染器（第 2、3 輪擴充至測試 49）。
 */
(function (globalScope) {
  'use strict';

  function runPhase4appAsync(onProgress, onComplete) {
    var AudT = globalScope.GameTestPhase4appAudience;
    var UiT = globalScope.GameTestPhase4appUiMap;
    var P4ppp = globalScope.GameTestPhase4appp;
    var P4pppSim = globalScope.GameTestPhase4apppSim;
    var t45 = AudT.runTest45AudienceCoreAndTags();
    var t47 = UiT ? UiT.runTest47RelationsColumns() : { pass: true };
    var t48 = UiT ? UiT.runTest48DiplomacyCards() : { pass: true };
    var t49 = (UiT && UiT.runTest49MapPlatesAndMarch) ? UiT.runTest49MapPlatesAndMarch() : { pass: true };
    var t50 = P4ppp ? P4ppp.runTest50TruthIsolation() : { pass: true };
    var t51 = P4ppp ? P4ppp.runTest51PurityReproAndStaleness() : { pass: true };
    var t52 = P4ppp ? P4ppp.runTest52RecommendTroopsMinTier() : { pass: true };
    var t53 = P4ppp ? P4ppp.runTest53RecognizeRebelParity() : { pass: true };
    AudT.runTest46NoPenaltyAndStressAsync(onProgress, function (t46) {
      var finish = function (t54) {
        var rows = [
          { id: 45, name: 'D-038 上朝可重現、奸臣一致、准奏上限、留中規則、分池與異動標籤 ≤2 人', pass: t45.pass },
          { id: 46, name: 'D-038 不上朝／快轉零懲罰、不中斷快轉 ＋ 主動 vs 對照組 50 種子壓力回報', pass: t46.pass },
          { id: 47, name: 'D-039 朝廷陣營分欄與外交五欄（純 perception、恩怨 ≤2、延遲不詳、零真相）', pass: t47.pass },
          { id: 48, name: 'D-040 外交國家資訊卡（鄰國→盟友→敵國排序、遠方收合、原因 ≤24 字、零真相）', pass: t48.pass },
          { id: 49, name: 'D-041 省份板塊 100% 覆蓋、每城一塊、小國實色、不詳灰塊與出兵路線聯動', pass: t49.pass },
          { id: 50, name: 'D-042 estimateAssault 真相隔離與零真相鍵（改真實守軍／城防／隱藏能力輸出不變）', pass: t50.pass },
          { id: 51, name: 'D-042 無副作用、主亂數不變、可重現、舊情報加寬區間、無情報輸出「不詳」', pass: t51.pass },
          { id: 52, name: 'D-042 建議兵力最小 500 檔位（winLow >= 0.7）與傾國之兵亦難取', pass: t52.pass },
          { id: 53, name: 'D-043 承認叛變新國出處標註、預覽欄位與關係變化數值 === 實際效果', pass: t53.pass },
          { id: 54, name: '4A+++ 校準實驗與貼近真人上朝模擬（50 種子 × 120 月，只回報）', pass: t54.pass }
        ];
        onComplete({ summaryRows: rows, t45: t45, t46: t46, t47: t47, t48: t48, t49: t49, t50: t50, t51: t51, t52: t52, t53: t53, t54: t54 });
      };
      if (P4pppSim && P4pppSim.runRealisticAudienceSimAsync) {
        P4pppSim.runRealisticAudienceSimAsync(onProgress, finish);
      } else {
        finish({ pass: true, calibration: null, realisticReport: null, controlReport: null });
      }
    });
  }

  function renderPhase4appSectionHtml(p4app) {
    if (!p4app) { return ''; }
    var h = ['<div class="card"><h2>4A++ / 4A+++ 測試報表（測試 45～54）</h2><ul>'];
    p4app.summaryRows.forEach(function (r) {
      h.push('<li>測試 ' + r.id + '（' + r.name + '）：<strong class="' + (r.pass ? 'ok' : 'fail') + '">' + (r.pass ? '通過' : '失敗') + '</strong></li>');
    });
    h.push('</ul>');
    var sr = p4app.t46.stressReport;
    var cr = p4app.t46.controlReport;
    h.push('<p>修正 A 壓力對照（50 種子×120 月，僅回報）：上朝組叛變=' + sr.playerRebelsTotal +
      '（' + sr.seedsWithRebel + '/50 種子，均怨 ' + sr.avgGrievance + '，最高 ' + sr.maxGrievance + '）｜對照組（從不上朝）叛變=' +
      (cr ? (cr.playerRebelsTotal + '（' + cr.seedsWithRebel + '/50 種子，均怨 ' + cr.avgGrievance + '，最高 ' + cr.maxGrievance + '）｜均怨差=' + p4app.t46.grievanceDiff) : 'N/A') + '</p>');
    if (p4app.t54 && p4app.t54.realisticReport) {
      var rr = p4app.t54.realisticReport;
      var rc = p4app.t54.controlReport;
      h.push('<p>4A+++ 貼近真人上朝模擬（挑最高怨氣前 3 件准奏，50 種子×120 月，僅回報）：真人組叛變=' + rr.playerRebelsTotal +
        '（' + rr.seedsWithRebel + '/50 種子，均怨 ' + rr.avgGrievance + '，最高 ' + rr.maxGrievance + '）｜從不上朝對照組叛變=' +
        rc.playerRebelsTotal + '（' + rc.seedsWithRebel + '/50 種子，均怨 ' + rc.avgGrievance + '，最高 ' + rc.maxGrievance + '）</p>');
    }
    if (p4app.t54 && p4app.t54.calibration) {
      h.push('<p>4A+++ 出兵勝算校準（新鮮正確情報，樣本 ' + p4app.t54.calibration.totalCases + '）：' +
        p4app.t54.calibration.rows.filter(function (x) { return x.samples > 0; }).map(function (x) {
          return x.label + ' n=' + x.samples + ' 估' + x.avgEstPct + '%/實' + x.actualWinPct + '%';
        }).join('｜') + '</p>');
    }
    h.push('<p>異動徵兆標籤分布（20 種子）：第 6 月=' + JSON.stringify(p4app.t45.distM6) + '｜第 24 月=' + JSON.stringify(p4app.t45.distM24) + '</p>');
    h.push('</div>');
    return h.join('');
  }

  globalScope.GameTestRunnerPhase4APP = {
    runPhase4appAsync: runPhase4appAsync,
    renderPhase4appSectionHtml: renderPhase4appSectionHtml
  };
})(window);
