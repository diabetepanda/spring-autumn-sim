/**
 * logic/court_ai.js
 * 1. AI 國朝廷簡易規則引擎（第三階段不呼叫 AI，依規則安撫不滿或削弱高壓權臣）。
 * 2. 第三階段單月朝廷總調度器 stepCourtsMonth（供 turn_engine.js 單行呼叫，保持 turn_engine 精簡）。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function clampInt(val, minV, maxV) {
    var n = Math.round(val);
    if (n < minV) { return minV; }
    if (n > maxV) { return maxV; }
    return n;
  }

  function runAiCourtRulesMonth(state, playerCountryId, rng, CT) {
    var cids = Object.keys(state.court.countries).sort(compareIds);
    var i;
    for (i = 0; i < cids.length; i += 1) {
      var cid = cids[i];
      if (cid === playerCountryId) { continue; }
      if (state.countries[cid] && state.countries[cid].eliminated) { continue; }
      var courtC = state.court.countries[cid];
      if (!courtC || courtC.ruler.isPuppet) { continue; }
      var cRng = rng.fork('aicourt:' + cid);
      if (!cRng.bool(CT.AI_ACTION_PROB)) { continue; }

      var actives = courtC.ministers.filter(function (m) { return m.status === 'active'; });
      if (actives.length === 0) { continue; }

      // 規則 1：有高壓權臣時嘗試削權，否則安撫高不滿忠臣
      var dangerous = actives.filter(function (m) {
        return m.rebelPressure >= CT.AI_STRIP_PRESSURE_MIN && m.troopShare >= 15;
      });
      if (dangerous.length > 0) {
        var target = dangerous[0];
        target.troopShare = clampInt(target.troopShare + CT.CMD_STRIP_TROOPS_DELTA, 0, 100);
        target.grievance = clampInt(target.grievance + CT.CMD_STRIP_GRIEVANCE, 0, 100);
        target.loyalty = clampInt(target.loyalty + CT.CMD_STRIP_LOYALTY, 0, 100);
      } else {
        var unhappy = actives.filter(function (m) { return m.grievance >= CT.AI_REWARD_GRIEVANCE_MIN; });
        if (unhappy.length > 0) {
          var u = unhappy[0];
          var aiLoy = typeof CT.AI_REWARD_GIFT_LOYALTY === 'number' ? CT.AI_REWARD_GIFT_LOYALTY : CT.CMD_REWARD_GIFT_LOYALTY;
          var aiGrv = typeof CT.AI_REWARD_GIFT_GRIEVANCE === 'number' ? CT.AI_REWARD_GIFT_GRIEVANCE : CT.CMD_REWARD_GIFT_GRIEVANCE;
          u.loyalty = clampInt(u.loyalty + aiLoy, 0, 100);
          u.grievance = clampInt(u.grievance + aiGrv, 0, 100);
        }
      }
    }
  }

  /**
   * 決定性修剪超過 COURT_HISTORY_KEEP_MONTHS 的朝廷歷史（不影響任何遊戲結果與 D-026 判定）
   */
  function pruneCourtHistory(state, settledAbsMonth, CT) {
    var keep = CT.COURT_HISTORY_KEEP_MONTHS;
    var cutoff = settledAbsMonth - keep;
    if (cutoff <= 0) { return; }

    // 1. 玩家徵兆清單只保留最近 keep 個月（D-026 由 minister.signLedger 永久追蹤）
    state.court.signs = state.court.signs.filter(function (sg) {
      return sg.absMonth >= cutoff;
    });

    // 2. 已驗證奏報只保留最近 keep 個月（戰績已永久累計於 minister.reportStats）
    state.court.reports = state.court.reports.filter(function (r) {
      return r.verifyStatus === 'unverified' || r.reportedAbsMonth >= cutoff;
    });

    // 3. 進言只保留最近 keep 個月
    state.court.advices = state.court.advices.filter(function (a) {
      return a.absMonth >= cutoff;
    });

    // 4. 已結案調查只保留最近 keep 個月；非待審候選人（已錄用／婉拒／逾期）即時清理（統計已存 talentStats）
    state.court.investigations = state.court.investigations.filter(function (inv) {
      return inv.status === 'active' || inv.completeAbsMonth >= cutoff;
    });
    state.court.candidates = state.court.candidates.filter(function (c) {
      return c.status === 'pending';
    });

    // 5. 已死亡／罷免／叛變之離任大臣，超過 keep 個月即移除細節並清除殘留 ties 鍵
    var cids = Object.keys(state.court.countries);
    var i;
    for (i = 0; i < cids.length; i += 1) {
      var cc = state.court.countries[cids[i]];
      var removedIds = {};
      var kept = [];
      var j;
      for (j = 0; j < cc.ministers.length; j += 1) {
        var m = cc.ministers[j];
        if (m.status !== 'active' && m.endedAtAbsMonth !== null && m.endedAtAbsMonth < cutoff) {
          removedIds[m.id] = true;
        } else {
          kept.push(m);
        }
      }
      if (Object.keys(removedIds).length > 0) {
        cc.ministers = kept;
        for (j = 0; j < kept.length; j += 1) {
          var tks = Object.keys(kept[j].ties || {});
          var k;
          for (k = 0; k < tks.length; k += 1) {
            if (removedIds[tks[k]]) { delete kept[j].ties[tks[k]]; }
          }
        }
      }
    }
  }

  /**
   * 單月朝廷完整結算流程（於 D-007 糧食人口與早期事件之後呼叫）
   */
  function stepCourtsMonth(params) {
    var state = params.state;
    var world = params.world;
    var playerCountryId = params.playerCountryId;
    var settledYear = params.settledYear;
    var settledMonth = params.settledMonth;
    var settledAbsMonth = params.settledAbsMonth;
    var travelCache = params.travelCache;
    var seqRef = params.seqRef;
    var monthRng = params.monthRng;
    var baseMonthEvents = params.baseMonthEvents;
    var B = params.B;
    var T = params.T;
    var CT = params.CT;
    var suppressRandom = Boolean(params.suppressRandom);

    var Succ = Game.Court._succession;
    var Rebel = Game.Court._rebel;
    var Cmd = Game.Court._commands;
    var Rep = Game.Court._reports;

    // 1. 年齡、自然死亡與繼承
    var succRes = Succ.stepSuccessionMonth(
      state, world, settledYear, settledMonth, settledAbsMonth,
      playerCountryId, travelCache, seqRef, monthRng.fork('succ'), B, T, CT, suppressRandom
    );

    // 2. 調查進度結算
    var completedInvestigations = Cmd.stepInvestigationsMonth(
      state, world, settledYear, settledMonth, settledAbsMonth, monthRng.fork('inv'), CT
    );

    // 3. 招募人才池（年）與毛遂自薦（季）
    Cmd.stepRecruitmentMonth(
      state, world, playerCountryId, settledYear, settledMonth, settledAbsMonth, CT, suppressRandom
    );

    // 4. 更新壓力 P 與 8 項徵兆（並偵測本國剛達 REBEL_MIN_SIGNS 的預警大臣）
    var warningMinisters = Rebel.updatePressuresAndSigns(
      state, world, settledYear, settledMonth, settledAbsMonth,
      playerCountryId, travelCache, monthRng.fork('signs'), B, T, CT, suppressRandom
    );

    // 5. 叛變判定（割據獨立或宮廷政變／玩家逼宮）
    var allSoFar = baseMonthEvents.concat(succRes.deathEvents);
    var rebelEvents = Rebel.evaluateRebellionsMonth(
      state, world, allSoFar, succRes.opportunitiesByCountry,
      settledYear, settledMonth, settledAbsMonth,
      playerCountryId, travelCache, seqRef, monthRng.fork('rebel'), B, T, CT, suppressRandom
    );

    var courtEvents = succRes.deathEvents.concat(rebelEvents);

    // 6. 玩家國大臣先期奏報與進言（suppressRandom 時跳過以保測試 13/17 乾淨）
    if (!suppressRandom) {
      Rep.generatePlayerReports(
        state, world, playerCountryId, allSoFar.concat(rebelEvents),
        settledYear, settledMonth, settledAbsMonth, monthRng.fork('rep'), B, T, CT
      );
      Rep.generatePlayerAdvices(
        state, world, playerCountryId, settledYear, settledMonth, settledAbsMonth,
        monthRng.fork('adv'), CT
      );
      runAiCourtRulesMonth(state, playerCountryId, monthRng.fork('aicourt'), CT);
    }

    pruneCourtHistory(state, settledAbsMonth, CT);

    return {
      courtEvents: courtEvents,
      completedInvestigations: completedInvestigations,
      playerWarningMinisters: warningMinisters
    };
  }

  Game.Court.stepCourtsMonth = stepCourtsMonth;
})(window.Game);
