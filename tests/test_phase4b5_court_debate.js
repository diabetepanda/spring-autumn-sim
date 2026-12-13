/**
 * tests/test_phase4b5_court_debate.js
 * 4B-5 廷議自動化測試 91～94：
 * - 測試 91（B1/B2/B3）：五類觸發、年上限、COURT_DEBATE 合併停下、派系立場／互駁、能力沿用 court_rebel_est 且零真相鍵
 * - 測試 92（B2/B3）：多種子統計檢定——能臣正確率顯著高於庸臣、佞臣迎合玩家傾向、忠臣直言不避逆意
 * - 測試 93（B4/B5/B6）：採納／駁回忠誠與影響力變化、派系連駁推升 court_rebel_est、採納直接執行操作、事後回饋與 B6 對話格式
 * - 測試 94：存讀檔往返一致、最大存檔 ≤ 600,000 B、同種子可重現與三亂世 10 年統計
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;
  var H = globalScope.GameTestPhase4b4Pressure._helpers;

  function hasDebateLeak(obj) {
    var CD = Game.CourtDebate.DEFAULT_CONST;
    return H.hasAnyTruthLeak(obj) || Boolean(Game.Turn._validate.scanCourtKeys(obj, CD.DEBATE_TRUTH_ONLY_KEYS));
  }

  function runTest91TriggersCapStanceAndIsolation() {
    var ctx = H.boot('DEBATE_91_CAP', 'standard');
    var st = Game.Serialize.deepClone(ctx.state);
    var dCtx = H.makeDipCtx(ctx.world, st, ctx.pid, ctx.B, ctx.T);
    var ai1 = Object.keys(ctx.world.truth.countries).sort()[1];
    var CD = Game.CourtDebate.DEFAULT_CONST;

    // 1. 連召至年上限應擋下
    var opened = 0;
    var capped = false;
    var i;
    for (i = 0; i < CD.DEBATE_MAX_PER_YEAR + 2; i += 1) {
      st.court.debate.active = null;
      var r = Game.CourtDebate._engine.conveneCourtDebate(ctx.world, st, ctx.pid, {
        topic: CD.TOPICS[i % CD.TOPICS.length],
        context: { targetCountryId: ai1 }
      }, dCtx.rootRng.fork('cap_' + i));
      if (r.ok) { opened += 1; } else if (r.code === 'CAP_REACHED') { capped = true; }
    }

    // 2. 合併停下（ULTIMATUM + COURT_DEBATE 同月）
    st.court.debate.active = null;
    st.court.debate.yearCount.count = 0;
    var debStep = Game.CourtDebate._engine.stepCourtDebateMonth(dCtx, {
      pressureStep: { newUltimatums: [{ id: 'UL_91', fromCountryId: ai1, fromName: '齊', termSummary: '納貢' }] }
    }, null, [], []);
    var stopMerged = Game.Turn._stops.evaluateStopConditions({
      playerCountryId: ctx.pid,
      warStep: { pressureStep: { newUltimatums: [{ id: 'UL_91', fromName: '齊', termSummary: '納貢' }], newMassingWarnings: [] }, debateStep: debStep }
    }, ctx.T);
    var hasUltAndDeb = stopMerged.some(function (x) { return x.code === ctx.T.STOP_REASON_CODES.ULTIMATUM_RECEIVED; }) &&
      stopMerged.some(function (x) { return x.code === ctx.T.STOP_REASON_CODES.COURT_DEBATE; });

    // 3. 視圖無真相鍵、有發言與互駁、能力為感知評等文字
    var dView = Game.CourtDebate._resolve.buildCourtDebateView(ctx.world, st, ctx.pid);
    var leak = hasDebateLeak(dView);
    var hasSpeakers = dView && dView.active && dView.active.speakers.length >= 3 && dView.active.speakers.length <= 5;
    var hasRebuttal = dView && dView.active && dView.active.rebuttals.length >= 1;
    var ratingOk = hasSpeakers && dView.active.speakers.every(function (sp) {
      return typeof sp.abilityRating === 'string' && sp.abilityRating.length >= 1;
    });

    return {
      pass: Boolean(opened === CD.DEBATE_MAX_PER_YEAR && capped && hasUltAndDeb && !leak && hasSpeakers && hasRebuttal && ratingOk),
      detail: 'opened=' + opened + ' capped=' + capped + ' merged=' + hasUltAndDeb + ' leak=' + leak + ' sp=' + hasSpeakers + ' reb=' + hasRebuttal
    };
  }

  function runTest92QualityStats() {
    var ctx = H.boot('DEBATE_92_STAT', 'standard');
    var ai1 = Object.keys(ctx.world.truth.countries).sort()[1];
    var capTotal = 0, capRight = 0;
    var medTotal = 0, medRight = 0;
    var flatTotal = 0, flatFollow = 0;
    var loyalTotal = 0, loyalCounter = 0;

    var s;
    for (s = 1; s <= 35; s += 1) {
      var st = Game.Serialize.deepClone(ctx.state);
      var cc = st.court.countries[ctx.pid];
      // 配置四種原型大臣以供多種子對照統計
      var mins = cc.ministers.filter(function (m) { return m.status === 'active'; });
      if (mins.length < 4) { continue; }
      mins[0].trueArchetype = 'DEEP_STRATEGIST'; mins[0].ability = 86; mins[0].integrity = 60; mins[0].loyalty = 65;
      mins[1].trueArchetype = 'MEDIOCRE_KIN'; mins[1].ability = 28; mins[1].integrity = 55; mins[1].loyalty = 55;
      mins[2].trueArchetype = 'GREEDY_VILLAIN'; mins[2].ability = 45; mins[2].integrity = 15; mins[2].loyalty = 35;
      mins[3].trueArchetype = 'LOYAL_UPRIGHT'; mins[3].ability = 75; mins[3].integrity = 90; mins[3].loyalty = 90;

      st.countries[ctx.pid].troops = 8000;
      st.countries[ctx.pid].foodStock = 15000;
      st.countries[ai1].troops = 2000;
      // 玩家近期傾向設為主和(dove)，而真實局勢大優(best = REJECT/HAWK)，藉此檢驗佞臣迎合 vs 忠臣直言逆意
      st.court.debate.playerTendency = 'dove';
      st.court.debate.active = null;
      st.court.debate.yearCount.count = 0;
      var rng = Game.RNG.createRng('DEB92_' + s);
      var res = Game.CourtDebate._engine.conveneCourtDebate(ctx.world, st, ctx.pid, {
        topic: 'ULTIMATUM', context: { targetCountryId: ai1 }, ignoreCap: true
      }, rng);
      if (!res.ok || !res.debate) { continue; }
      var deb = res.debate;
      var sc = deb.truth.speakerCorrect;
      var sr = deb.truth.speakerRoleTruth;
      deb.speakers.forEach(function (sp) {
        var r = sr[sp.ministerId];
        var ok = Boolean(sc[sp.ministerId]);
        if (r === 'capable') { capTotal += 1; if (ok) { capRight += 1; } }
        else if (r === 'mediocre') { medTotal += 1; if (ok) { medRight += 1; } }
        else if (r === 'flatterer') {
          flatTotal += 1;
          var opt = deb.options.filter(function (o) { return o.id === sp.optionId; })[0];
          if (opt && opt.stance === 'DOVE') { flatFollow += 1; }
        } else if (r === 'loyal_blunt') {
          loyalTotal += 1;
          var lOpt = deb.options.filter(function (o) { return o.id === sp.optionId; })[0];
          if (lOpt && lOpt.stance !== 'DOVE') { loyalCounter += 1; }
        }
      });
    }

    var capAcc = capTotal ? (capRight / capTotal) : 0;
    var medAcc = medTotal ? (medRight / medTotal) : 0;
    var flatRate = flatTotal ? (flatFollow / flatTotal) : 0;
    var loyalRate = loyalTotal ? (loyalCounter / loyalTotal) : 0;
    return {
      pass: Boolean(capAcc >= 0.72 && medAcc <= 0.45 && (capAcc - medAcc) >= 0.25 && flatRate >= 0.70 && loyalRate >= 0.65),
      detail: 'cap=' + (capAcc * 100).toFixed(1) + '%(' + capTotal + ') med=' + (medAcc * 100).toFixed(1) + '%(' + medTotal +
        ') flat=' + (flatRate * 100).toFixed(1) + '% loyal=' + (loyalRate * 100).toFixed(1) + '%'
    };
  }

  function runTest93AdoptImpactRebelEstAndB6() {
    var ctx = H.boot('DEBATE_93_IMPACT', 'standard');
    var ids = Object.keys(ctx.world.truth.countries).sort();
    var ai1 = ids[1];
    var st = Game.Serialize.deepClone(ctx.state);
    var dCtx = H.makeDipCtx(ctx.world, st, ctx.pid, ctx.B, ctx.T);
    var cc = st.court.countries[ctx.pid];
    var hawkM = cc.ministers[0];
    var doveM = cc.ministers[1];
    hawkM.trueArchetype = 'FIERCE_GENERAL'; hawkM.title = '大司馬'; hawkM.grievance = 10; hawkM.loyalty = 60;
    doveM.trueArchetype = 'LOYAL_UPRIGHT'; doveM.title = '太宰'; doveM.grievance = 10; doveM.loyalty = 70;

    // 兩度在有主戰派參與的廷議中採納主和派，驗證忠誠／怨氣與派系連駁推升 court_rebel_est
    var estBefore = Game.Exp4b15c._rebelEst.computeRebelRiskEstimate(ctx.world, st, ctx.pid, hawkM, [], ctx.B);
    var k;
    for (k = 0; k < 2; k += 1) {
      st.court.debate.active = {
        id: 'DEB_93_' + k, topic: 'WAR_DECISION', title: '戰守廷議', summary: '測試',
        year: st.year, month: st.month, absMonth: st.absMonth,
        context: { targetCountryId: ai1 },
        options: Game.CourtDebate._engine.ensureDebateState(st) || Game.CourtDebate.DEFAULT_CONST.TOPIC_OPTIONS.WAR_DECISION,
        speakers: [
          { ministerId: hawkM.id, name: hawkM.name, title: hawkM.title, publicImage: hawkM.publicImage, stance: 'HAWK', stanceLabel: '主戰派', optionId: 'DECLARE_WAR', optionLabel: '興師問罪開戰', line: '請戰' },
          { ministerId: doveM.id, name: doveM.name, title: doveM.title, publicImage: doveM.publicImage, stance: 'DOVE', stanceLabel: '主和派', optionId: 'HOLD', optionLabel: '按兵不動觀變', line: '請守' }
        ],
        rebuttals: [], status: 'pending', truth: { bestOptionId: 'HOLD' }
      };
      var ev = Game.CourtDebate._resolve.evalDebateCommand(ctx.world, st, ctx.pid, {
        type: 'DECIDE_COURT_DEBATE', mode: 'ADOPT', ministerId: doveM.id
      }, ctx.B, ctx.T, ctx.W, Game.Court.DEFAULT_CONST);
      if (ev.ok) { ev.apply(dCtx); }
    }

    var loyUp = doveM.loyalty > 70 && (doveM.debateInfluence || 0) >= 2;
    var hawkGrievUp = hawkM.grievance >= 20;
    var estAfter = Game.Exp4b15c._rebelEst.computeRebelRiskEstimate(ctx.world, st, ctx.pid, hawkM, [], ctx.B);
    var rebelEstMoved = estAfter.low >= estBefore.low && (estAfter.high > estBefore.high || hawkM.rebelPressure > 0);

    // 採納宣戰直接帶入宣戰操作
    st.court.debate.active = {
      id: 'DEB_93_WAR', topic: 'WAR_DECISION', title: '宣戰廷議', summary: '測試',
      year: st.year, month: st.month, absMonth: st.absMonth,
      context: { targetCountryId: ai1 },
      options: Game.CourtDebate.DEFAULT_CONST.TOPIC_OPTIONS.WAR_DECISION,
      speakers: [
        { ministerId: hawkM.id, name: hawkM.name, title: hawkM.title, publicImage: hawkM.publicImage, stance: 'HAWK', stanceLabel: '主戰派', optionId: 'DECLARE_WAR', optionLabel: '興師問罪開戰', line: '請戰' }
      ],
      rebuttals: [], status: 'pending', truth: { bestOptionId: 'DECLARE_WAR' }
    };
    Game.CourtDebate._resolve.evalDebateCommand(ctx.world, st, ctx.pid, {
      type: 'DECIDE_COURT_DEBATE', mode: 'ADOPT', ministerId: hawkM.id
    }, ctx.B, ctx.T, ctx.W, Game.Court.DEFAULT_CONST).apply(dCtx);
    var warExecuted = Boolean(Game.War._util.activeWar(st, ctx.pid, ai1));

    // 事後回饋於滿期後生成且不預洩未結案件
    var retroEmptyEarly = st.court.debate.retroLogs.length === 0;
    dCtx.settledAbsMonth = st.absMonth + 7;
    Game.CourtDebate._engine.stepCourtDebateMonth(dCtx, null, null, [], []);
    var retroGenerated = st.court.debate.retroLogs.length >= 1;

    // B6 日常朝會對話格式驗證
    var advView = Game.Court._view.buildAdvicesView(st, ctx.pid, { limit: 3 }, Game.Court.DEFAULT_CONST);
    var b6Ok = advView.length === 0 || (advView[0].dialogueLine && advView[0].dialogueLine.indexOf('奏曰：') !== -1);

    return {
      pass: Boolean(loyUp && hawkGrievUp && rebelEstMoved && warExecuted && retroEmptyEarly && retroGenerated && b6Ok),
      detail: 'loyUp=' + loyUp + ' griev=' + hawkM.grievance + ' war=' + warExecuted + ' retro=' + retroEmptyEarly + '/' + retroGenerated + ' b6=' + b6Ok
    };
  }

  function runTest94SaveDeterminismAndStats() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var SC = Game.Summit.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;

    // 1. 同種子決定性 + 含非空新欄位存讀檔往返一致（凍結 serialize.js）
    var simRun = function () {
      return H.withMemDriver(function () {
        Game.Session.generateWorld('ROUNDTRIP_4B5_94');
        var pid = Game.Session.getPublicCountryList()[0].id;
        Game.Session.confirmSelectCountry(pid, { difficulty: 'standard' });
        var m;
        for (m = 0; m < 24; m += 1) { Game.Session.advanceOneMonth(); }
        var loaded = Game.Storage.loadState();
        var dyn = loaded && loaded.ok && loaded.data ? loaded.data.dynamicState : null;
        return {
          turn: Game.Session.getTurnState(),
          ops: Game.Session.getStateOpsView(),
          sumJson: dyn && dyn.war ? Game.Serialize.canonicalStringify(dyn.war.summit) : '',
          debJson: dyn && dyn.court ? Game.Serialize.canonicalStringify(dyn.court.debate) : ''
        };
      });
    };
    var r1 = simRun();
    var r2 = simRun();
    var detOk = Boolean(r1.turn && r2.turn && r1.turn.year === r2.turn.year &&
      r1.sumJson.length > 0 && r1.sumJson === r2.sumJson && r1.debJson.length > 0 && r1.debJson === r2.debJson);

    // 非空 active/pacts/retroLogs 存讀檔往返
    var roundTripOk = H.withMemDriver(function () {
      var ctx = H.boot('ROUNDTRIP_NONEMPTY_94', 'standard');
      var ids = Object.keys(ctx.world.truth.countries).sort();
      var ai1 = ids[1], ai2 = ids[2];
      var st = Game.Serialize.deepClone(ctx.state);
      st.war.summit.active = {
        id: 'SUM_RT_1', place: '葵丘', reason: '測試', convenerId: ai1, convenerName: '齊',
        inviteeIds: [ai1, ai2, ctx.pid], inviteQuote: '邀會', phase: 'PREP', playerAttending: true,
        apLeft: 2, stage: 0, darkDeals: [{ action: 'LOBBY', targetCountryId: ai2, ok: true }],
        voteMods: {}, probedTargets: {}, trueAgendas: {}, trueAgendaTargets: {}, speeches: []
      };
      st.war.summit.pacts.push({
        id: 'SP_RT_1', summitId: 'SUM_RT_0', hegemonId: ctx.pid, memberIds: [ctx.pid, ai1],
        clause: 'NON_AGGRESSION', clauseLabel: '互不侵犯', startAbsMonth: 1, expireAbsMonth: 36, active: true
      });
      st.court.debate.retroLogs.push({ id: 'RET_1', year: 1, month: 4, absMonth: 4, ministerName: '某', isRight: true, text: '回顧' });
      Game.CourtDebate._engine.conveneCourtDebate(ctx.world, st, ctx.pid, {
        topic: 'WAR_DECISION', context: { targetCountryId: ai1 }, ignoreCap: true
      }, Game.RNG.createRng('RT_DEB_94'));

      var beforeSum = Game.Serialize.canonicalStringify(st.war.summit);
      var beforeDeb = Game.Serialize.canonicalStringify(st.court.debate);
      var wh = Game.Serialize.crc32(Game.Serialize.canonicalStringify(ctx.world));
      var payload = Game.Turn._sessionHelpers.buildSavePayload(ctx.world, wh, ctx.pid, st);
      var sv = Game.Storage.saveState(payload);
      var ld = Game.Storage.loadState();
      if (!sv.ok || !ld.ok || !ld.data || !ld.data.dynamicState) { return false; }
      var afterDyn = ld.data.dynamicState;
      return beforeSum === Game.Serialize.canonicalStringify(afterDyn.war.summit) &&
        beforeDeb === Game.Serialize.canonicalStringify(afterDyn.court.debate);
    });

    // 2. 三種亂世程度 × 種子 10 年統計（4B-6：加入上下限與背盟單調性檢核）
    var stats = {};
    var maxSave = 0;
    ['peaceful', 'standard', 'chaotic'].forEach(function (diff) {
      var sumTotal = 0, invTotal = 0, debTotal = 0, betTotal = 0;
      var firstList = [];
      var s;
      for (s = 0; s < SC.TEST_STAT_SEEDS; s += 1) {
        var world = Game.WorldGen.generatePlayableWorld('STAT4B5_' + diff + '_' + (s + 1), B).world;
        var majors = Object.keys(world.truth.countries).sort();
        var pid = majors[s % majors.length];
        var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
        var st = Game.Turn.initDynamicState(world, pid, B, T, { difficulty: diff });
        var firstSumM = null;
        var m;
        for (m = 0; m < SC.TEST_STAT_MONTHS; m += 1) {
          var r = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache, isFastForward: true, consecutiveMonths: (m % 12) + 1 });
          if (!r.ok) { break; }
          st = r.nextState;
          if (firstSumM === null && st.war.summit && st.war.summit.stats.totalSummits > 0) {
            firstSumM = m + 1;
          }
        }
        var ss = st.war.summit ? st.war.summit.stats : { totalSummits: 0, playerInvited: 0, betrayals: 0 };
        var ds = st.court.debate ? st.court.debate.stats : { totalDebates: 0 };
        sumTotal += ss.totalSummits;
        invTotal += ss.playerInvited;
        betTotal += ss.betrayals;
        debTotal += ds.totalDebates;
        if (firstSumM !== null) { firstList.push(firstSumM); }
        var bytes = Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(st));
        if (bytes > maxSave) { maxSave = bytes; }
      }
      var firstAvg = firstList.length ? Number((firstList.reduce(function (a, b) { return a + b; }, 0) / firstList.length).toFixed(1)) : 0;
      stats[diff] = {
        summitsAvg: Number((sumTotal / SC.TEST_STAT_SEEDS).toFixed(2)),
        invitesAvg: Number((invTotal / SC.TEST_STAT_SEEDS).toFixed(2)),
        debatesAvg: Number((debTotal / SC.TEST_STAT_SEEDS).toFixed(2)),
        betrayalsAvg: Number((betTotal / SC.TEST_STAT_SEEDS).toFixed(2)),
        firstSummitAvg: firstAvg
      };
    });

    var pS = stats.peaceful, sS = stats.standard, cS = stats.chaotic;
    var sumBoundsOk = pS.summitsAvg >= SC.TEST94_PEACE_SUMMITS_MIN && pS.summitsAvg <= SC.TEST94_PEACE_SUMMITS_MAX &&
      sS.summitsAvg >= SC.TEST94_STD_SUMMITS_MIN && sS.summitsAvg <= SC.TEST94_STD_SUMMITS_MAX &&
      sS.invitesAvg >= SC.TEST94_STD_INVITES_MIN && sS.invitesAvg <= SC.TEST94_STD_INVITES_MAX &&
      sS.firstSummitAvg >= SC.TEST94_STD_FIRST_SUMMIT_MIN && sS.firstSummitAvg <= SC.TEST94_STD_FIRST_SUMMIT_MAX &&
      cS.summitsAvg >= SC.TEST94_CHAOS_SUMMITS_MIN && cS.summitsAvg <= SC.TEST94_CHAOS_SUMMITS_MAX &&
      cS.invitesAvg >= SC.TEST94_CHAOS_INVITES_MIN && cS.invitesAvg <= SC.TEST94_CHAOS_INVITES_MAX &&
      cS.betrayalsAvg <= SC.TEST94_BETRAY_MAX;
    var sumMonoOk = pS.summitsAvg < sS.summitsAvg && sS.summitsAvg < cS.summitsAvg &&
      pS.invitesAvg < sS.invitesAvg && sS.invitesAvg < cS.invitesAvg &&
      pS.betrayalsAvg < sS.betrayalsAvg && sS.betrayalsAvg < cS.betrayalsAvg;
    var saveOk = maxSave <= CT.MAX_SAVE_BYTES_TARGET;
    return {
      pass: Boolean(detOk && roundTripOk && saveOk && sumBoundsOk && sumMonoOk),
      stats: stats,
      maxSaveBytes: maxSave,
      detail: 'det=' + detOk + ' rt=' + roundTripOk + ' save=' + maxSave + ' bounds=' + sumBoundsOk + ' mono=' + sumMonoOk + ' S=' + JSON.stringify(stats.standard)
    };
  }

  globalScope.GameTestPhase4b5CourtDebate = {
    runTest91TriggersCapStanceAndIsolation: runTest91TriggersCapStanceAndIsolation,
    runTest92QualityStats: runTest92QualityStats,
    runTest93AdoptImpactRebelEstAndB6: runTest93AdoptImpactRebelEstAndB6,
    runTest94SaveDeterminismAndStats: runTest94SaveDeterminismAndStats
  };
})(window);
