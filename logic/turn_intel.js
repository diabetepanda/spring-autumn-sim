/**
 * logic/turn_intel.js
 * 玩家認知存放區、情報抵達派送與敘事摘要生成（D-023：敘事一律由結構化資料生成）。
 * 嚴格遵守真相隔離：所有產出物件不含任何 TRUTH_ONLY_FIELD_KEYS（含 severity、foodStock 等）與精確數字。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    if (a < b) {
      return -1;
    }
    if (a > b) {
      return 1;
    }
    return 0;
  }

  /**
   * 依剩餘口糧月數回傳描述性糧倉等級與文字（絕不輸出精確數字）
   */
  function classifyFoodStatus(foodStock, population, B, T) {
    var consume = population * B.FOOD_PER_CAPITA;
    var months = consume > 0 ? foodStock / consume : 0;
    var th = T.FOOD_STATUS_MONTHS;
    var code;
    if (foodStock <= 0 || months <= 0) {
      code = 'EMPTY';
    } else if (months < th.CRITICAL) {
      code = 'CRITICAL';
    } else if (months < th.TIGHT) {
      code = 'TIGHT';
    } else if (months < th.STABLE) {
      code = 'STABLE';
    } else {
      code = 'ABUNDANT';
    }
    return {
      code: code,
      text: T.FOOD_STATUS_TEXTS[code] || T.FOOD_STATUS_TEXTS.STABLE
    };
  }

  function renderIntelSummary(pub, T) {
    return Game.Turn._intelText.renderIntelSummary(pub, T);
  }

  /**
   * 建立開局玩家認知存放區：
   * - 公開關係（盟國／敵國）嚴格讀取 world.public，絕不讀 truth。
   * - 本國參與的盟約從開局起即知道期限（自己簽的約自己知道）；他國盟約期限未知，須等傳報。
   * - 他國糧倉快照開局為 UNKNOWN，日後僅依已抵達情報更新（不得每月從真相同步）。
   */
  function initPlayerPerception(world, playerCountryId, alliances, B, T) {
    var majorIds = Object.keys(world.public.countries).sort(compareIds);
    var playerPub = world.public.countries[playerCountryId];
    var playerTruth = world.truth.countries[playerCountryId];
    var startAsOf = { year: 1, month: B.START_MONTH };

    var allyIds = [];
    var enemyIds = [];
    var pubRels = (playerPub && Array.isArray(playerPub.relations)) ? playerPub.relations : [];
    var i;
    for (i = 0; i < pubRels.length; i += 1) {
      var pr = pubRels[i];
      if (pr.type === 'alliance' && allyIds.indexOf(pr.targetId) === -1) {
        allyIds.push(pr.targetId);
      }
      if ((pr.type === 'hostile' || pr.type === 'feud') && enemyIds.indexOf(pr.targetId) === -1) {
        enemyIds.push(pr.targetId);
      }
    }
    allyIds.sort(compareIds);
    enemyIds.sort(compareIds);

    var playerKnownAlliances = [];
    for (i = 0; i < alliances.length; i += 1) {
      var al = alliances[i];
      if (al.countryA === playerCountryId || al.countryB === playerCountryId) {
        var partnerId = al.countryA === playerCountryId ? al.countryB : al.countryA;
        var partnerPub = world.public.countries[partnerId];
        playerKnownAlliances.push({
          allianceId: al.id,
          targetId: partnerId,
          targetName: partnerPub ? partnerPub.name : partnerId,
          expireYear: al.expireYear,
          expireMonth: al.expireMonth,
          expireAbsMonth: al.expireAbsMonth,
          active: Boolean(al.active),
          source: T.INTEL_SOURCES.DISPATCH,
          asOf: { year: 1, month: B.START_MONTH }
        });
      }
    }

    var snapshots = {};
    var playerFood = classifyFoodStatus(playerTruth.foodStock, playerTruth.population, B, T);
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      if (cid === playerCountryId) {
        snapshots[cid] = {
          countryId: cid,
          source: T.INTEL_SOURCES.DISPATCH,
          asOf: { year: startAsOf.year, month: startAsOf.month },
          foodStatusCode: playerFood.code,
          foodStatusText: playerFood.text,
          knownAlliances: playerKnownAlliances
        };
      } else {
        snapshots[cid] = {
          countryId: cid,
          source: T.INTEL_SOURCES.DISPATCH,
          asOf: { year: startAsOf.year, month: startAsOf.month },
          foodStatusCode: 'UNKNOWN',
          foodStatusText: T.FOOD_STATUS_TEXTS.UNKNOWN,
          knownAlliances: []
        };
      }
    }

    var perceivedNodeOwners = {};
    var perceivedNodeTypes = {};
    for (i = 0; i < world.map.nodes.length; i += 1) {
      perceivedNodeOwners[world.map.nodes[i].id] = world.map.nodes[i].owner;
      perceivedNodeTypes[world.map.nodes[i].id] = world.map.nodes[i].type;
    }

    return {
      intel: [],
      knownRelations: {
        allyIds: allyIds,
        enemyIds: enemyIds
      },
      countrySnapshots: snapshots,
      perceivedNodeOwners: perceivedNodeOwners,
      perceivedNodeTypes: perceivedNodeTypes
    };
  }

  /**
   * 派送於 settledAbsMonth 抵達玩家認知之情報，並更新對應快照
   */
  function deliverArrivingIntel(state, world, playerCountryId, settledYear, settledMonth, settledAbsMonth, B, T) {
    var Cal = Game.Turn._calendar;
    var ET = T.EVENT_TYPES;
    var arrivedIntel = [];
    var arrivedTruthEvents = [];
    var i;

    // 4A 加速：truthEvents 依 absMonth 遞增且延遲 <= INTEL_MAX_DELAY，僅掃描尾部可能抵達之視窗
    var minAbs = settledAbsMonth - T.INTEL_MAX_DELAY;
    var startI = state.truthEvents.length - 1;
    while (startI > 0 && state.truthEvents[startI - 1].absMonth >= minAbs) { startI -= 1; }
    if (startI < 0) { startI = 0; }

    for (i = startI; i < state.truthEvents.length; i += 1) {
      var ev = state.truthEvents[i];
      if (ev.arriveAbsMonth !== settledAbsMonth) {
        continue;
      }
      var pub = ev.publicSummaryData;
      var entry = {
        intelId: 'I_' + ev.id,
        eventId: ev.id,
        eventType: pub.eventType,
        source: T.INTEL_SOURCES.DISPATCH,
        asOf: { year: pub.year, month: pub.month },
        arrivedAt: { year: settledYear, month: settledMonth },
        countryId: pub.countryId,
        countryName: pub.countryName,
        secondaryCountryId: pub.secondaryCountryId || null,
        secondaryCountryName: pub.secondaryCountryName || null,
        nodeId: pub.nodeId || null,
        nodeName: pub.nodeName || null,
        levelLabel: pub.levelLabel,
        summary: renderIntelSummary(pub, T)
      };

      state.perception.intel.push(entry);
      arrivedIntel.push(entry);
      arrivedTruthEvents.push(ev);

      // 更新他國快照：僅限已抵達情報，asOf 等於該情報 asOf，絕不每月從真相同步
      if (ev.countryId !== playerCountryId && state.perception.countrySnapshots[ev.countryId]) {
        var fSnap = state.perception.countrySnapshots[ev.countryId];
        var snapAbs = Cal.toAbsMonth(fSnap.asOf.year, fSnap.asOf.month, B);
        if (ev.absMonth >= snapAbs) {
          fSnap.asOf = { year: pub.year, month: pub.month };
          fSnap.source = T.INTEL_SOURCES.DISPATCH;
          if (pub.foodStatusHint && T.FOOD_STATUS_TEXTS[pub.foodStatusHint]) {
            fSnap.foodStatusCode = pub.foodStatusHint;
            fSnap.foodStatusText = T.FOOD_STATUS_TEXTS[pub.foodStatusHint];
          }
        }
      }

      // 盟約到期情報抵達時，更新玩家認知中的盟約狀態與已知盟國名單
      if (ev.type === ET.ALLIANCE_EXPIRED) {
        if (ev.countryId === playerCountryId || ev.secondaryCountryId === playerCountryId) {
          var partnerId = ev.countryId === playerCountryId ? ev.secondaryCountryId : ev.countryId;
          var pSnap = state.perception.countrySnapshots[playerCountryId];
          if (pSnap && Array.isArray(pSnap.knownAlliances)) {
            var k;
            for (k = 0; k < pSnap.knownAlliances.length; k += 1) {
              var ka = pSnap.knownAlliances[k];
              if (ka.targetId === partnerId && ka.expireAbsMonth === ev.absMonth) {
                ka.active = false;
                ka.asOf = { year: pub.year, month: pub.month };
              }
            }
          }
          var allyIdx = state.perception.knownRelations.allyIds.indexOf(partnerId);
          if (allyIdx !== -1) {
            state.perception.knownRelations.allyIds.splice(allyIdx, 1);
          }
        }
      }

      // 叛變割據情報抵達時，若涉及玩家本國則將新國列入已知敵國
      if (ev.type === ET.REBELLION && ev.countryId === playerCountryId && ev.secondaryCountryId) {
        if (state.perception.knownRelations.enemyIds.indexOf(ev.secondaryCountryId) === -1) {
          state.perception.knownRelations.enemyIds.push(ev.secondaryCountryId);
          state.perception.knownRelations.enemyIds.sort(compareIds);
        }
      }

      // 4A：城陷傳報抵達時更新玩家認知版地圖節點歸屬與遷都（本國相關延遲為 0 即時反映）
      if (ev.type === ET.CITY_CAPTURED && pub.nodeId && pub.attackerId && state.perception.perceivedNodeOwners) {
        state.perception.perceivedNodeOwners[pub.nodeId] = pub.attackerId;
        if (pub.wasCapital && state.perception.perceivedNodeTypes) {
          state.perception.perceivedNodeTypes[pub.nodeId] = '邑';
        }
        if (pub.relocatedCapitalId && state.perception.perceivedNodeTypes) {
          state.perception.perceivedNodeTypes[pub.relocatedCapitalId] = '都';
        }
      }
      if (ev.type === ET.WAR_DECLARED && (ev.countryId === playerCountryId || ev.secondaryCountryId === playerCountryId)) {
        var foeId = ev.countryId === playerCountryId ? ev.secondaryCountryId : ev.countryId;
        if (foeId && state.perception.knownRelations.enemyIds.indexOf(foeId) === -1) {
          state.perception.knownRelations.enemyIds.push(foeId);
          state.perception.knownRelations.enemyIds.sort(compareIds);
        }
        var bIdx = state.perception.knownRelations.allyIds.indexOf(foeId);
        if (bIdx !== -1) { state.perception.knownRelations.allyIds.splice(bIdx, 1); }
      }
      if (ev.type === ET.ALLIANCE_FORMED && (ev.countryId === playerCountryId || ev.secondaryCountryId === playerCountryId)) {
        var newAlly = ev.countryId === playerCountryId ? ev.secondaryCountryId : ev.countryId;
        if (newAlly && state.perception.knownRelations.allyIds.indexOf(newAlly) === -1) {
          state.perception.knownRelations.allyIds.push(newAlly);
          state.perception.knownRelations.allyIds.sort(compareIds);
        }
      }
    }

    // 傳報抵達後事後驗證大臣奏報並更新戰績（D-027）
    if (state.court && Game.Court && Game.Court._reports) {
      Game.Court._reports.verifyReportsOnDispatch(
        state, playerCountryId, arrivedTruthEvents, settledAbsMonth, Game.Court.DEFAULT_CONST
      );
    }
    // 4A+：僅依已抵達情報更新列國認知關係圖（D-036）
    if (Game.Exp4ap && Game.Exp4ap._rel) {
      Game.Exp4ap._rel.syncDiplomacyFromIntel(state, world, playerCountryId, arrivedIntel);
    }

    // 本國糧倉快照每月更新為當月描述性狀態（無精確數字）
    var playerDyn = state.countries[playerCountryId];
    var playerSnap = state.perception.countrySnapshots[playerCountryId];
    if (playerDyn && playerSnap) {
      var foodDesc = classifyFoodStatus(playerDyn.foodStock, playerDyn.population, B, T);
      playerSnap.asOf = { year: settledYear, month: settledMonth };
      playerSnap.source = T.INTEL_SOURCES.DISPATCH;
      playerSnap.foodStatusCode = foodDesc.code;
      playerSnap.foodStatusText = foodDesc.text;
    }

    return {
      arrivedIntel: arrivedIntel,
      arrivedTruthEvents: arrivedTruthEvents
    };
  }

  Game.Turn._intel = {
    classifyFoodStatus: classifyFoodStatus,
    renderIntelSummary: renderIntelSummary,
    initPlayerPerception: initPlayerPerception,
    deliverArrivingIntel: deliverArrivingIntel
  };
})(window.Game);
