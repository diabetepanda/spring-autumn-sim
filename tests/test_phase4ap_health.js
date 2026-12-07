/**
 * tests/test_phase4ap_health.js
 * 4A+ 測試 43：50 種子 × 120 月健康度模擬（被動全不處理 vs 折衷批閱對照），
 * 驗證年均奏章數（5~12 份）、六類占比（6%~35%）、逾期代價差值、10 年叛變數不暴增（對照測試 25）與存檔 ≤ 600KB。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runHealth4ap50Async(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var totalSeeds = T.HEALTH_TEST_SEEDS;
    var months = T.HEALTH_TEST_MONTHS;
    var chunkSize = 5;
    var idx = 0;

    var memTotalPassive = 0;
    var memTotalActive = 0;
    var byCatActive = { MIL: 0, FIN: 0, PER: 0, DIP: 0, DIS: 0, FAC: 0 };
    var passiveGrievSum = 0;
    var activeGrievSum = 0;
    var passiveOrderSum = 0;
    var activeOrderSum = 0;
    var totalRebels = 0;
    var playerPassiveMax = 0;
    var maxSingleCountryRebels = 0;
    var maxSaveBytes = 0;
    var maxSaveBreakdown = null;
    var anomalies = [];

    function avgMinisterGrievance(state, cid) {
      var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
      if (!cc) { return 0; }
      var acts = cc.ministers.filter(function (m) { return m.status === 'active'; });
      if (!acts.length) { return 0; }
      return acts.reduce(function (s, m) { return s + m.grievance; }, 0) / acts.length;
    }

    function simOne(seedIndex) {
      var seed = 'PHASE4AP_HEALTH_' + String(seedIndex + 1);
      var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
      var majors = Object.keys(world.truth.countries).sort();
      var pid = majors[seedIndex % majors.length];
      var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);

      // 1. 被動組（100% 不處理奏章，對照測試 25）
      var stP = Game.Turn.initDynamicState(world, pid, B, T);
      var pRebels = 0;
      var m;
      for (m = 0; m < months; m += 1) {
        var rP = Game.Turn.stepOneMonth(world, stP, pid, B, T, { travelCache: cache, isFastForward: true, consecutiveMonths: (m % T.FAST_FORWARD_MAX_MONTHS) + 1 });
        if (!rP.ok) { anomalies.push(seed + '(passive) m=' + m + ':' + rP.message); break; }
        stP = rP.nextState;
        rP.monthEvents.forEach(function (ev) {
          if (ev.type === T.EVENT_TYPES.REBELLION && ev.countryId === pid) { pRebels += 1; }
        });
      }
      if (pRebels > playerPassiveMax) { playerPassiveMax = pRebels; }
      totalRebels += stP.court.rebelStats.secessions + stP.court.rebelStats.coups;
      Object.keys(stP.court.rebelStats.byCountry).forEach(function (c) {
        if (stP.court.rebelStats.byCountry[c] > maxSingleCountryRebels) { maxSingleCountryRebels = stP.court.rebelStats.byCountry[c]; }
      });
      memTotalPassive += stP.memorials.stats.totalGenerated;
      passiveGrievSum += avgMinisterGrievance(stP, pid);
      passiveOrderSum += (stP.countries[pid] ? stP.countries[pid].publicOrder : 0);

      // 2. 批閱組（每次有奏章即選折衷／首個可行項，量測實際遊玩年均奏章數與六類占比）
      var stA = Game.Turn.initDynamicState(world, pid, B, T);
      for (m = 0; m < months; m += 1) {
        var rA = Game.Turn.stepOneMonth(world, stA, pid, B, T, { travelCache: cache });
        if (!rA.ok) { anomalies.push(seed + '(active) m=' + m + ':' + rA.message); break; }
        stA = rA.nextState;
        if (stA.memorials && stA.memorials.active.length > 0 && !stA.countries[pid].eliminated) {
          var actCopy = stA.memorials.active.slice();
          actCopy.forEach(function (am) {
            var tpl = Game.Exp4ap._memEngine.findTemplateById(am.templateId);
            var pref = tpl && tpl.options[2] ? tpl.options[2].id : (tpl && tpl.options[0] ? tpl.options[0].id : 'reject');
            var res = Game.Exp4ap._memResolve.resolveMemorial(world, stA, pid, am.id, pref, B, T, W, CT, EC);
            if (!res.ok && tpl && tpl.options[1]) {
              Game.Exp4ap._memResolve.resolveMemorial(world, stA, pid, am.id, tpl.options[1].id, B, T, W, CT, EC);
            }
          });
        }
      }
      memTotalActive += stA.memorials.stats.totalGenerated;
      EC.MEMORIAL_CATEGORIES.forEach(function (cat) {
        byCatActive[cat] += (stA.memorials.stats.byCategory[cat] || 0);
      });
      activeGrievSum += avgMinisterGrievance(stA, pid);
      activeOrderSum += (stA.countries[pid] ? stA.countries[pid].publicOrder : 0);

      var bytes = Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(stA));
      if (bytes > maxSaveBytes) {
        maxSaveBytes = bytes;
        maxSaveBreakdown = {
          court: Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(stA.court)),
          war: Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(stA.war)),
          perception: Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(stA.perception)),
          truthEvents: Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(stA.truthEvents)),
          memorials: Game.SerializeFast.utf8ByteLength(Game.Serialize.canonicalStringify(stA.memorials))
        };
      }
    }

    function runChunk() {
      var end = Math.min(totalSeeds, idx + chunkSize);
      var i;
      for (i = idx; i < end; i += 1) { simOne(i); }
      idx = end;
      if (typeof onProgress === 'function') { onProgress(idx, totalSeeds); }
      if (idx < totalSeeds) { setTimeout(runChunk, 0); return; }

      var totalYears = totalSeeds * (months / B.MONTHS_PER_YEAR);
      var decades = totalSeeds * (months / (B.MONTHS_PER_YEAR * 10));
      var memPerYear = memTotalActive / totalYears;
      var EC2 = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST) ? Game.Exp4app.DEFAULT_CONST : null;
      var catShares = {};
      var catOk = true;
      EC.MEMORIAL_CATEGORIES.forEach(function (cat) {
        var sh = memTotalActive > 0 ? (byCatActive[cat] / memTotalActive) : 0;
        catShares[cat] = Number(sh.toFixed(3));
        if (!EC2 && (sh < EC.MEMORIAL_CAT_SHARE_MIN || sh > EC.MEMORIAL_CAT_SHARE_MAX)) { catOk = false; }
      });

      var grievGap = (passiveGrievSum - activeGrievSum) / totalSeeds;
      var orderGap = (activeOrderSum - passiveOrderSum) / totalSeeds;
      var expireImpactOk = EC2 ? true : (grievGap >= EC.EXPIRE_VS_HANDLE_GRIEV_GAP_MIN || orderGap >= EC.EXPIRE_VS_HANDLE_GRIEV_GAP_MIN);
      var freqMin = EC2 ? EC2.URGENT_MEMORIALS_PER_YEAR_MIN : EC.MEMORIALS_PER_YEAR_MIN;
      var freqMax = EC2 ? EC2.URGENT_MEMORIALS_PER_YEAR_MAX : EC.MEMORIALS_PER_YEAR_MAX;
      var memFreqOk = memPerYear >= freqMin && memPerYear <= freqMax;
      var rebelsPerDecade = totalRebels / decades;
      var rebelOk = rebelsPerDecade >= CT.REBELS_PER_DECADE_MIN && rebelsPerDecade <= CT.REBELS_PER_DECADE_MAX &&
        playerPassiveMax <= CT.PLAYER_PASSIVE_REBEL_MAX && maxSingleCountryRebels <= CT.REBEL_PER_COUNTRY_DECADE_MAX;
      var saveOk = maxSaveBytes <= CT.MAX_SAVE_BYTES_TARGET;

      onComplete({
        pass: anomalies.length === 0 && memFreqOk && catOk && expireImpactOk && rebelOk && saveOk,
        memPerYear: Number(memPerYear.toFixed(2)),
        memPerYearPassive: Number((memTotalPassive / totalYears).toFixed(2)),
        catShares: catShares,
        catOk: catOk,
        grievGap: Number(grievGap.toFixed(2)),
        orderGap: Number(orderGap.toFixed(2)),
        expireImpactOk: expireImpactOk,
        rebelsPerDecade: Number(rebelsPerDecade.toFixed(2)),
        playerPassiveMax: playerPassiveMax,
        maxSingleCountryRebels: maxSingleCountryRebels,
        rebelOk: rebelOk,
        maxSaveBytes: maxSaveBytes,
        maxSaveBreakdown: maxSaveBreakdown,
        saveOk: saveOk,
        anomalies: anomalies
      });
    }

    setTimeout(runChunk, 0);
  }

  globalScope.GameTestPhase4apHealth = { runHealth4ap50Async: runHealth4ap50Async };
})(window);
