/**
 * tests/test_phase4ap_memorials.js
 * 4A+ 自動化測試 41 與 44：
 * - 測試 41：奏章預覽與執行帳面 100% 一致、延遲後果準時觸發、逾期預設後果、快轉停下（NEW_MEMORIAL）與 suppressRandomEvents 隔離
 * - 測試 44：1280×800 版面無整頁捲動（瀏覽器環境檢測，支援地圖大／小／收起與 6 分頁切換）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest41MemorialFlowAndExpiry() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;

    var world = Game.WorldGen.generatePlayableWorld('PHASE4AP_MEM_41', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    st.countries[pid].treasury = 500;
    var cc = st.court.countries[pid];
    var pM = cc.ministers[0];
    var oM = cc.ministers[1];

    // 1. 注入 M01 驗證預覽 === 實際數值差值 + 延遲後果 T+3 準時觸發
    st.memorials.active = [{
      id: 'MEM_T41_1', templateId: 'M01', category: 'MIL',
      title: '邊將請增兵備邊', summary: '測試奏章摘要',
      proposerId: pM.id, proposerName: pM.name, proposerTitle: pM.title,
      opponentId: oM.id, opponentName: oM.name, opponentTitle: oM.title,
      targetCountryId: null, createdYear: 1, createdMonth: 3, createdAbsMonth: 3, deadlineAbsMonth: 6,
      status: 'active', isSchemerVariant: false, hiddenMotive: 'public_stance', hiddenBeneficiaryId: 'crown'
    }];

    var beforeTre = st.countries[pid].treasury;
    var beforeTroops = st.countries[pid].troops;
    var pr = Game.Exp4ap._memResolve.previewMemorialOption(world, st, pid, 'MEM_T41_1', 'compromise', B, W);
    var res = Game.Exp4ap._memResolve.resolveMemorial(world, st, pid, 'MEM_T41_1', 'compromise', B, T, W, CT, EC);
    var treCh = pr.changes.filter(function (c) { return c.label === '府庫'; })[0];
    var trpCh = pr.changes.filter(function (c) { return c.label === '常備兵冊'; })[0];
    var previewExactOk = pr.ok && res.ok &&
      treCh && (beforeTre + treCh.delta === st.countries[pid].treasury) &&
      trpCh && (beforeTroops + trpCh.delta === st.countries[pid].troops) &&
      res.receipt.satisfiedNames.length > 0 && res.receipt.dissatisfiedNames.length > 0;

    // 推進 3 月檢查延遲後果於精確 triggerAbsMonth（第 6 月）生效
    var targetAbs = st.memorials.delayedEffects[0].triggerAbsMonth;
    var firedEarly = false;
    var firedOnTime = false;
    var stepM;
    for (stepM = 0; stepM < 4; stepM += 1) {
      var curAbs = st.absMonth;
      var sRes = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true });
      st = sRes.nextState;
      var remaining = st.memorials.delayedEffects.length;
      if (curAbs < targetAbs && remaining === 0) { firedEarly = true; }
      if (curAbs === targetAbs && remaining === 0) { firedOnTime = true; }
    }
    var delayedOk = !firedEarly && firedOnTime;

    // 2. 逾期預設後果驗證
    var stExp = Game.Turn.initDynamicState(world, pid, B, T);
    var pM2 = stExp.court.countries[pid].ministers[0];
    var oM2 = stExp.court.countries[pid].ministers[1];
    var initGriev = pM2.grievance;
    stExp.memorials.active = [{
      id: 'MEM_T41_EXP', templateId: 'M01', category: 'MIL',
      title: '邊將請增兵備邊', summary: '逾期測試',
      proposerId: pM2.id, proposerName: pM2.name, proposerTitle: pM2.title,
      opponentId: oM2.id, opponentName: oM2.name, opponentTitle: oM2.title,
      targetCountryId: null, createdYear: 1, createdMonth: 3, createdAbsMonth: 3, deadlineAbsMonth: 5,
      status: 'active', isSchemerVariant: false, hiddenMotive: 'public_stance', hiddenBeneficiaryId: 'crown'
    }];
    var k;
    for (k = 0; k < 3; k += 1) {
      stExp = Game.Turn.stepOneMonth(world, stExp, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true }).nextState;
    }
    var expiryOk = stExp.memorials.active.length === 0 && stExp.memorials.stats.expired === 1 &&
      stExp.court.countries[pid].ministers[0].grievance >= initGriev + EC.EXPIRE_PROPOSER_GRIEVANCE;

    // 3. 新奏章到達時快轉必停下（NEW_MEMORIAL）且 suppressRandomEvents 時不生奏章
    var stStop = Game.Turn.initDynamicState(world, pid, B, T);
    var sawNewStop = false;
    for (k = 0; k < 24 && !sawNewStop; k += 1) {
      var sr = Game.Turn.stepOneMonth(world, stStop, pid, B, T, { travelCache: cache, isFastForward: true, consecutiveMonths: 1 });
      stStop = sr.nextState;
      if (sr.stopReasons.some(function (r) { return r.code === T.STOP_REASON_CODES.NEW_MEMORIAL; })) {
        sawNewStop = true;
      }
      if (stStop.memorials.active.length >= EC.MAX_ACTIVE_MEMORIALS) {
        stStop.memorials.active = [];
      }
    }
    var stSup = Game.Turn.initDynamicState(world, pid, B, T);
    var supRes = Game.Turn.stepOneMonth(world, stSup, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true });
    var suppressCleanOk = supRes.nextState.memorials.active.length === 0;

    return {
      pass: previewExactOk && delayedOk && expiryOk && sawNewStop && suppressCleanOk,
      previewExactOk: previewExactOk,
      delayedOk: delayedOk,
      expiryOk: expiryOk,
      sawNewStop: sawNewStop,
      suppressCleanOk: suppressCleanOk
    };
  }

  /**
   * 測試 44：1280×800 版面無整頁捲動（於瀏覽器環境檢驗；無 DOM 時標 skipped）
   */
  function runTest44Layout1280x800() {
    if (typeof document === 'undefined' || !Game.UI || typeof Game.UI.renderGameScreen !== 'function') {
      return { pass: true, skippedHeadless: true, note: '無頭環境略過 DOM 版面量測，須以瀏覽器執行 tests.html 驗證。' };
    }
    var prev = Game.Storage.getDriver();
    var store = {};
    Game.Storage.setDriver({
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    });

    var host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-9999px';
    host.style.top = '0';
    host.style.width = '1280px';
    host.style.height = '764px'; // 800px 視窗扣 36px 頂部導覽列
    host.style.overflow = 'hidden';
    document.body.appendChild(host);

    var okAll = true;
    var details = [];
    try {
      Game.Session.generateWorld('PHASE4AP_LAYOUT_44');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      var modes = ['small', 'large', 'collapsed'];
      var tabs = ['court', 'domestic', 'military', 'diplomacy', 'city', 'relations'];
      modes.forEach(function (m) {
        Game.UI.setGameViewOptions({ mapSize: m, rightTab: 'court' });
        Game.UI.renderGameScreen(host, function () {});
        var sh = host.scrollHeight;
        var sw = host.scrollWidth;
        if (sh > 764 || sw > 1280) { okAll = false; }
        details.push('map=' + m + ':' + sw + 'x' + sh);
      });
      tabs.forEach(function (tb) {
        Game.UI.setGameViewOptions({ mapSize: 'small', rightTab: tb });
        Game.UI.renderGameScreen(host, function () {});
        var sh = host.scrollHeight;
        var sw = host.scrollWidth;
        if (sh > 764 || sw > 1280) { okAll = false; }
        details.push('tab=' + tb + ':' + sw + 'x' + sh);
      });
      var hasSvg = host.querySelectorAll('svg').length >= 1;
      if (!hasSvg) { okAll = false; }
    } finally {
      document.body.removeChild(host);
      Game.Storage.setDriver(prev);
    }
    return { pass: okAll, skippedHeadless: false, details: details.join(' | ') };
  }

  globalScope.GameTestPhase4apMemorials = {
    runTest41MemorialFlowAndExpiry: runTest41MemorialFlowAndExpiry,
    runTest44Layout1280x800: runTest44Layout1280x800
  };
})(window);
