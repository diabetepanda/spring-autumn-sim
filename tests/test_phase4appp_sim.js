/**
 * tests/test_phase4appp_sim.js
 * 4A+++ 只回報、不調整測試（測試 54）：
 * 1. 出兵勝算估計校準（情報完全新鮮且正確時，比較估計勝算區間與實際出兵結果）。
 * 2. 較貼近真人的上朝模擬（50 種子 × 120 月，每月上朝挑提議者怨氣最高的 3 件准奏，其餘駁回，對照從不上朝組）。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  /**
   * 校準實驗（4A+++b）：在情報完全新鮮、正確的條件下，刻意以二分法依 estimateAssault（純認知、零讀真相）
   * 挑選兵力，使 2～8 成（20%～80%）每一區間至少收集 ESTIMATE_CALIB_MIN_SAMPLES (40) 筆獨立樣本，
   * 同時收集 0～2 成與 8～10 成對照樣本，比較「估計平均」與「實際勝率」（門檻：樣本 >= 40 區間差距 <= 12 個百分點）。
   */
  function runCalibrationExperiment() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC2 = Game.Exp4app.DEFAULT_CONST;
    var U = Game.War._util;
    var targetPerBucket = EC2.ESTIMATE_CALIB_MIN_SAMPLES || 40;
    var maxGap = EC2.ESTIMATE_CALIB_MAX_GAP_PCT || 12;

    var buckets = [];
    var bi;
    for (bi = 0; bi < 10; bi += 1) {
      buckets.push({
        idx: bi,
        label: (bi * 10) + '%～' + ((bi + 1) * 10) + '%（' + bi + '～' + (bi + 1) + '成）',
        samples: 0, estSum: 0, wins: 0
      });
    }

    function findTroopsForBucket(w, st, pid, targetId, genId, baseGar, targetB) {
      var targetLo = targetB * 0.1;
      var targetHi = (targetB + 1) * 0.1;
      var targetMid = (targetLo + targetHi) * 0.5;
      var lo = Math.max(W.MIN_DISPATCH_TROOPS, Math.round(baseGar * 0.4));
      var hi = Math.max(lo + 500, Math.round(baseGar * 4.5));
      var best = null;
      var iter;
      for (iter = 0; iter < 11; iter += 1) {
        var mid = Math.max(W.MIN_DISPATCH_TROOPS, Math.round(((lo + hi) * 0.5) / 25) * 25);
        var est = Game.Exp4app.estimateAssault(w, st, pid, {
          targetNodeId: targetId, troops: mid, generalMinisterId: genId, routeIndex: 0
        });
        if (!est.hasIntel || typeof est.winProb !== 'number') { return null; }
        var p = est.winProb;
        if (p >= targetLo && (targetB === 9 ? p <= 1.0 : p < targetHi)) {
          best = { troops: mid, est: est };
          if (Math.abs(p - targetMid) <= 0.03) { break; }
        }
        if (p < targetMid) { lo = mid + 25; } else { hi = Math.max(lo, mid - 25); }
      }
      return best;
    }

    function runActualAssault(w, baseSt, pid, cache, targetId, tOwner, genId, sendTroops, caseId) {
      var st = Game.Serialize.deepClone(baseSt);
      st.countries[pid].foodStock = Math.max(st.countries[pid].foodStock, 200000);
      st.countries[pid].treasury = Math.max(st.countries[pid].treasury, 4000);
      st.countries[pid].troops = Math.max(st.countries[pid].troops, Math.round(sendTroops * 1.6));
      if (!U.isMinor(w, tOwner) && !U.activeWar(st, pid, tOwner)) {
        st.war.wars.push({
          id: 'W_CAL_' + caseId, sideA: pid, sideB: tOwner,
          startAbsMonth: st.absMonth, active: true, endAbsMonth: null, reason: '校準實驗', battleCount: 0
        });
      }
      var evMil = Game.War._armies.evalMilitary(w, st, pid, {
        type: 'DISPATCH_ARMY', generalMinisterId: genId, targetNodeId: targetId, troops: sendTroops, routeIndex: 0
      }, B, T, W);
      if (!evMil.ok) { return null; }
      evMil.apply();
      var mo;
      for (mo = 0; mo < EC2.ESTIMATE_MAX_SIM_MONTHS; mo += 1) {
        var stepRes = Game.Turn.stepOneMonth(w, st, pid, B, T, {
          travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true
        });
        if (!stepRes.ok) { break; }
        st = stepRes.nextState;
        if (st.nodeOwners[targetId] === pid) { return true; }
        if (!st.war.armies.some(function (a) { return a.ownerCountryId === pid; })) { return false; }
      }
      return false;
    }

    // 目標優先填滿 2～8 成（b=2..7）各 >=40 筆，並兼收 0～1、1～2、8～9、9～10 成
    var wantBuckets = [2, 3, 4, 5, 6, 7, 8, 9, 1, 0];
    var totalCases = 0;
    var seedIdx;
    for (seedIdx = 0; seedIdx < 90; seedIdx += 1) {
      var coreDone = [2, 3, 4, 5, 6, 7].every(function (b) { return buckets[b].samples >= targetPerBucket; });
      if (coreDone && buckets[8].samples >= targetPerBucket && buckets[9].samples >= targetPerBucket && buckets[0].samples >= targetPerBucket) {
        break;
      }
      var w = Game.WorldGen.generatePlayableWorld('CALIB_4APPPB_' + (seedIdx + 1), B).world;
      var majors = Object.keys(w.truth.countries).sort();
      var pid = majors[seedIdx % majors.length];
      var baseSt = Game.Turn.initDynamicState(w, pid, B, T);
      var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
      var capId = U.capitalOf(baseSt, pid);

      // 挑直連鄰近且無中途敵城的目標城
      var adjNodes = w.map.nodes.filter(function (nd) {
        if (baseSt.nodeOwners[nd.id] === pid) { return false; }
        var rts = Game.War._routes.routeOptions(w, capId, nd.id, baseSt.month, B, T, W);
        if (!rts.length || rts[0].baseMonths > 2.8) { return false; }
        var path = rts[0].path;
        for (var pi = 1; pi + 1 < path.length; pi += 1) {
          var midOwner = baseSt.nodeOwners[path[pi]];
          if (midOwner !== pid && U.isMinor(w, midOwner)) { return false; }
        }
        return true;
      }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
      if (adjNodes.length === 0) { continue; }
      var gens = baseSt.court.countries[pid].ministers.filter(function (m) { return m.status === 'active'; });
      if (gens.length === 0) { continue; }

      var gIdx;
      for (gIdx = 0; gIdx < gens.length; gIdx += 1) {
        var gen = gens[gIdx];
        var targetNode = adjNodes[(seedIdx + gIdx) % adjNodes.length];
        var tOwner = baseSt.nodeOwners[targetNode.id];
        // 挑目前樣本最少且尚未達標之目標區間
        var pickB = null;
        var minCnt = Infinity;
        var wi;
        for (wi = 0; wi < wantBuckets.length; wi += 1) {
          var wb = wantBuckets[wi];
          var capLim = (wb >= 2 && wb <= 7) ? targetPerBucket : targetPerBucket;
          if (buckets[wb].samples < capLim && buckets[wb].samples < minCnt) {
            minCnt = buckets[wb].samples;
            pickB = wb;
          }
        }
        if (pickB === null) { break; }

        var probeSt = Game.Serialize.deepClone(baseSt);
        probeSt.countries[pid].foodStock = Math.max(probeSt.countries[pid].foodStock, 200000);
        probeSt.countries[pid].troops = Math.max(probeSt.countries[pid].troops, 50000);
        if (!U.isMinor(w, tOwner) && !U.activeWar(probeSt, pid, tOwner)) {
          probeSt.war.wars.push({
            id: 'W_CAL_P_' + totalCases, sideA: pid, sideB: tOwner,
            startAbsMonth: probeSt.absMonth, active: true, endAbsMonth: null, reason: '校準實驗', battleCount: 0
          });
        }
        var trueGar = Math.max(200, Math.round(U.garrisonAt(w, probeSt, targetNode.id, W)));
        var trueDef = probeSt.war.nodeDefenses[targetNode.id] || 1.0;
        probeSt.perception.nodeIntel[targetNode.id] = {
          gEst: trueGar, fortEst: trueDef,
          fortGrade: Game.Exp4app._assaultIntel.fortGradeOf(trueDef),
          year: probeSt.year, month: probeSt.month, absMonth: probeSt.absMonth
        };
        probeSt.perception.playerMoraleEst = probeSt.countries[pid].morale;

        var hit = findTroopsForBucket(w, probeSt, pid, targetNode.id, gen.id, trueGar, pickB);
        if (!hit) { continue; }
        var won = runActualAssault(w, probeSt, pid, cache, targetNode.id, tOwner, gen.id, hit.troops, totalCases);
        if (won === null) { continue; }

        var actualB = Math.min(9, Math.max(0, Math.floor(hit.est.winProb * 10)));
        buckets[actualB].samples += 1;
        buckets[actualB].estSum += hit.est.winProb;
        if (won) { buckets[actualB].wins += 1; }
        totalCases += 1;
      }
    }

    var allGapsOk = true;
    var coreSamplesOk = [2, 3, 4, 5, 6, 7].every(function (b) { return buckets[b].samples >= targetPerBucket; });
    var rows = buckets.map(function (b) {
      var avgEst = b.samples > 0 ? Number(((b.estSum / b.samples) * 100).toFixed(1)) : null;
      var actWin = b.samples > 0 ? Number(((b.wins / b.samples) * 100).toFixed(1)) : null;
      var gap = (avgEst !== null && actWin !== null) ? Number(Math.abs(avgEst - actWin).toFixed(1)) : null;
      var gapOk = b.samples < targetPerBucket || (gap !== null && gap <= maxGap);
      if (!gapOk) { allGapsOk = false; }
      return {
        label: b.label,
        samples: b.samples,
        avgEstPct: avgEst,
        actualWinPct: actWin,
        gapPct: gap,
        gapOk: gapOk
      };
    });
    return {
      pass: coreSamplesOk && allGapsOk,
      coreSamplesOk: coreSamplesOk,
      allGapsOk: allGapsOk,
      maxGapAllowedPct: maxGap,
      totalCases: totalCases,
      rows: rows
    };
  }

  /**
   * 較貼近真人的上朝模擬（50 種子 × 120 月，只回報、不改常數）：
   * 每月上朝時，准奏「提議者目前怨氣最高」的 3 件，其餘駁回；對照「從不上朝」組。
   */
  function runRealisticAudienceSimAsync(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var Aud = Game.Exp4app._audience;

    var totalSeeds = T.HEALTH_TEST_SEEDS;
    var months = T.HEALTH_TEST_MONTHS;
    var idx = 0;
    var chunkSize = 5;

    function mkAcc() {
      return { playerRebelsTotal: 0, playerRebelsMax: 0, seedsWithRebel: 0, grievSum: 0, grievSamples: 0, maxGriev: 0 };
    }
    var accReal = mkAcc();
    var accCtrl = mkAcc();

    function findMin(cc, mid) {
      if (!cc || !Array.isArray(cc.ministers)) { return null; }
      var i;
      for (i = 0; i < cc.ministers.length; i += 1) { if (cc.ministers[i].id === mid) { return cc.ministers[i]; } }
      return null;
    }

    function runMode(w, pid, cache, holdRealistic, acc) {
      var st = Game.Turn.initDynamicState(w, pid, B, T);
      var pRebels = 0;
      var m;
      for (m = 0; m < months; m += 1) {
        if (holdRealistic && !st.countries[pid].eliminated) {
          var op = Aud.openAudience(w, st, pid, B, T, W, CT, EC);
          if (op.ok && st.audience.current) {
            var ccCur = st.court.countries[pid];
            var curItems = st.audience.current.items.map(function (it, orderIdx) {
              var pm = findMin(ccCur, it.proposerId);
              return { item: it, orderIdx: orderIdx, griev: pm ? pm.grievance : 0 };
            });
            curItems.sort(function (a, b) {
              if (b.griev !== a.griev) { return b.griev - a.griev; }
              return a.orderIdx - b.orderIdx;
            });
            var j;
            for (j = 0; j < curItems.length; j += 1) {
              var it = curItems[j].item;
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
      for (i = idx; i < end; i += 1) {
        var w = Game.WorldGen.generatePlayableWorld('AUD_STRESS_' + (i + 1), B).world;
        var majors = Object.keys(w.truth.countries).sort();
        var pid = majors[i % majors.length];
        var cache = Game.Turn._calendar.buildPlayerTravelCache(w, pid, B);
        runMode(w, pid, cache, true, accReal);
        runMode(w, pid, cache, false, accCtrl);
      }
      idx = end;
      if (typeof onProgress === 'function') { onProgress(idx, totalSeeds); }
      if (idx < totalSeeds) { setTimeout(runChunk, 0); return; }
      var realRep = finalizeAcc(accReal);
      var ctrlRep = finalizeAcc(accCtrl);
      var calib = runCalibrationExperiment();
      onComplete({
        pass: Boolean(calib && calib.pass),
        calibration: calib,
        realisticReport: realRep,
        controlReport: ctrlRep,
        grievanceDiff: Number((realRep.avgGrievance - ctrlRep.avgGrievance).toFixed(2))
      });
    }

    setTimeout(runChunk, 0);
  }

  globalScope.GameTestPhase4apppSim = {
    runCalibrationExperiment: runCalibrationExperiment,
    runRealisticAudienceSimAsync: runRealisticAudienceSimAsync
  };
})(window);
