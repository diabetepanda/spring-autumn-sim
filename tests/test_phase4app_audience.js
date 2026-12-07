/**
 * tests/test_phase4app_audience.js
 * 4A++ 自動化測試 45 與 46（D-038 上朝場景、緊急奏章分池、異動標籤防飽和與主動壓力測試）：
 * - 測試 45：上朝可重現、普通／奸臣版預覽回執與理由候選集一致、准奏上限 3、留中延一次作罷(+1怨氣)／退朝未決視同留中／不上朝不作罷、駁回怨氣、分池檢查、零真相外洩、異動徵兆標籤 ≤2 人。
 * - 測試 46：不上朝與快轉零懲罰且朝會不中斷快轉 ＋ 修正 3 主動玩家 50 種子×120 月壓力測試（僅回報數值）。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    var driver = {
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    };
    Game.Storage.setDriver(driver);
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function runTest45AudienceCoreAndTags() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var EC2 = Game.Exp4app.DEFAULT_CONST;
    var Aud = Game.Exp4app._audience;

    // 1. 同種子同月份上朝 100% 可重現 + 分池檢查 + 長度上限 + 零真相鍵
    var detRes = withMemDriver(function () {
      function openOnce() {
        Game.Session.generateWorld('AUD_DET_45');
        var pid = Game.Session.getPublicCountryList()[0].id;
        Game.Session.confirmSelectCountry(pid);
        var o = Game.Session.openAudience();
        return { ok: o.ok, view: Game.Session.getAudienceView() };
      }
      var r1 = openOnce();
      var r2 = openOnce();
      var s1 = Game.Serialize.canonicalStringify(r1.view);
      var s2 = Game.Serialize.canonicalStringify(r2.view);
      var urgentSet = {};
      EC2.URGENT_TEMPLATE_IDS.forEach(function (id) { urgentSet[id] = true; });
      var items = r1.view.items || [];
      var countOk = items.length >= EC2.COURT_MIN_SPEAKERS && items.length <= EC2.COURT_MAX_SPEAKERS;
      var disjointOk = items.every(function (it) { return !urgentSet[it.templateId]; });
      var lenOk = items.every(function (it) {
        return it.speech.length <= EC2.AUDIENCE_SPEECH_MAX_CHARS &&
          (it.stances || []).every(function (st) { return st.reason.length <= EC2.AUDIENCE_STANCE_MAX_CHARS; });
      });
      var l1 = Game.Balance._public.scanObjectForTruthLeaks(r1.view, []);
      var l2 = Game.Turn._validate.scanCourtKeys(r1.view, CT.COURT_TRUTH_ONLY_KEYS);
      var l3 = Game.Turn._validate.scanCourtKeys(r1.view, W.WAR_TRUTH_ONLY_KEYS);
      var l4 = Game.Turn._validate.scanCourtKeys(r1.view, EC.MEMORIAL_TRUTH_ONLY_KEYS);
      var forbidden = ['奸臣', '間諜', '細作', '外忠內奸', '真人才', '騙子'];
      var noForb = !forbidden.some(function (w) { return s1.indexOf(w) !== -1; });
      return { detOk: r1.ok && r2.ok && s1 === s2, countOk: countOk, disjointOk: disjointOk, lenOk: lenOk, isoOk: !l1 && !l2 && !l3 && !l4 && noForb };
    });

    // 2. 普通版 vs 奸臣版：預覽與回執逐字一致 + 表態理由候選集合一致（修正 4）
    var world = Game.WorldGen.generatePlayableWorld('AUD_SCHEMER_45', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var stN = Game.Turn.initDynamicState(world, pid, B, T);
    stN.countries[pid].treasury = 500;
    var cc = stN.court.countries[pid];
    var pM = cc.ministers[0];
    var oM = cc.ministers[1];
    stN.audience.current = {
      year: 1, month: 3, absMonth: 3, approvedCount: 0, maxApprove: EC2.COURT_MAX_APPROVE, closed: false,
      items: [{
        id: 'AUD_3_99', templateId: 'A02', category: 'FIN',
        title: '司徒請清丈田畝核稅', speech: pM.title + pM.name + '請清丈境內田畝以實賦稅；' + oM.title + oM.name + '憂擾動鄉里民心。',
        proposerId: pM.id, proposerName: pM.name, proposerTitle: pM.title, proposerSurname: '公', proposerFactionColor: '#2f6347',
        opponentId: oM.id, opponentName: oM.name, opponentTitle: oM.title, targetCountryId: null,
        stances: [{ ministerId: oM.id, ministerName: oM.name, ministerTitle: oM.title, stance: 'oppose', stanceLabel: '反對', reason: '財賦牽動百業，驟改恐生民怨。' }],
        deferCount: 0, decision: null, isSchemerVariant: false, hiddenMotive: 'public_stance', hiddenBeneficiaryId: 'crown'
      }]
    };
    var stS = Game.Serialize.deepClone(stN);
    stS.audience.current.items[0].isSchemerVariant = true;
    stS.audience.current.items[0].hiddenMotive = 'self_interest';
    stS.audience.current.items[0].hiddenBeneficiaryId = pM.id;

    var prN = Aud.previewAudienceItem(world, stN, pid, 'AUD_3_99', 'approve', B, W);
    var prS = Aud.previewAudienceItem(world, stS, pid, 'AUD_3_99', 'approve', B, W);
    var dN = Aud.decideAudienceItem(world, stN, pid, 'AUD_3_99', 'approve', B, T, W, CT, EC);
    var dS = Aud.decideAudienceItem(world, stS, pid, 'AUD_3_99', 'approve', B, T, W, CT, EC);
    var candsSupN = Game.Exp4app._templates.getStanceReasonCandidates('FIN', 'support');
    var candsSupS = Game.Exp4app._templates.getStanceReasonCandidates('FIN', 'support');
    var candsOppN = Game.Exp4app._templates.getStanceReasonCandidates('FIN', 'oppose');
    var schemerParityOk = Game.Serialize.canonicalStringify(prN) === Game.Serialize.canonicalStringify(prS) &&
      Game.Serialize.canonicalStringify(dN.receipt) === Game.Serialize.canonicalStringify(dS.receipt) &&
      stN.memorials.delayedEffects[0].effectSpec.treasury === 65 &&
      stS.memorials.delayedEffects[0].effectSpec.treasury === -25 &&
      Game.Serialize.canonicalStringify(candsSupN) === Game.Serialize.canonicalStringify(candsSupS) &&
      candsSupN.length >= 2 && candsOppN.length >= 2;

    // 3. 准奏上限 3 + 駁回怨氣 + 修正 1 留中延一次／退朝視同留中／不上朝不作罷／再未准作罷(+1)
    var stLim = Game.Turn.initDynamicState(world, pid, B, T);
    stLim.countries[pid].treasury = 9999;
    stLim.countries[pid].foodStock = 99999;
    Aud.openAudience(world, stLim, pid, B, T, W, CT, EC);
    var itemsL = stLim.audience.current.items;
    var appCnt = 0;
    var i;
    var limitBlocked = false;
    for (i = 0; i < itemsL.length; i += 1) {
      var rDec = Aud.decideAudienceItem(world, stLim, pid, itemsL[i].id, 'approve', B, T, W, CT, EC);
      if (rDec.ok) { appCnt += 1; }
      else if (rDec.code === 'APPROVE_LIMIT_REACHED') { limitBlocked = true; break; }
    }
    var approveLimitOk = appCnt <= EC2.COURT_MAX_APPROVE && (itemsL.length <= EC2.COURT_MAX_APPROVE || limitBlocked);

    // 留中與駁回精確測試
    var stDef = Game.Turn.initDynamicState(world, pid, B, T);
    stDef.countries[pid].treasury = 5000;
    Aud.openAudience(world, stDef, pid, B, T, W, CT, EC);
    var it0 = stDef.audience.current.items[0];
    var it1 = stDef.audience.current.items[1];
    var pm0 = stDef.court.countries[pid].ministers.filter(function (m) { return m.id === it0.proposerId; })[0];
    var pm1 = stDef.court.countries[pid].ministers.filter(function (m) { return m.id === it1.proposerId; })[0];
    var g1Before = pm1.grievance;
    // 駁回第 1 件：提議者怨氣 +4
    Aud.decideAudienceItem(world, stDef, pid, it1.id, 'reject', B, T, W, CT, EC);
    var rejectGrievOk = pm1.grievance === Math.min(100, g1Before + EC2.AUDIENCE_REJECT_PROPOSER_GRIEV);
    // 第 0 件未裁決即退朝 → 視同留中，無懲罰（須於駁回 it1 後再量測 pm0 基準怨氣，免受 it1 表態影響）
    var g0Before = pm0.grievance;
    Aud.closeAudience(stDef, pid, CT);
    var firstDeferFreeOk = pm0.grievance === g0Before && stDef.audience.deferred.some(function (x) { return x.id === it0.id; });
    // 跳過 2 個月不上朝 → 留中議案仍保留、不作罷
    var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
    stDef = Game.Turn.stepOneMonth(world, stDef, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true }).nextState;
    stDef = Game.Turn.stepOneMonth(world, stDef, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true }).nextState;
    var keptAcrossSkipOk = stDef.audience.deferred.some(function (x) { return x.id === it0.id; });
    // 下次上朝重現，若未准奏而退朝（作罷）→ 提議者怨氣 +1
    Aud.openAudience(world, stDef, pid, B, T, W, CT, EC);
    var carried = stDef.audience.current.items.filter(function (x) { return x.id === it0.id && x.deferCount === 1; })[0];
    var pm0AfterSkip = stDef.court.countries[pid].ministers.filter(function (m) { return m.id === it0.proposerId; })[0];
    var g0PreLapse = pm0AfterSkip.grievance;
    Aud.closeAudience(stDef, pid, CT);
    var lapseOk = Boolean(carried) && pm0AfterSkip.grievance === Math.min(100, g0PreLapse + EC2.AUDIENCE_LAPSE_PROPOSER_GRIEV) &&
      !stDef.audience.deferred.some(function (x) { return x.id === it0.id; });

    // 4. 異動徵兆標籤防飽和（20 種子於第 6 月與第 24 月分布，全數 ≤ 2 人且低於門檻不標）
    var distM6 = { 0: 0, 1: 0, 2: 0, gt2: 0 };
    var distM24 = { 0: 0, 1: 0, 2: 0, gt2: 0 };
    var tagCapOk = true;
    var sIdx;
    for (sIdx = 0; sIdx < 20; sIdx += 1) {
      var wT = Game.WorldGen.generatePlayableWorld('TAG_DIST_45_' + (sIdx + 1), B).world;
      var pT = Object.keys(wT.truth.countries).sort()[sIdx % Object.keys(wT.truth.countries).length];
      var cT = Game.Turn._calendar.buildPlayerTravelCache(wT, pT, B);
      var stT = Game.Turn.initDynamicState(wT, pT, B, T);
      var mo;
      for (mo = 1; mo <= 24; mo += 1) {
        stT = Game.Turn.stepOneMonth(wT, stT, pT, B, T, { travelCache: cT }).nextState;
        if (mo === 6 || mo === 24) {
          var cvT = Game.Exp4ap._cards.buildCourtCardsView(wT, stT, pT, CT, EC);
          var allCards = cvT.top6.concat(cvT.others);
          var cnt = allCards.filter(function (c) { return c.hasSuspicionTag; }).length;
          if (cnt > EC2.SUSPICION_TAG_MAX_COUNT) { tagCapOk = false; }
          var bucket = mo === 6 ? distM6 : distM24;
          if (cnt > 2) { bucket.gt2 += 1; } else { bucket[cnt] += 1; }
        }
      }
    }

    var pass = detRes.detOk && detRes.countOk && detRes.disjointOk && detRes.lenOk && detRes.isoOk &&
      schemerParityOk && approveLimitOk && rejectGrievOk && firstDeferFreeOk && keptAcrossSkipOk && lapseOk && tagCapOk;
    return {
      pass: pass, detOk: detRes.detOk, countOk: detRes.countOk, disjointOk: detRes.disjointOk,
      lenOk: detRes.lenOk, isoOk: detRes.isoOk, schemerParityOk: schemerParityOk,
      approveLimitOk: approveLimitOk, rejectGrievOk: rejectGrievOk,
      deferRuleOk: firstDeferFreeOk && keptAcrossSkipOk && lapseOk,
      tagCapOk: tagCapOk, distM6: distM6, distM24: distM24
    };
  }

  function runTest46NoPenaltyAndStressAsync(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var Aud = Game.Exp4app._audience;

    // 1. 不上朝與快轉零懲罰且朝會不中斷快轉
    var w0 = Game.WorldGen.generatePlayableWorld('AUD_NOPEN_46', B).world;
    var p0 = Object.keys(w0.truth.countries).sort()[0];
    var c0 = Game.Turn._calendar.buildPlayerTravelCache(w0, p0, B);
    var st0 = Game.Turn.initDynamicState(w0, p0, B, T);
    var noAudienceStop = true;
    var noAutoOpen = true;
    var m0;
    for (m0 = 0; m0 < 24; m0 += 1) {
      var sr0 = Game.Turn.stepOneMonth(w0, st0, p0, B, T, { travelCache: c0, isFastForward: true, consecutiveMonths: (m0 % T.FAST_FORWARD_MAX_MONTHS) + 1 });
      st0 = sr0.nextState;
      if (st0.audience.stats.totalHeld !== 0 || st0.audience.stats.lapsed !== 0) { noAutoOpen = false; }
      if (sr0.stopReasons.some(function (r) { return String(r.code).indexOf('AUDIENCE') !== -1; })) { noAudienceStop = false; }
    }
    var noPenaltyOk = noAudienceStop && noAutoOpen;

    // 2. 修正 3＋修正 A：主動上朝組 vs 從不上朝對照組（同 50 種子 × 120 月；僅回報數值）
    var totalSeeds = T.HEALTH_TEST_SEEDS;
    var months = T.HEALTH_TEST_MONTHS;
    var idx = 0;
    var chunkSize = 5;
    function mkAcc() {
      return { playerRebelsTotal: 0, playerRebelsMax: 0, seedsWithRebel: 0, grievSum: 0, grievSamples: 0, maxGriev: 0 };
    }
    var accAct = mkAcc();
    var accCtrl = mkAcc();

    function runOneMode(w, pid, cache, doHold, acc) {
      var st = Game.Turn.initDynamicState(w, pid, B, T);
      var pRebels = 0;
      var m;
      for (m = 0; m < months; m += 1) {
        if (doHold && !st.countries[pid].eliminated) {
          var op = Aud.openAudience(w, st, pid, B, T, W, CT, EC);
          if (op.ok && st.audience.current) {
            var curItems = st.audience.current.items;
            var j;
            for (j = 0; j < curItems.length; j += 1) {
              var it = curItems[j];
              if (st.audience.current.approvedCount < st.audience.current.maxApprove) {
                var aRes = Aud.decideAudienceItem(w, st, pid, it.id, 'approve', B, T, W, CT, EC);
                if (!aRes.ok) { Aud.decideAudienceItem(w, st, pid, it.id, 'reject', B, T, W, CT, EC); }
              } else {
                Aud.decideAudienceItem(w, st, pid, it.id, 'reject', B, T, W, CT, EC);
              }
            }
            Aud.closeAudience(st, pid, CT);
          }
        }
        var sr = Game.Turn.stepOneMonth(w, st, pid, B, T, { travelCache: cache });
        if (!sr.ok) { break; }
        st = sr.nextState;
        sr.monthEvents.forEach(function (ev) {
          if (ev.type === T.EVENT_TYPES.REBELLION && ev.countryId === pid) { pRebels += 1; }
        });
        var cc = st.court.countries[pid];
        if (cc) {
          cc.ministers.forEach(function (mn) {
            if (mn.status === 'active') {
              acc.grievSum += mn.grievance;
              acc.grievSamples += 1;
              if (mn.grievance > acc.maxGriev) { acc.maxGriev = mn.grievance; }
            }
          });
        }
      }
      acc.playerRebelsTotal += pRebels;
      if (pRebels > acc.playerRebelsMax) { acc.playerRebelsMax = pRebels; }
      if (pRebels > 0) { acc.seedsWithRebel += 1; }
    }

    function simStress(seedIndex) {
      var w = Game.WorldGen.generatePlayableWorld('AUD_STRESS_' + (seedIndex + 1), B).world;
      var majors = Object.keys(w.truth.countries).sort();
      var pid = majors[seedIndex % majors.length];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
      runOneMode(w, pid, cache, true, accAct);
      runOneMode(w, pid, cache, false, accCtrl);
    }

    function finalizeAcc(acc) {
      return {
        seeds: totalSeeds, months: months,
        playerRebelsTotal: acc.playerRebelsTotal,
        playerRebelsAvgPerSeed: Number((acc.playerRebelsTotal / totalSeeds).toFixed(2)),
        playerRebelsMax: acc.playerRebelsMax,
        seedsWithRebel: acc.seedsWithRebel,
        avgGrievance: acc.grievSamples > 0 ? Number((acc.grievSum / acc.grievSamples).toFixed(2)) : 0,
        maxGrievance: acc.maxGriev
      };
    }

    function runChunk() {
      var end = Math.min(totalSeeds, idx + chunkSize);
      var i;
      for (i = idx; i < end; i += 1) { simStress(i); }
      idx = end;
      if (typeof onProgress === 'function') { onProgress(idx, totalSeeds); }
      if (idx < totalSeeds) { setTimeout(runChunk, 0); return; }
      var actRep = finalizeAcc(accAct);
      var ctrlRep = finalizeAcc(accCtrl);
      onComplete({
        pass: noPenaltyOk,
        noPenaltyOk: noPenaltyOk,
        stressReport: actRep,
        controlReport: ctrlRep,
        grievanceDiff: Number((actRep.avgGrievance - ctrlRep.avgGrievance).toFixed(2))
      });
    }

    setTimeout(runChunk, 0);
  }

  globalScope.GameTestPhase4appAudience = {
    runTest45AudienceCoreAndTags: runTest45AudienceCoreAndTags,
    runTest46NoPenaltyAndStressAsync: runTest46NoPenaltyAndStressAsync
  };
})(window);
