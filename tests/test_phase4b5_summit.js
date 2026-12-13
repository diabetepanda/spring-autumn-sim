/**
 * tests/test_phase4b5_summit.js
 * 4B-5 會盟自動化測試 87～90：
 * - 測試 87（A1/A6）：會盟觸發頻率在合理範圍、同時最多一場、AI-AI 會盟背景結算並寫入情報紀錄
 * - 測試 88（A2）：盤算推測準確度隨情報提升；真實值與感知值嚴格分離
 * - 測試 89（A3）：暗盤四行動（串聯／收買／挑撥／打探）成功與失敗分支、AP 上限與收買被揭發扣信譽
 * - 測試 90（A4/A5）：盟主加權表決一致、三條款生效、停下原因、盟主號召出兵、背盟扣信譽並提高覬覦分數
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;
  var H = globalScope.GameTestPhase4b4Pressure._helpers;

  function hasSummitTruthLeak(obj) {
    var SC = Game.Summit.DEFAULT_CONST;
    return H.hasAnyTruthLeak(obj) || Boolean(Game.Turn._validate.scanCourtKeys(obj, SC.SUMMIT_TRUTH_ONLY_KEYS));
  }

  function runTest87SummitFrequencyAndBg() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var totalSummits = 0;
    var bgIntelCount = 0;
    var multiActive = false;
    var seedCount = 4;
    var s;

    for (s = 0; s < seedCount; s += 1) {
      var world = Game.WorldGen.generatePlayableWorld('SUMMIT_87_' + (s + 1), B).world;
      var pid = Object.keys(world.truth.countries).sort()[0];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
      var st = Game.Turn.initDynamicState(world, pid, B, T, { difficulty: 'standard' });
      var m;
      for (m = 0; m < 120; m += 1) {
        var r = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache, isFastForward: true, consecutiveMonths: (m % 12) + 1 });
        if (!r.ok) { break; }
        st = r.nextState;
        if (st.war.summit && st.war.summit.active && Array.isArray(st.war.summit.active)) { multiActive = true; }
      }
      totalSummits += st.war.summit ? st.war.summit.stats.totalSummits : 0;
      bgIntelCount += (st.perception.intel || []).filter(function (it) { return it.eventType === 'SUMMIT_CONCLUDED'; }).length;
    }

    // 同時最多一場與 AI-AI 背景結算測試
    var ctx = H.boot('SUMMIT_BG_87', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var ai1 = ids[1];
    var ai2 = ids[2];
    var ai3 = ids[3];
    var dCtx = H.makeDipCtx(ctx.world, ctx.state, ctx.pid, ctx.B, ctx.T);
    var bgSummit = {
      id: 'SUM_BG_1', place: '葵丘', convenerId: ai1, convenerName: Game.War._util.nameOf(ctx.world, ctx.state, ai1),
      inviteeIds: [ai1, ai2, ai3], playerAttending: false,
      trueAgendas: {}, trueAgendaTargets: {}, voteMods: {}
    };
    bgSummit.trueAgendas[ai1] = ['SEEK_HEGEMONY'];
    var prevIntel = ctx.state.perception.intel.length;
    Game.Summit._engine.resolveBackgroundSummit(dCtx, bgSummit, W);
    var bgIntelAdded = ctx.state.perception.intel.length === prevIntel + 1 &&
      ctx.state.war.summit.history.length === 1;

    var avgPerDecade = totalSummits / seedCount;
    var freqOk = avgPerDecade >= 0.5 && avgPerDecade <= 4.0;
    return {
      pass: Boolean(!multiActive && freqOk && bgIntelAdded && bgIntelCount > 0),
      detail: 'avgDec=' + avgPerDecade.toFixed(2) + ' bgIntel=' + bgIntelCount + ' bgAdd=' + bgIntelAdded + ' multi=' + multiActive
    };
  }

  function runTest88AgendaGuessAndIsolation() {
    var ctx = H.boot('SUMMIT_88_ISO', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var ai1 = ids[1];
    var ai2 = ids[2];
    var ai3 = ids[3];
    var trials = 40;
    var lowHits = 0;
    var highHits = 0;
    var anyLeak = false;
    var k;

    for (k = 0; k < trials; k += 1) {
      var stLow = Game.Serialize.deepClone(ctx.state);
      stLow.perception.intel = [];
      stLow.perception.nodeIntel = {};
      stLow.perception.enemyScoutReports = [];
      stLow.court.countries[ctx.pid].ministers = [];

      var stHigh = Game.Serialize.deepClone(ctx.state);
      var capAi1 = Game.War._util.capitalOf(stHigh, ai1);
      stHigh.perception.nodeIntel[capAi1] = { absMonth: stHigh.absMonth, gEst: 2000 };
      stHigh.perception.enemyScoutReports.push({ enemyCountryId: ai1, reportId: 'SR_1' });
      var i;
      for (i = 0; i < 6; i += 1) {
        stHigh.perception.intel.push({ countryId: ai1, eventId: 'E_' + i, arrivedAt: { year: 1, month: 1 }, asOf: { year: 1, month: 1 }, source: '傳報', summary: 'x' });
      }

      var sumObj = {
        id: 'SUM_ISO_' + k, place: '踐土', reason: '測試', convenerId: ai1, convenerName: '齊',
        inviteeIds: [ai1, ai2, ai3, ctx.pid], phase: 'PREP', playerAttending: true,
        apLeft: 3, stage: 0, darkDeals: [], voteMods: {}, probedTargets: {},
        trueAgendas: {}, trueAgendaTargets: {}
      };
      sumObj.trueAgendas[ai1] = ['SEEK_HEGEMONY'];
      sumObj.trueAgendas[ai2] = ['AVENGE_FOE'];
      sumObj.trueAgendas[ai3] = ['COVE_CITY'];

      stLow.war.summit.active = Game.Serialize.deepClone(sumObj);
      stHigh.war.summit.active = Game.Serialize.deepClone(sumObj);
      var vLow = Game.Summit._view.buildSummitView(ctx.world, stLow, ctx.pid);
      var vHigh = Game.Summit._view.buildSummitView(ctx.world, stHigh, ctx.pid);
      if (hasSummitTruthLeak(vLow) || hasSummitTruthLeak(vHigh)) { anyLeak = true; }

      var gLow = vLow.active.attendees.filter(function (a) { return a.countryId === ai1; })[0];
      var gHigh = vHigh.active.attendees.filter(function (a) { return a.countryId === ai1; })[0];
      if (gLow && gLow.guessedLabel.indexOf('盟主') !== -1) { lowHits += 1; }
      if (gHigh && gHigh.guessedLabel.indexOf('盟主') !== -1) { highHits += 1; }
    }

    return {
      pass: Boolean(!anyLeak && highHits > lowHits && highHits >= trials * 0.75),
      detail: 'leak=' + anyLeak + ' lowHits=' + lowHits + '/' + trials + ' highHits=' + highHits + '/' + trials
    };
  }

  function runTest89DarkDealsAndBribeExpose() {
    var ctx = H.boot('SUMMIT_89_DARK', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var ai1 = ids[1];
    var ai2 = ids[2];
    var ai3 = ids[3];

    var flags = {
      lobbyOk: false, lobbyFail: false,
      bribeOk: false, bribeExp: false,
      discordOk: false, discordFail: false,
      probeOk: false, probeFail: false,
      apBlocked: false
    };

    var k;
    for (k = 1; k <= 40; k += 1) {
      var st = Game.Serialize.deepClone(ctx.state);
      st.countries[ctx.pid].treasury = 400;
      st.countries[ctx.pid].foodStock = 10000;
      st.countries[ctx.pid].credit = 80;
      st.war.summit.active = {
        id: 'SUM_DD_' + k, place: '召陵', reason: '測試', convenerId: ai1, convenerName: '齊',
        inviteeIds: [ai1, ai2, ai3, ctx.pid], phase: 'PREP', playerAttending: true,
        apLeft: 3, stage: 0, darkDeals: [], voteMods: {}, probedTargets: {},
        trueAgendas: {}, trueAgendaTargets: {}
      };
      st.war.summit.active.trueAgendas[ai1] = ['SEEK_HEGEMONY'];
      st.war.summit.active.trueAgendas[ai2] = ['AVENGE_FOE'];
      st.war.summit.active.trueAgendas[ai3] = ['COVE_CITY'];
      var dCtx = H.makeDipCtx(ctx.world, st, ctx.pid, ctx.B, ctx.T);
      var envId = st.court.countries[ctx.pid].ministers[0].id;
      st.court.countries[ctx.pid].ministers[0].ability = (k % 2 === 0) ? 95 : 15;

      var actList = ['LOBBY', 'BRIBE', 'SOW_DISCORD', 'PROBE'];
      var target = [ai1, ai2, ai3][k % 3];
      var act = actList[k % 4];
      var ev = Game.Summit._resolve.evalSummitCommand(ctx.world, st, ctx.pid, {
        type: 'SUMMIT_DARK_DEAL', action: act, targetCountryId: target, envoyId: envId
      }, ctx.B, ctx.T, ctx.W);
      if (ev.ok) { ev.apply(dCtx); }
      var rec = st.war.summit.active.darkDeals[0];
      if (rec) {
        if (act === 'LOBBY') { if (rec.ok) { flags.lobbyOk = true; } else { flags.lobbyFail = true; } }
        if (act === 'BRIBE') {
          if (rec.ok) { flags.bribeOk = true; }
          if (rec.exposed && st.countries[ctx.pid].credit < 80) { flags.bribeExp = true; }
        }
        if (act === 'SOW_DISCORD') {
          if (rec.ok && st.war.summit.active.voteMods[target] < 0) {
            var hasFriction = Boolean((st.dynamicRelations && st.dynamicRelations[target] && Object.keys(st.dynamicRelations[target]).length > 0) &&
              st.war.pressure && st.war.pressure.grudges && st.war.pressure.grudges[target]);
            if (hasFriction) { flags.discordOk = true; }
          } else if (!rec.ok) { flags.discordFail = true; }
        }
        if (act === 'PROBE') {
          if (rec.ok && st.war.summit.active.probedTargets[target]) { flags.probeOk = true; }
          if (!rec.ok) { flags.probeFail = true; }
        }
      }
      if (k === 1) {
        st.war.summit.active.apLeft = 0;
        var blocked = false;
        try {
          var ev0 = Game.Summit._resolve.evalSummitCommand(ctx.world, st, ctx.pid, {
            type: 'SUMMIT_DARK_DEAL', action: 'LOBBY', targetCountryId: ai1
          }, ctx.B, ctx.T, ctx.W);
          if (ev0.ok) { ev0.apply(dCtx); }
        } catch (e) { blocked = true; }
        if (blocked) { flags.apBlocked = true; }
      }
    }

    var allOk = flags.lobbyOk && flags.lobbyFail && flags.bribeOk && flags.bribeExp &&
      flags.discordOk && flags.discordFail && flags.probeOk && flags.probeFail && flags.apBlocked;
    return {
      pass: allOk,
      detail: Object.keys(flags).map(function (fk) { return fk + '=' + flags[fk]; }).join(' ')
    };
  }

  function runTest90VotesPactsCallArmsAndBetrayal() {
    var ctx = H.boot('SUMMIT_90_PACT', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var pid = ctx.pid;
    var PC = Game.Pressure.DEFAULT_CONST;
    var ai1 = ids.filter(function (x) {
      if (x === pid) { return false; }
      var bp = Game.Pressure._covet.findBorderPair(ctx.world, ctx.state, x, pid, ctx.B);
      return bp && bp.targetBorderNodeId && bp.distMonths <= PC.COVET_REACH_MAX_MONTHS;
    })[0] || ids[1];
    var restIds = ids.filter(function (x) { return x !== pid && x !== ai1; });
    var ai2 = restIds[0];
    var ai3 = restIds[1];

    // 1. SUMMIT_INVITE 與 SUMMIT_SESSION 停下 + 赴會三議程 + 盟主加權投票
    var st = Game.Serialize.deepClone(ctx.state);
    st.countries[pid].troops = 9000;
    st.countries[pid].credit = 95;
    st.war.summit.active = {
      id: 'SUM_90_1', place: '首止', reason: '測試', convenerId: ai1, convenerName: '齊',
      inviteeIds: [ai1, ai2, ai3, pid], inviteQuote: '邀赴首止之盟',
      phase: 'INVITE', playerAttending: false,
      createdAbsMonth: st.absMonth, inviteExpireAbsMonth: st.absMonth + 2,
      sessionAbsMonth: st.absMonth + 1, sessionExpireAbsMonth: st.absMonth + 4,
      apLeft: 3, stage: 0, darkDeals: [], voteMods: {}, probedTargets: {},
      trueAgendas: {}, trueAgendaTargets: {}, speeches: []
    };
    st.war.summit.active.trueAgendas[pid] = ['SEEK_HEGEMONY'];

    var dCtx = H.makeDipCtx(ctx.world, st, pid, ctx.B, ctx.T);
    var rInv = Game.Summit._resolve.evalSummitCommand(ctx.world, st, pid, { type: 'RESPOND_SUMMIT_INVITE', accept: true }, ctx.B, ctx.T, ctx.W);
    if (rInv.ok) { rInv.apply(dCtx); }
    var stepSes = Game.Turn.stepOneMonth(ctx.world, st, pid, ctx.B, ctx.T, { isFastForward: true, suppressRandomEvents: true });
    // Note: stepSummitMonth runs only when !suppressRandomEvents; test with direct stepSummitMonth + evaluateStopConditions
    st.war.summit.active.phase = 'PREP';
    st.war.summit.active.sessionAbsMonth = st.absMonth;
    var sumStep = Game.Summit._engine.stepSummitMonth(dCtx, ctx.W);
    var stopSes = Game.Turn._stops.evaluateStopConditions({
      playerCountryId: pid, warStep: { summitStep: sumStep }
    }, ctx.T).some(function (r) { return r.code === ctx.T.STOP_REASON_CODES.SUMMIT_SESSION; });

    // 2. 加權推舉盟主 -> 玩家當選，立歲貢盟約並號召出兵
    var votes = Game.Summit._resolve.computeHegemonVotes(ctx.world, st, st.war.summit.active, pid);
    var voteOrderOk = votes[0] && votes[0].countryId === pid;
    Game.Summit._resolve.evalSummitCommand(ctx.world, st, pid, { type: 'SUMMIT_ADVANCE_SESSION', stance: 'SUPPORT', candidateId: pid }, ctx.B, ctx.T, ctx.W).apply(dCtx);
    Game.Summit._resolve.evalSummitCommand(ctx.world, st, pid, { type: 'SUMMIT_ADVANCE_SESSION', stance: 'SUPPORT', clause: 'TRIBUTE_TO_HEGEMON' }, ctx.B, ctx.T, ctx.W).apply(dCtx);
    Game.Summit._resolve.evalSummitCommand(ctx.world, st, pid, { type: 'SUMMIT_ADVANCE_SESSION', stance: 'SUPPORT' }, ctx.B, ctx.T, ctx.W).apply(dCtx);
    var pactOk = st.war.summit.pacts.length === 1 && st.war.summit.pacts[0].hegemonId === pid;

    var enemyTgt = restIds[2] || ai3;
    var hegCall = Game.Summit._resolve.evalSummitCommand(ctx.world, st, pid, { type: 'HEGEMON_CALL_ARMS', targetCountryId: enemyTgt }, ctx.B, ctx.T, ctx.W);
    var callMsg = hegCall.ok ? hegCall.apply(dCtx) : '';
    var warStarted = Boolean(Game.War._util.activeWar(st, pid, enemyTgt));

    // 3. 背盟扣信譽並提高 4B-4 覬覦分數
    var covetBefore = Game.Pressure._covet.computeCovetScore(ctx.world, st, ai1, pid, ctx.B, ctx.W).score;
    var creditBefore = st.countries[pid].credit;
    var brk = Game.Summit._resolve.evalSummitCommand(ctx.world, st, pid, { type: 'BREAK_SUMMIT_PACT', pactId: st.war.summit.pacts[0].id }, ctx.B, ctx.T, ctx.W);
    if (brk.ok) { brk.apply(dCtx); }
    var creditDropped = st.countries[pid].credit < creditBefore;
    var covetAfter = Game.Pressure._covet.computeCovetScore(ctx.world, st, ai1, pid, ctx.B, ctx.W).score;
    var covetIncreased = covetBefore > 0 && covetAfter > covetBefore;

    return {
      pass: Boolean(stopSes && voteOrderOk && pactOk && warStarted && creditDropped && covetIncreased),
      detail: 'stopSes=' + stopSes + ' vote=' + voteOrderOk + ' pact=' + pactOk + ' war=' + warStarted +
        ' cred=' + creditDropped + ' covet=' + covetBefore + '->' + covetAfter + ' msg=' + callMsg
    };
  }

  globalScope.GameTestPhase4b5Summit = {
    runTest87SummitFrequencyAndBg: runTest87SummitFrequencyAndBg,
    runTest88AgendaGuessAndIsolation: runTest88AgendaGuessAndIsolation,
    runTest89DarkDealsAndBribeExpose: runTest89DarkDealsAndBribeExpose,
    runTest90VotesPactsCallArmsAndBetrayal: runTest90VotesPactsCallArmsAndBetrayal
  };
})(window);
