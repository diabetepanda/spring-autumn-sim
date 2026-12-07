/**
 * tests/tests_runner_phase3.js
 * 第三階段測試（編號 19~27）執行串接與報表 HTML 渲染。
 */
(function (globalScope) {
  'use strict';

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function runPhase3Async(onProgress, onComplete) {
    var initIso = globalScope.GameTestCourtInitIso;
    var rebSucc = globalScope.GameTestCourtRebelSucc;
    var repCmd = globalScope.GameTestCourtReportsCmd;
    var health = globalScope.GameTestCourtHealth;

    var t19 = initIso.runTest19InitAndRisks();
    var t21 = rebSucc.runTest21NewCountryStructure();
    var t23 = initIso.runTest23CourtTruthIsolation();
    var t24 = repCmd.runTest24ReportAccuracy();
    var t26 = repCmd.runTest26CommandsAndSideEffects();
    var t27 = initIso.runTest27CourtDeterminismAndSaveLoad();

    health.runPhase3Sim50Async(onProgress, function (t25) {
      var t20 = rebSucc.runTest20GateConstructed(t25);
      var t22 = rebSucc.runTest22SuccessionAndTriggers(t25);

      var summaryRows = [
        { id: 19, name: '第三階段：朝廷生成決定性與內憂真相一致', pass: t19.pass },
        { id: 20, name: '第三階段：叛變「有跡可循」閘門（D-026，50×120月）', pass: t20.pass },
        { id: 21, name: '第三階段：叛變新國結構、連通、命名與存讀一致（D-028）', pass: t21.pass },
        { id: 22, name: '第三階段：繼承鏈、幼主攝政、零無主國與新觸發點', pass: t22.pass },
        { id: 23, name: '第三階段：朝廷真相零外洩與防污染', pass: t23.pass },
        { id: 24, name: '第三階段：大臣奏報準確度統計與四種扭曲驗證（D-027）', pass: t24.pass },
        { id: 25, name: '第三階段：50 種子 × 120 月朝廷健康度模擬', pass: t25.pass },
        { id: 26, name: '第三階段：7 類玩家朝廷命令效果、副作用、逼宮鎖與原子性', pass: t26.pass },
        { id: 27, name: '第三階段：含朝廷操作之決定性與存讀一致', pass: t27.pass }
      ];

      onComplete({
        summaryRows: summaryRows,
        t19: t19, t20: t20, t21: t21, t22: t22, t23: t23,
        t24: t24, t25: t25, t26: t26, t27: t27
      });
    });
  }

  function renderPhase3Html(p3) {
    if (!p3) { return ''; }
    var h = [];
    h.push('<section class="card"><h2>測試 19~27：第三階段朝廷、奏報、叛變與繼承</h2><ul>');
    h.push('<li>測試 19（生成與內憂一致）：決定性=' + p3.t19.detOk + '、小邦無朝廷=' + p3.t19.minorCleanOk + '、內憂對照=' + p3.t19.riskMatchOk + '（檢核 ' + JSON.stringify(p3.t19.checkedRisks) + '） → <strong class="' + (p3.t19.pass ? 'ok' : 'fail') + '">' + (p3.t19.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 20（有跡可循 D-026）：未達門檻延後=' + p3.t20.delayedWhenTooEarly + '、50×120月玩家國叛變檢核=' + p3.t20.playerRebelsChecked + ' 次（違規 ' + p3.t20.playerRebelViolations + '） → <strong class="' + (p3.t20.pass ? 'ok' : 'fail') + '">' + (p3.t20.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 21（叛變新國 D-028）：新國=' + esc(p3.t21.newCountryName) + '(' + esc(p3.t21.newCountryId) + ')、連通=' + p3.t21.connectedOk + '、無原國都=' + p3.t21.noOrigCapOk + '、不重名=' + p3.t21.uniqueNameOk + '、敵對=' + p3.t21.hostileOk + '、存讀=' + p3.t21.saveLoadOk + ' → <strong class="' + (p3.t21.pass ? 'ok' : 'fail') + '">' + (p3.t21.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 22（繼承與攝政）：幼主攝政=' + p3.t22.minorRegentOk + '、宗室兜底=' + p3.t22.fallbackOk + '、新觸發點=' + p3.t22.trigOk + '、全程無主國=' + p3.t25.rulerlessCount + ' → <strong class="' + (p3.t22.pass ? 'ok' : 'fail') + '">' + (p3.t22.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 23（朝廷真相隔離）：零基礎外洩=' + !p3.t23.leakedBase + '、零朝廷鍵外洩=' + !p3.t23.leakedCourt + '、防污染=' + p3.t23.unpolluted + '、外忠內奸隱匿=' + p3.t23.noTrueArchetypeString + ' → <strong class="' + (p3.t23.pass ? 'ok' : 'fail') + '">' + (p3.t23.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 24（奏報準確度統計）：高組=' + (p3.t24.highAcc * 100).toFixed(1) + '% vs 低組（僅能力誤差=' + (p3.t24.lowAccAbilityOnly * 100).toFixed(1) + '% ≥ 35%／含說謊=' + (p3.t24.lowAccWithLie * 100).toFixed(1) + '%）、扭曲全命中=' + p3.t24.distOk + '、事後驗證=' + p3.t24.verifyOk + ' → <strong class="' + (p3.t24.pass ? 'ok' : 'fail') + '">' + (p3.t24.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 26（7 類命令與副作用）：全命令與副作用符合常數=' + p3.t26.pass + '（逼宮鎖=' + p3.t26.okLock + '、調查=' + p3.t26.okInv + '、原子回滾=' + p3.t26.okAtomic + '） → <strong class="' + (p3.t26.pass ? 'ok' : 'fail') + '">' + (p3.t26.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>測試 27（含朝廷存讀一致）：連續=<code>' + esc(p3.t27.straightHash) + '</code> vs 讀檔續推=<code>' + esc(p3.t27.splitHash) + '</code> → <strong class="' + (p3.t27.pass ? 'ok' : 'fail') + '">' + (p3.t27.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('</ul>');

    var t25 = p3.t25;
    h.push('<h3>測試 25：50 種子 × 120 月第三階段健康度統計表</h3>');
    h.push('<table><tr><th>指標</th><th>實測數值</th><th>門檻（讀取 CONST）</th><th>判定</th></tr>');
    h.push('<tr><td>天下每十年叛變總次數</td><td>' + t25.rebelsPerDecade.toFixed(2) + '（割據 ' + t25.secessionsPerDecade.toFixed(2) + ' ／ 政變 ' + t25.coupsPerDecade.toFixed(2) + '）</td><td>[' + t25.rebelsMin + ', ' + t25.rebelsMax + ']</td><td class="' + (t25.rebelsInRange ? 'ok' : 'fail') + '">' + (t25.rebelsInRange ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>新國平均存活節點數／單國最多叛變次數</td><td>平均 ' + t25.avgNewCountryNodes.toFixed(2) + ' 節點（共 ' + t25.newCountryCount + ' 新國）／單國最多 ' + t25.maxRebelsSingleCountry + ' 次</td><td>單國 ≤ ' + t25.maxRebelsSingleCountryLimit + '</td><td class="' + (t25.singleCountryOk ? 'ok' : 'fail') + '">' + (t25.singleCountryOk ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>玩家不操作十年內本國最大叛變數</td><td>' + t25.playerPassiveMax + ' 次</td><td>≤ ' + t25.playerPassiveLimit + '</td><td class="' + (t25.playerPassiveOk ? 'ok' : 'fail') + '">' + (t25.playerPassiveOk ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>最大國家總數（含動態新國）</td><td>' + t25.maxCountriesObserved + ' 國</td><td>≤ ' + t25.maxCountriesLimit + '</td><td class="' + (t25.countryCapOk ? 'ok' : 'fail') + '">' + (t25.countryCapOk ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>騙子／間諜實際比例</td><td>騙子 ' + (t25.charRatio * 100).toFixed(2) + '% ／ 間諜 ' + (t25.spyRatio * 100).toFixed(2) + '%</td><td>常數 ±8%</td><td class="' + (t25.ratioOk ? 'ok' : 'fail') + '">' + (t25.ratioOk ? '通過' : '失敗') + '</td></tr>');
    h.push('<tr><td>單局最大動態狀態大小</td><td>' + t25.maxSaveBytes + ' 位元組</td><td>≤ ' + t25.maxSaveTarget + '（400KB）</td><td class="' + (t25.saveOk ? 'ok' : 'fail') + '">' + (t25.saveOk ? '通過' : '失敗') + '</td></tr>');
    h.push('</table></section>');
    return h.join('');
  }

  globalScope.GameTestRunnerPhase3 = {
    runPhase3Async: runPhase3Async,
    renderPhase3Html: renderPhase3Html
  };
})(window);
