/**
 * logic/diplomacy_cards.js
 * D-040 / D-043 外交頁國家資訊卡純邏輯（零 DOM、零真相外洩）：
 * - 排序：鄰國在前，其次盟友、敵國；遠方或不詳的國家收合。
 * - 叛變新國標註「自某國叛出（第 Y 年 Z 月）」並委派 diplomacy_rebel.js 產生得失預覽。
 */
(function (Game) {
  'use strict';

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function trunc(str, maxLen) {
    var s = String(str || '').replace(/\s+/g, '');
    if (s.length <= maxLen) { return s; }
    return s.slice(0, maxLen - 1) + '…';
  }

  function statusLabel(st) {
    var map = { war: '交戰', allied: '盟友', hostile: '敵對', wary: '猜忌', friendly: '親善', unknown: '不詳' };
    return map[st] || '不詳';
  }

  function powerGradeFromCities(cityCount, c2) {
    if (cityCount >= c2.POWER_STRONG_MIN_CITIES) { return '強'; }
    if (cityCount >= c2.POWER_MED_MIN_CITIES) { return '中'; }
    return '弱';
  }

  function buildDiplomacyCardsView(world, state, playerCountryId, B, T, W, EC2) {
    var c2 = EC2 || Game.Exp4app.DEFAULT_CONST;
    var maxReason = c2.DIPLOMACY_REASON_MAX_CHARS || 24;
    var U = Game.War._util;
    var P = Game.War._preview;
    var DR = Game.Exp4app._dipRebel;
    var pairKey = Game.Exp4ap._rel.pairKey;
    Game.Exp4ap._rel.initPerceptionRelations(world, state, playerCountryId);

    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCountryId);
    var nodeOwner = {};
    var ownerInfo = {};
    (pMap.nodes || []).forEach(function (nd) {
      nodeOwner[nd.id] = nd.owner;
      if (!nd.isMajor) { return; }
      if (!ownerInfo[nd.owner]) {
        ownerInfo[nd.owner] = { id: nd.owner, name: nd.ownerName, color: nd.color, cityCount: 0 };
      }
      ownerInfo[nd.owner].cityCount += 1;
    });

    var borderingSet = {};
    (pMap.edges || []).forEach(function (e) {
      var oa = nodeOwner[e.from];
      var ob = nodeOwner[e.to];
      if (oa === playerCountryId && ob && ob !== playerCountryId && ownerInfo[ob]) { borderingSet[ob] = true; }
      if (ob === playerCountryId && oa && oa !== playerCountryId && ownerInfo[oa]) { borderingSet[oa] = true; }
    });

    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var knownAllies = (state.perception && state.perception.knownRelations && state.perception.knownRelations.allyIds) || [];
    var borderingIds = Object.keys(borderingSet).sort(cmpId);

    var relevantSet = {};
    borderingIds.forEach(function (id) { relevantSet[id] = '鄰'; });
    knownAllies.forEach(function (id) {
      if (ownerInfo[id] && id !== playerCountryId) {
        relevantSet[id] = relevantSet[id] ? '鄰/盟' : '盟';
      }
    });
    var relevantIds = Object.keys(relevantSet).sort(cmpId);

    var foreignIds = Object.keys(ownerInfo).filter(function (id) { return id !== playerCountryId; }).sort(cmpId);
    var statusRank = { war: 5, hostile: 4, allied: 3, wary: 2, friendly: 1, unknown: 0 };

    var allCards = foreignIds.map(function (cid) {
      var info = ownerInfo[cid];
      var edge = dEdges[pairKey(playerCountryId, cid)] || null;
      var atWar = Boolean(U.activeWar(state, playerCountryId, cid));
      var allied = Boolean(U.allianceBetween(state, playerCountryId, cid));
      var hasTruce = Boolean(U.activeTruce(state, playerCountryId, cid));
      var isRebel = Boolean(state.dynamicCountries && state.dynamicCountries[cid]);
      var st = atWar ? 'war' : (allied ? 'allied' : (edge ? edge.status : 'unknown'));
      var isBordering = Boolean(borderingSet[cid]);

      var groupOrder = 3;
      var groupLabel = '遠方或不詳';
      if (isBordering) { groupOrder = 0; groupLabel = '鄰國'; }
      else if (st === 'allied') { groupOrder = 1; groupLabel = '盟友'; }
      else if (st === 'war' || st === 'hostile') { groupOrder = 2; groupLabel = '敵國'; }

      var attitudes = relevantIds.filter(function (rid) { return rid !== cid; }).slice(0, 5).map(function (rid) {
        var oe = dEdges[pairKey(cid, rid)] || null;
        return {
          targetId: rid,
          targetName: ownerInfo[rid].name,
          roleToPlayer: relevantSet[rid],
          status: oe ? oe.status : 'unknown',
          statusLabel: oe ? statusLabel(oe.status) : '不詳'
        };
      });

      var rawReason = edge ? edge.recentReason : (atWar ? '兩國交戰中' : (allied ? '現有盟約在身' : '尚無近期交涉'));
      var dynC = isRebel ? state.dynamicCountries[cid] : null;
      var rebelOriginText = null;
      if (dynC) {
        var pName = dynC.parentCountryId ? U.nameOf(world, state, dynC.parentCountryId) : '原宗主';
        rebelOriginText = '自' + pName + '國叛出（第 ' + dynC.foundedYear + ' 年 ' + dynC.foundedMonth + ' 月）';
      }
      var recPreview = null;
      if (isRebel) {
        var rawRec = P.previewStateCommand(world, state, playerCountryId, { type: 'RECOGNIZE_REBEL', targetCountryId: cid }, B, T, W);
        recPreview = DR ? DR.enrichRecognizePreview(rawRec, world, state, playerCountryId, cid, c2) : rawRec;
      }

      var peaceTermsOptions = [];
      if (atWar) {
        [
          { label: '單純停戰', cmd: { type: 'PROPOSE_PEACE', targetCountryId: cid, termType: 'WHITE_PEACE' } },
          { label: '賠款求和', cmd: { type: 'PROPOSE_PEACE', targetCountryId: cid, termType: 'INDEMNITY', direction: 'offer' } },
          { label: '要求賠款', cmd: { type: 'PROPOSE_PEACE', targetCountryId: cid, termType: 'INDEMNITY', direction: 'demand' } },
          { label: '割城求和', cmd: { type: 'PROPOSE_PEACE', targetCountryId: cid, termType: 'CEDE_CITY', direction: 'offer' } },
          { label: '要求割城', cmd: { type: 'PROPOSE_PEACE', targetCountryId: cid, termType: 'CEDE_CITY', direction: 'demand' } }
        ].forEach(function (ps) {
          var pp = P.previewStateCommand(world, state, playerCountryId, ps.cmd, B, T, W);
          peaceTermsOptions.push({ label: ps.label, cmd: ps.cmd, preview: pp });
        });
      }

      return {
        countryId: cid,
        name: info.name,
        color: info.color,
        isBordering: isBordering,
        borderText: isBordering ? '與我國接壤' : '不接壤',
        powerGrade: powerGradeFromCities(info.cityCount, c2),
        perceivedCityCount: info.cityCount,
        relationStatus: st,
        relationLabel: statusLabel(st),
        relationScore: DR ? DR.getRelationScore(state, playerCountryId, cid, c2) : 0,
        recentReason: trunc(rawReason, maxReason),
        atWar: atWar,
        allied: allied,
        hasTruce: hasTruce,
        isRebel: isRebel,
        rebelOriginText: rebelOriginText,
        groupOrder: groupOrder,
        groupLabel: groupLabel,
        attitudesToRelevant: attitudes,
        declareWar: P.previewStateCommand(world, state, playerCountryId, { type: 'DECLARE_WAR', targetCountryId: cid }, B, T, W),
        proposePeace: P.previewStateCommand(world, state, playerCountryId, { type: 'PROPOSE_PEACE', targetCountryId: cid }, B, T, W),
        peaceTermsOptions: peaceTermsOptions,
        proposeAlly: P.previewStateCommand(world, state, playerCountryId, { type: 'PROPOSE_ALLIANCE', targetCountryId: cid }, B, T, W),
        recognizeRebel: recPreview,
        callAllyOptions: (allied && Game.Exp4app && Game.Exp4app._dipCallAlly)
          ? Game.Exp4app._dipCallAlly.buildCallAllyOptionsForCard(world, state, playerCountryId, cid, B, T, W, c2)
          : []
      };
    });

    allCards.sort(function (a, b) {
      if (a.groupOrder !== b.groupOrder) { return a.groupOrder - b.groupOrder; }
      var srA = statusRank[a.relationStatus] || 0;
      var srB = statusRank[b.relationStatus] || 0;
      if (srB !== srA) { return srB - srA; }
      return cmpId(a.countryId, b.countryId);
    });

    var primary = allCards.filter(function (c) { return c.groupOrder < 3; });
    var collapsed = allCards.filter(function (c) { return c.groupOrder === 3; });

    var proposals = (state.war && Array.isArray(state.war.proposals) ? state.war.proposals : [])
      .filter(function (p) { return p.toCountryId === playerCountryId && p.status === 'pending'; })
      .map(function (p) {
        return {
          id: p.id, kind: p.kind,
          fromCountryId: p.fromCountryId, fromName: U.nameOf(world, state, p.fromCountryId),
          enemyCountryId: p.enemyCountryId || null,
          enemyName: p.enemyCountryId ? U.nameOf(world, state, p.enemyCountryId) : null,
          termType: p.termType || null,
          termSummary: p.termSummary || null,
          cedeNodeName: p.cedeNodeName || null,
          indemnityAmount: p.indemnityAmount || 0,
          truceMonths: p.truceMonths || W.TRUCE_DURATION_MONTHS,
          remainingMonths: Math.max(1, (p.expireAbsMonth || state.absMonth) - state.absMonth)
        };
      });

    return {
      primary: primary,
      collapsed: collapsed,
      pendingProposals: proposals,
      totalForeign: allCards.length
    };
  }

  function syncPlayerDiplomacyEdge(state, playerCid, cmd, msg, world) {
    if (!state || !cmd || !Game.Exp4ap || !Game.Exp4ap._rel) { return; }
    var tid = cmd.targetCountryId;
    var y = state.year;
    var m = state.month;
    var when = '第' + y + '年' + m + '月';
    if (cmd.type === 'DECLARE_WAR' && tid) {
      var betray = msg && msg.indexOf('背盟') !== -1;
      Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, tid, 'war', when + (betray ? '背盟宣戰' : '我國宣戰'), y, m);
    } else if (cmd.type === 'PROPOSE_PEACE' && tid && msg && msg.indexOf('簽訂和約') !== -1) {
      Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, tid, 'wary', when + '議和停戰', y, m);
    } else if (cmd.type === 'PROPOSE_ALLIANCE' && tid && msg && msg.indexOf('締結盟約') !== -1) {
      Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, tid, 'allied', when + '締結盟約', y, m);
    } else if (cmd.type === 'RECOGNIZE_REBEL' && tid && Game.Exp4app._dipRebel) {
      Game.Exp4app._dipRebel.applyRecognizeRelationSync(state, playerCid, tid, when, y, m, world);
    } else if (cmd.type === 'CALL_ALLY' && tid && cmd.enemyCountryId && msg) {
      if (msg.indexOf('應援') !== -1) {
        Game.Exp4ap._rel.setDiplomacyEdge(state, tid, cmd.enemyCountryId, 'war', when + '應我約盟宣戰', y, m);
      } else {
        Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, tid, 'allied', when + '婉拒約盟共伐', y, m);
      }
    } else if (cmd.type === 'RESPOND_PROPOSAL' && msg) {
      var pr = (state.war && state.war.proposals || []).filter(function (p) { return p.id === cmd.proposalId; })[0];
      if (pr) {
        if (pr.kind === 'ALLIANCE' && cmd.accept) {
          Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, pr.fromCountryId, 'allied', when + '答應結盟', y, m);
        } else if (pr.kind === 'CALL_ALLY' && cmd.accept && pr.enemyCountryId) {
          Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, pr.enemyCountryId, 'war', when + '馳援盟友宣戰', y, m);
        } else if (pr.kind === 'PEACE' && cmd.accept) {
          Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, pr.fromCountryId, 'wary', when + '議和停戰', y, m);
        } else if (pr.kind === 'CALL_ALLY' && !cmd.accept) {
          Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, pr.fromCountryId, 'wary', when + '婉拒盟友求援', y, m);
        }
      }
    }
  }

  Game.Exp4app._dipCards = {
    buildDiplomacyCardsView: buildDiplomacyCardsView,
    syncPlayerDiplomacyEdge: syncPlayerDiplomacyEdge,
    getRelationScore: function (s, a, b, c2) { return Game.Exp4app._dipRebel.getRelationScore(s, a, b, c2); },
    computeRecognizeRebelEffects: function (w, s, p, r, c2) { return Game.Exp4app._dipRebel.computeRecognizeRebelEffects(w, s, p, r, c2); },
    enrichRecognizePreview: function (pr, w, s, p, r, c2) { return Game.Exp4app._dipRebel.enrichRecognizePreview(pr, w, s, p, r, c2); }
  };
})(window.Game);
