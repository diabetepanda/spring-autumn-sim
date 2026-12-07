/**
 * tests/test_court_reports_cmd.js
 * 第三階段自動化測試 24、26：
 * - 測試 24：奏報準確度統計（高才幹高操守顯著優於低者，門檻讀 CONST；4 種扭曲與事後驗證）
 * - 測試 26：7 類玩家朝廷命令效果、副作用、逼宮鎖定、調查結案與原子回滾
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest24ReportAccuracy() {
    var CT = Game.Court.DEFAULT_CONST;
    var Rep = Game.Court._reports;
    var rng = Game.RNG.createRng('PHASE3_REPORT_ACC_SEED');
    var highMin = { id: 'M_H', trueArchetype: 'DEEP_STRATEGIST', ability: 90, integrity: 88, foreignTie: null };
    var lowPureMin = { id: 'M_LP', trueArchetype: 'GREEDY_VILLAIN', ability: 20, integrity: 90, foreignTie: null };
    var lowLieMin = { id: 'M_LL', trueArchetype: 'GREEDY_VILLAIN', ability: 20, integrity: 15, foreignTie: { countryId: 'C02', kind: 'bribed' } };
    var sampleEv = { countryId: 'C02', secondaryCountryId: null };

    var trials = 300;
    var highCorrect = 0;
    var lowAbilityOnlyCorrect = 0;
    var lowWithLieCorrect = 0;
    var seenDist = { exaggerate: 0, downplay: 0, conceal: 0 };
    var i;
    for (i = 0; i < trials; i += 1) {
      var dH = Rep.decideReportDistortion(highMin, sampleEv, rng, CT);
      if (dH.distortionType === 'none') { highCorrect += 1; }
      var dLP = Rep.decideReportDistortion(lowPureMin, sampleEv, rng, CT);
      if (dLP.distortionType === 'none') { lowAbilityOnlyCorrect += 1; }
      var dLL = Rep.decideReportDistortion(lowLieMin, sampleEv, rng, CT);
      if (dLL.distortionType === 'none') { lowWithLieCorrect += 1; }
      if (seenDist[dLL.distortionType] !== undefined) { seenDist[dLL.distortionType] += 1; }
    }

    var highAcc = highCorrect / trials;
    var lowAccAbilityOnly = lowAbilityOnlyCorrect / trials;
    var lowAccWithLie = lowWithLieCorrect / trials;
    var gapAbilityOnly = highAcc - lowAccAbilityOnly;
    var gapWithLie = highAcc - lowAccWithLie;
    var abilityFloorOk = lowAccAbilityOnly >= CT.REPORT_BASE_ACC_MIN;
    var gapOk = gapAbilityOnly >= CT.REPORT_ACC_GAP_MIN && gapWithLie >= CT.REPORT_ACC_GAP_MIN;
    var distOk = seenDist.exaggerate > 0 && seenDist.downplay > 0 && seenDist.conceal > 0;

    // 驗證事後傳報核實與捏造逾期判錯
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld('PHASE3_VERIFY_SEED', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    var m0 = st.court.countries[pid].ministers[0];
    st.court.reports.push({
      reportId: 'MR_T1', countryId: pid, ministerId: m0.id, ministerName: m0.name,
      linkedEventId: 'E_MOCK_1', asOf: { year: 1, month: 3 }, reportedAt: { year: 1, month: 3 },
      reportedAbsMonth: 3, eventType: 'FLOOD', targetCountryId: 'C02', targetCountryName: 'X',
      claimedLevelLabel: '輕微', summary: 'test', shownToPlayer: true,
      verifyStatus: 'unverified', verifiedAtAbsMonth: null, verifyNote: null,
      isLie: false, distortionType: 'none', trueLevelLabel: '輕微', beneficiaryId: null
    });
    st.court.reports.push({
      reportId: 'MR_T2', countryId: pid, ministerId: m0.id, ministerName: m0.name,
      linkedEventId: null, asOf: { year: 1, month: 3 }, reportedAt: { year: 1, month: 3 },
      reportedAbsMonth: 3, eventType: 'DROUGHT', targetCountryId: 'C02', targetCountryName: 'X',
      claimedLevelLabel: '重大', summary: 'fab', shownToPlayer: true,
      verifyStatus: 'unverified', verifiedAtAbsMonth: null, verifyNote: null,
      isLie: true, distortionType: 'fabricate', trueLevelLabel: null, beneficiaryId: m0.id
    });
    m0.reportStats.unverified = 2;
    Rep.verifyReportsOnDispatch(st, pid, [{ id: 'E_MOCK_1', publicSummaryData: { levelLabel: '輕微' } }], 3 + CT.FABRICATE_VERIFY_DELAY_MONTHS, CT);
    var verifyOk = m0.reportStats.correct === 1 && m0.reportStats.wrong === 1 && m0.reportStats.unverified === 0;

    return {
      pass: abilityFloorOk && gapOk && distOk && verifyOk,
      highAcc: highAcc,
      lowAccAbilityOnly: lowAccAbilityOnly,
      lowAccWithLie: lowAccWithLie,
      lowAcc: lowAccWithLie,
      gapAbilityOnly: gapAbilityOnly,
      gap: gapWithLie,
      gapMin: CT.REPORT_ACC_GAP_MIN,
      abilityFloorOk: abilityFloorOk,
      distOk: distOk,
      verifyOk: verifyOk
    };
  }

  function runTest26CommandsAndSideEffects() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var Cmd = Game.Court._commands;
    var world = Game.WorldGen.generatePlayableWorld('PHASE3_CMD_SEED', B).world;
    var pid = Object.keys(world.truth.countries).sort().filter(function (id) {
      return world.truth.countries[id].tier === 1;
    })[0];
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    var cc = st.court.countries[pid];
    var m0 = cc.ministers[0];
    var m1 = cc.ministers[1];

    // 1. SET_TROOPS (+10)：先保留足夠兵權餘額避免觸及全國 100% 上限
    cc.ministers.forEach(function (x) { x.troopShare = 5; });
    m0.loyalty = 50; m0.ambition = 40; m0.troopShare = 10;
    var c1 = Cmd.executePlayerCommand(st, world, pid, { type: 'SET_TROOPS', ministerId: m0.id, deltaShare: 10 }, CT);
    var okTroops = c1.ok && m0.troopShare === 20 &&
      m0.loyalty === 50 + CT.CMD_TROOPS_INCREASE_LOYALTY &&
      m0.ambition === 40 + CT.CMD_TROOPS_INCREASE_AMBITION;

    // 2. REWARD (gift)
    var bLoy = m0.loyalty; var bGrv = m0.grievance = 30; var bAmb = m0.ambition;
    var c2 = Cmd.executePlayerCommand(st, world, pid, { type: 'REWARD', ministerId: m0.id, mode: 'gift' }, CT);
    var okGift = c2.ok && m0.loyalty === bLoy + CT.CMD_REWARD_GIFT_LOYALTY &&
      m0.grievance === bGrv + CT.CMD_REWARD_GIFT_GRIEVANCE &&
      m0.ambition === bAmb + CT.CMD_REWARD_GIFT_AMBITION;

    // 3. STRIP_POWER
    m1.troopShare = 25; m1.grievance = 20; m1.loyalty = 50;
    var c3 = Cmd.executePlayerCommand(st, world, pid, { type: 'STRIP_POWER', ministerId: m1.id }, CT);
    var okStrip = c3.ok && m1.troopShare === 25 + CT.CMD_STRIP_TROOPS_DELTA &&
      m1.grievance === 20 + CT.CMD_STRIP_GRIEVANCE &&
      m1.loyalty === 50 + CT.CMD_STRIP_LOYALTY;

    // 4. PUNISH (includeClan = true)
    m1.clanId = m0.clanId;
    var m0GrvBefore = m0.grievance = 20;
    var m1GrvBefore = m1.grievance = 20;
    var c4 = Cmd.executePlayerCommand(st, world, pid, { type: 'PUNISH', ministerId: m1.id, includeClan: true }, CT);
    var okPunish = c4.ok && m1.grievance === m1GrvBefore + CT.CMD_PUNISH_GRIEVANCE &&
      m0.grievance === m0GrvBefore + CT.CMD_PUNISH_CLAN_GRIEVANCE;

    // 5. COUP LOCK check
    m1.coupLockUntilAbsMonth = st.absMonth + CT.COUP_LOCK_MONTHS;
    var cLock = Cmd.executePlayerCommand(st, world, pid, { type: 'DISMISS', ministerId: m1.id }, CT);
    var okLock = !cLock.ok && cLock.code === 'COUP_LOCKED';
    m1.coupLockUntilAbsMonth = null;

    // 6. DISMISS
    var c5 = Cmd.executePlayerCommand(st, world, pid, { type: 'DISMISS', ministerId: m1.id }, CT);
    var okDismiss = c5.ok && m1.status === 'dismissed' && m1.troopShare === 0 && m1.fiefNodeIds.length === 0;

    // 7. DECIDE_CANDIDATE (accept spy -> foreignTie.kind === 'spy')
    st.court.candidates.push({
      candidateId: 'CD_SPY_TEST', countryId: pid, sourceKind: 'self_recommended',
      name: '西門客', clanName: '西門氏', age: 30, publicResume: '曾遊列國。',
      createdAbsMonth: st.absMonth, expireAbsMonth: st.absMonth + 6, status: 'pending',
      trueIdentity: 'spy', trueArchetype: 'TWO_FACED', spyMasterCountryId: 'C02'
    });
    var c6 = Cmd.executePlayerCommand(st, world, pid, { type: 'DECIDE_CANDIDATE', candidateId: 'CD_SPY_TEST', accept: true }, CT);
    var hiredSpy = cc.ministers.filter(function (x) { return x.name === '西門客'; })[0];
    var okHire = c6.ok && Boolean(hiredSpy && hiredSpy.foreignTie && hiredSpy.foreignTie.kind === 'spy');

    // 8. INVESTIGATE + 結算
    var m2 = cc.ministers.filter(function (x) { return x.status === 'active' && x.id !== m0.id; })[0];
    var c7 = Cmd.executePlayerCommand(st, world, pid, { type: 'INVESTIGATE', targetMinisterId: m2.id, investigatorMinisterId: m0.id }, CT);
    var invDone = Cmd.stepInvestigationsMonth(st, world, 1, 6, st.absMonth + CT.INVESTIGATE_MONTHS, Game.RNG.createRng('INV'), CT);
    var okInv = c7.ok && invDone.length === 1 && typeof invDone[0].conclusion === 'string' && invDone[0].conclusion.length > 0;

    // 9. 原子回滾測試（寫檔失敗時狀態不變）
    var okAtomic = globalScope.GameTestTurnPhase2.withMemDriver(function (store, driver) {
      Game.Session.generateWorld('PHASE3_CMD_ATOMIC');
      var scid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(scid);
      var beforeRaw = store[Game.Storage.DEFAULT_SAVE_KEY];
      var origSave = driver.save;
      driver.save = function () { throw new Error('模擬失敗'); };
      var targetId = Game.Session.getCourtView().ministers[0].id;
      var failRes = Game.Session.executeCourtCommand({ type: 'REWARD', ministerId: targetId, mode: 'gift' });
      driver.save = origSave;
      return !failRes.ok && store[Game.Storage.DEFAULT_SAVE_KEY] === beforeRaw;
    });

    return {
      pass: okTroops && okGift && okStrip && okPunish && okLock && okDismiss && okHire && okInv && okAtomic,
      okTroops: okTroops, okGift: okGift, okStrip: okStrip, okPunish: okPunish,
      okLock: okLock, okDismiss: okDismiss, okHire: okHire, okInv: okInv, okAtomic: okAtomic
    };
  }

  globalScope.GameTestCourtReportsCmd = {
    runTest24ReportAccuracy: runTest24ReportAccuracy,
    runTest26CommandsAndSideEffects: runTest26CommandsAndSideEffects
  };
})(window);
