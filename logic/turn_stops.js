/**
 * logic/turn_stops.js
 * 從 turn_triggers.js 拆出：快轉停下條件判定（含第二階段 (a)~(e)、第三階段朝廷與 4A 戰爭／外交／命令停下）。
 * 僅引用已抵達玩家之情報，絕不洩漏未抵達真相；嚴禁非決定性來源與 DOM。
 */
(function (Game) {
  'use strict';

  function evaluateStopConditions(params, T) {
    var ET = T.EVENT_TYPES;
    var SC = T.STOP_REASON_CODES;
    var playerCountryId = params.playerCountryId;
    var arrivedIntel = params.arrivedIntel || [];
    var arrivedTruthEvents = params.arrivedTruthEvents || [];
    var monthEvents = params.monthEvents || [];
    var allPendingTriggers = params.allPendingTriggers || [];
    var newTriggersThisMonth = params.newTriggersThisMonth || [];
    var knownRelations = params.knownRelationsBeforeArrival || { allyIds: [], enemyIds: [] };
    var consecutiveMonths = params.consecutiveMonths || 0;
    var isFastForward = Boolean(params.isFastForward);

    var intelByEventId = {};
    var i;
    for (i = 0; i < arrivedIntel.length; i += 1) { intelByEventId[arrivedIntel[i].eventId] = arrivedIntel[i]; }
    var reasons = [];

    // 4A：玩家亡國當月立即停下（裁定 6；若前月已亡國則不於無頭續跑重複洗版）
    if (params.warStep && params.warStep.playerFallen) {
      if (!params.wasAlreadyFallen) {
        reasons.push({ code: SC.PLAYER_FALLEN, label: '社稷傾覆（流亡與復國轉折將於第六階段實作），只能檢視或重開。', eventId: null });
      }
      return reasons;
    }

    // (a) 當月抵達玩家的情報中，有嚴重度 >= STOP_SEVERITY 的事件
    for (i = 0; i < arrivedTruthEvents.length; i += 1) {
      var evA = arrivedTruthEvents[i];
      if (evA.severity >= T.STOP_SEVERITY) {
        var intelA = intelByEventId[evA.id];
        reasons.push({ code: SC.SEVERE_INTEL, label: '重大情報抵達：' + (intelA ? intelA.summary : '天下發生重大事件。'), eventId: evA.id });
      }
    }

    // (b) 本國事件或新糧荒
    var seenPlayerEv = {};
    for (i = 0; i < arrivedTruthEvents.length; i += 1) {
      var evB = arrivedTruthEvents[i];
      if (evB.countryId === playerCountryId || evB.secondaryCountryId === playerCountryId) {
        seenPlayerEv[evB.id] = true;
        var intelB = intelByEventId[evB.id];
        var bCode = SC.PLAYER_EVENT_OR_FAMINE;
        if (evB.type === ET.WAR_DECLARED && evB.secondaryCountryId === playerCountryId) { bCode = SC.WAR_DECLARED_ON_PLAYER; }
        else if (evB.type === ET.CITY_CAPTURED) { bCode = SC.PLAYER_CITY_CHANGED; }
        reasons.push({ code: bCode, label: '本國事件：' + (intelB ? intelB.summary : '本國出現新情勢。'), eventId: evB.id });
      }
    }
    for (i = 0; i < monthEvents.length; i += 1) {
      var evFam = monthEvents[i];
      if (evFam.type === ET.FAMINE && evFam.countryId === playerCountryId && !seenPlayerEv[evFam.id]) {
        seenPlayerEv[evFam.id] = true;
        var intelFam = intelByEventId[evFam.id];
        reasons.push({ code: SC.PLAYER_EVENT_OR_FAMINE, label: '本國發生糧荒：' + (intelFam ? intelFam.summary : '本國存糧跌破警戒線。'), eventId: evFam.id });
      }
    }

    // (c) 本國盟約到期
    for (i = 0; i < arrivedTruthEvents.length; i += 1) {
      var evC = arrivedTruthEvents[i];
      if (evC.type === ET.ALLIANCE_EXPIRED && (evC.countryId === playerCountryId || evC.secondaryCountryId === playerCountryId)) {
        var intelC = intelByEventId[evC.id];
        reasons.push({ code: SC.PLAYER_ALLIANCE_EXPIRED, label: '本國盟約到期：' + (intelC ? intelC.summary : '本國一項盟約已期滿失效。'), eventId: evC.id });
      }
    }

    // (d) 相關勢力重決觸發（僅限本國當月或對應情報本月抵達，掃描最近視窗防 O(M²)）
    var relevantMap = {};
    relevantMap[playerCountryId] = '本國';
    for (i = 0; i < (knownRelations.allyIds || []).length; i += 1) { relevantMap[knownRelations.allyIds[i]] = '盟國'; }
    for (i = 0; i < (knownRelations.enemyIds || []).length; i += 1) {
      if (!relevantMap[knownRelations.enemyIds[i]]) { relevantMap[knownRelations.enemyIds[i]] = '敵國'; }
    }
    var newTriggerKeys = {};
    for (i = 0; i < newTriggersThisMonth.length; i += 1) {
      var nt = newTriggersThisMonth[i];
      newTriggerKeys[nt.countryId + '|' + nt.triggerType + '|' + nt.eventId] = true;
    }
    var seenD = {};
    var startIdx = Math.max(0, allPendingTriggers.length - 120);
    for (i = startIdx; i < allPendingTriggers.length; i += 1) {
      var tr = allPendingTriggers[i];
      var relRole = relevantMap[tr.countryId];
      if (!relRole) { continue; }
      var arrivedIntelObj = intelByEventId[tr.eventId] || null;
      var tKey = tr.countryId + '|' + tr.triggerType + '|' + tr.eventId;
      var isOwnThisMonth = (tr.countryId === playerCountryId) && Boolean(newTriggerKeys[tKey]);
      if (!isOwnThisMonth && !arrivedIntelObj) { continue; }
      if (seenD[tKey]) { continue; }
      seenD[tKey] = true;
      reasons.push({
        code: SC.RELEVANT_REDECISION_TRIGGER,
        label: '相關勢力（' + relRole + '）決策觸發：' + (arrivedIntelObj ? arrivedIntelObj.summary : '本國出現重大變故。'),
        eventId: tr.eventId
      });
    }

    // 第三階段朝廷停下條件
    var courtStep = params.courtStep || null;
    if (courtStep) {
      var cEvents = courtStep.courtEvents || [];
      for (i = 0; i < cEvents.length; i += 1) {
        var cev = cEvents[i];
        if (cev.countryId === playerCountryId && cev.type === ET.RULER_DEATH) {
          reasons.push({ code: SC.PLAYER_RULER_DEATH, label: '本國君主辭世，已由繼位者嗣位。', eventId: cev.id });
        } else if (cev.countryId === playerCountryId && cev.type === ET.REBELLION) {
          reasons.push({ code: SC.PLAYER_REBELLION, label: '本國爆發叛變／逼宮：' + (cev.publicSummaryData.rebelName || '權臣') + '生變！', eventId: cev.id });
        }
      }
      (courtStep.completedInvestigations || []).forEach(function (inv) {
        if (inv.countryId === playerCountryId) {
          reasons.push({ code: SC.COURT_INVESTIGATION_DONE, label: '大臣調查結案：' + inv.targetName + '之查核報告已呈上。', eventId: inv.invId });
        }
      });
      (courtStep.playerWarningMinisters || []).forEach(function (wm) {
        reasons.push({ code: SC.COURT_SIGN_WARNING, label: wm.ministerName + '異動跡象已多。', eventId: wm.ministerId });
      });
    }

    // 第四階段 A 與 D-034 停下條件
    var warStep = params.warStep || null;
    if (warStep) {
      (warStep.enemyEnteredPlayer || []).forEach(function (e) {
        reasons.push({ code: SC.ENEMY_ENTERED_PLAYER_NODE, label: '敵軍侵入本國城邑！', eventId: e.armyId });
      });
      (warStep.playerBattleReports || []).forEach(function (rep) {
        if (rep.shownToPlayer) {
          reasons.push({ code: SC.PLAYER_ARMY_BATTLE_REPORT, label: '前線戰報抵達：' + rep.summary, eventId: rep.reportId });
        }
      });
      (warStep.pendingPlayerCalls || []).forEach(function (pr) {
        reasons.push({ code: SC.ALLY_CALL_TO_ARMS, label: '盟友遣使求援，請至外交選單回應。', eventId: pr.id });
      });
      (warStep.pendingPlayerPeaceProposals || []).forEach(function (pr) {
        reasons.push({
          code: SC.PEACE_PROPOSAL_RECEIVED,
          label: '敵國遣使求和（' + (pr.termSummary || '單純停戰') + '），請至外交選單接受或拒絕。',
          eventId: pr.id
        });
      });
      (warStep.expiredPlayerTruces || []).forEach(function (tr) {
        reasons.push({ code: SC.TRUCE_EXPIRED, label: '本國一項停戰和約已期滿。', eventId: tr.id });
      });
      (warStep.completedCmds || []).forEach(function (cc) {
        reasons.push({ code: SC.CMD_EFFECT_OR_FAIL, label: '政令進展：' + cc.reason, eventId: cc.nodeId || null });
      });
      (warStep.playerSiegeAlerts || []).forEach(function (sa) {
        reasons.push({
          code: SC.PLAYER_SIEGE_HEAVY_LOSS,
          label: '攻城折損過半：' + sa.generalName + '部圍攻' + sa.nodeName + '餘 ' + sa.troops + '／出發 ' + sa.initialTroops + ' 人，請決斷撤留。',
          eventId: sa.armyId
        });
      });
    }

    // 4A+：本月有新奏章上呈時停下快轉（D-037、裁定 6）
    var memStep = params.memStep || null;
    if (memStep && Array.isArray(memStep.newMemorials) && memStep.newMemorials.length > 0) {
      memStep.newMemorials.forEach(function (nm) {
        reasons.push({ code: SC.NEW_MEMORIAL, label: '新奏章上呈：' + nm.proposerTitle + nm.proposerName + '「' + nm.title + '」', eventId: nm.id });
      });
    }

    // 4B-1.5 B-5b：同一支來犯敵軍首次斥候急報抵達時停下快轉一次（不重複停）
    var scoutAlerts = params.newScoutWarnings || [];
    for (i = 0; i < scoutAlerts.length; i += 1) {
      reasons.push({ code: SC.SCOUT_INCOMING_WARNING, label: scoutAlerts[i].summary, eventId: scoutAlerts[i].reportId });
    }

    // 4B-4：邊境屯兵預警（每次屯兵只停一次）、勒索使者、談判輪到玩家回話
    var pStep = (warStep && warStep.pressureStep) ? warStep.pressureStep : null;
    if (pStep) {
      (pStep.newMassingWarnings || []).forEach(function (mw) {
        reasons.push({ code: SC.THREAT_MASSING, label: mw.summary, eventId: mw.warningId });
      });
      (pStep.newUltimatums || []).forEach(function (ul) {
        reasons.push({ code: SC.ULTIMATUM_RECEIVED, label: ul.fromName + '國遣使勒索（' + ul.termSummary + '），請即刻決斷。', eventId: ul.id });
      });
    }
    if (params.negotiationWaiting) {
      reasons.push({ code: SC.NEGOTIATION_TURN, label: '談判尚在進行中，輪到我方回話。', eventId: params.negotiationId || null });
    }

    // 4B-5：諸侯會盟邀請／開議與廷議合併停下
    var sumStep = (warStep && warStep.summitStep) ? warStep.summitStep : null;
    if (sumStep) {
      if (sumStep.invited) {
        reasons.push({ code: SC.SUMMIT_INVITE, label: sumStep.convenerName + '國發檄召會諸侯，請決議赴會或辭卻。', eventId: sumStep.inviteId });
      }
      if (sumStep.sessionStarted) {
        reasons.push({ code: SC.SUMMIT_SESSION, label: '諸侯會盟正式登壇開議，請進行三議程表決。', eventId: sumStep.sessionId });
      }
    }
    var debStep = (warStep && warStep.debateStep) ? warStep.debateStep : null;
    if (debStep && debStep.debateOpened) {
      reasons.push({ code: SC.COURT_DEBATE, label: '朝堂廷議：' + debStep.title + '，請君上聽議拍板。', eventId: debStep.debateId });
    }

    // (e) 快轉滿月停下
    if (isFastForward && consecutiveMonths >= T.FAST_FORWARD_MAX_MONTHS) {
      reasons.push({ code: SC.MAX_MONTHS_REACHED, label: '已連續快轉滿 ' + T.FAST_FORWARD_MAX_MONTHS + ' 個月，自動停下回報。', eventId: null });
    }
    return reasons;
  }

  Game.Turn._stops = { evaluateStopConditions: evaluateStopConditions };
})(window.Game);
