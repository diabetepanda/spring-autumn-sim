/**
 * logic/relations_graph.js
 * D-036 朝廷認知關係與列國認知關係維護及 SVG 圖資料產生器（純邏輯、零 DOM、零真相外洩）。
 * - 朝廷關係圖：僅畫玩家認知關係（開局同宗＋奏章衝突＋S_FACTION＋進言／暗訪傳聞可信度），絕不直讀 m.ties。
 * - 列國關係圖：本國即時更新，他國之間嚴守 getPerceivedMap 延遲規則（開局 world.public＋已抵達 perception.intel），無情報標「不詳」。
 */
(function (Game) {
  'use strict';

  function pairKey(a, b) {
    return a < b ? (a + '|' + b) : (b + '|' + a);
  }

  function confRank(conf) {
    if (conf === 'confirmed') { return 3; }
    if (conf === 'rumor_high') { return 2; }
    return 1;
  }

  function confLabel(conf) {
    if (conf === 'confirmed') { return '已證實'; }
    if (conf === 'rumor_high') { return '傳聞・可信度高'; }
    return '傳聞・可信度低';
  }

  function statusLabel(st) {
    var map = { war: '交戰', allied: '同盟', hostile: '敵對', wary: '猜忌', friendly: '親善', unknown: '不詳' };
    return map[st] || '不詳';
  }

  function initPerceptionRelations(world, state, playerCountryId) {
    if (!state || !state.perception) { return; }
    if (!state.perception.courtRelations || typeof state.perception.courtRelations !== 'object') {
      state.perception.courtRelations = {};
      var cc = state.court && state.court.countries ? state.court.countries[playerCountryId] : null;
      if (cc && Array.isArray(cc.ministers)) {
        var i, j;
        for (i = 0; i < cc.ministers.length; i += 1) {
          for (j = i + 1; j < cc.ministers.length; j += 1) {
            var a = cc.ministers[i];
            var b = cc.ministers[j];
            if (a.clanId && a.clanId === b.clanId) {
              var k = pairKey(a.id, b.id);
              state.perception.courtRelations[k] = {
                fromId: a.id < b.id ? a.id : b.id,
                toId: a.id < b.id ? b.id : a.id,
                kind: 'clan',
                confidence: 'confirmed',
                reason: '同出' + a.clanName,
                asOf: { year: 1, month: Game.Balance.DEFAULT_CONST.START_MONTH }
              };
            }
          }
        }
      }
    }

    if (!state.perception.diplomacyEdges || typeof state.perception.diplomacyEdges !== 'object') {
      state.perception.diplomacyEdges = {};
      var pubC = (world && world.public && world.public.countries) ? world.public.countries : {};
      var cids = Object.keys(pubC).sort();
      var startM = Game.Balance.DEFAULT_CONST.START_MONTH;
      var ci, ri;
      for (ci = 0; ci < cids.length; ci += 1) {
        var cid = cids[ci];
        var rels = pubC[cid].relations || [];
        for (ri = 0; ri < rels.length; ri += 1) {
          var r = rels[ri];
          if (!r || !r.targetId || !pubC[r.targetId]) { continue; }
          var st = null;
          var reason = r.label || '開局公開關係';
          if (r.type === 'alliance') { st = 'allied'; reason = '開局盟約'; }
          else if (r.type === 'feud' || r.type === 'hostile') { st = 'hostile'; reason = r.type === 'feud' ? '開局世仇' : '開局敵對'; }
          else if (r.type === 'marriage' || r.type === 'suzerain' || r.type === 'vassal') { st = 'friendly'; reason = r.type === 'marriage' ? '開局聯姻' : '開局宗藩'; }
          if (st) {
            var dk = pairKey(cid, r.targetId);
            var existing = state.perception.diplomacyEdges[dk];
            var prio = { war: 5, hostile: 4, allied: 3, wary: 2, friendly: 1 };
            if (!existing || (prio[st] || 0) >= (prio[existing.status] || 0)) {
              state.perception.diplomacyEdges[dk] = {
                a: cid < r.targetId ? cid : r.targetId,
                b: cid < r.targetId ? r.targetId : cid,
                status: st,
                recentReason: reason,
                asOf: { year: 1, month: startM }
              };
            }
          }
        }
      }
    }
  }

  function recordCourtRelation(state, idA, idB, kind, confidence, reason, year, month) {
    if (!state || !state.perception || !idA || !idB || idA === idB) { return; }
    if (!state.perception.courtRelations) { state.perception.courtRelations = {}; }
    var k = pairKey(idA, idB);
    var cur = state.perception.courtRelations[k];
    if (cur && cur.kind !== 'clan' && confRank(cur.confidence) > confRank(confidence)) {
      return;
    }
    state.perception.courtRelations[k] = {
      fromId: idA < idB ? idA : idB,
      toId: idA < idB ? idB : idA,
      kind: kind,
      confidence: confidence,
      reason: reason,
      asOf: { year: year, month: month }
    };
  }

  function rumorConfidenceForReporter(reporter, EC) {
    if (!reporter || !reporter.reportStats) { return 'rumor_low'; }
    var ver = (reporter.reportStats.correct || 0) + (reporter.reportStats.wrong || 0);
    if (ver >= EC.RUMOR_HIGH_MIN_VERIFIED && (reporter.reportStats.correct / ver) >= EC.RUMOR_HIGH_MIN_ACC) {
      return 'rumor_high';
    }
    return 'rumor_low';
  }

  function syncCourtRelationsFromMonth(state, playerCountryId, year, month, settledAbs, EC) {
    if (!state || !state.court || !state.court.countries[playerCountryId]) { return; }
    var cc = state.court.countries[playerCountryId];
    var minById = {};
    cc.ministers.forEach(function (m) { minById[m.id] = m; });

    // 1. S_FACTION 抵達徵兆 → 確認結黨
    (state.court.signs || []).forEach(function (sg) {
      if (sg.countryId === playerCountryId && sg.code === 'S_FACTION' && sg.arriveAbsMonth === settledAbs && sg.relatedMinisterId) {
        recordCourtRelation(state, sg.ministerId, sg.relatedMinisterId, 'ally', 'confirmed', '第' + sg.year + '年' + sg.month + '月聞往來甚密', sg.year, sg.month);
      }
    });

    // 2. 本月新進言 → 傳聞邊（標示可信度）
    (state.court.advices || []).forEach(function (ad) {
      if (ad.countryId !== playerCountryId || ad.absMonth !== settledAbs || !ad.subjectMinisterId) { return; }
      var rep = minById[ad.ministerId];
      var conf = rumorConfidenceForReporter(rep, EC);
      if (ad.category === 'personnel_recommend') {
        recordCourtRelation(state, ad.ministerId, ad.subjectMinisterId, 'ally', conf, '第' + ad.year + '年' + ad.month + '月進言舉薦', ad.year, ad.month);
      } else if (ad.category === 'personnel_warn') {
        recordCourtRelation(state, ad.ministerId, ad.subjectMinisterId, 'rival', conf, '第' + ad.year + '年' + ad.month + '月進言警告專權', ad.year, ad.month);
      }
    });
  }

  function setDiplomacyEdge(state, cidA, cidB, status, reason, year, month) {
    if (!state || !state.perception || !cidA || !cidB || cidA === cidB) { return; }
    if (!state.perception.diplomacyEdges) { state.perception.diplomacyEdges = {}; }
    var k = pairKey(cidA, cidB);
    state.perception.diplomacyEdges[k] = {
      a: cidA < cidB ? cidA : cidB,
      b: cidA < cidB ? cidB : cidA,
      status: status,
      recentReason: reason,
      asOf: { year: year, month: month }
    };
  }

  /**
   * 僅依已抵達之 perception.intel 更新列國認知關係（他國之間絕不提前讀取真相）
   */
  function syncDiplomacyFromIntel(state, world, playerCountryId, arrivedIntel) {
    initPerceptionRelations(world, state, playerCountryId);
    var i;
    for (i = 0; i < (arrivedIntel || []).length; i += 1) {
      var it = arrivedIntel[i];
      if (!it.countryId || !it.secondaryCountryId) { continue; }
      var when = '第' + it.asOf.year + '年' + it.asOf.month + '月';
      if (it.eventType === 'WAR_DECLARED') {
        var isBetray = it.summary && it.summary.indexOf('背盟') !== -1;
        setDiplomacyEdge(state, it.countryId, it.secondaryCountryId, 'war', when + (isBetray ? '背盟宣戰' : '宣戰'), it.asOf.year, it.asOf.month);
      } else if (it.eventType === 'PEACE_SIGNED') {
        setDiplomacyEdge(state, it.countryId, it.secondaryCountryId, 'wary', when + '議和停戰', it.asOf.year, it.asOf.month);
      } else if (it.eventType === 'ALLIANCE_FORMED') {
        setDiplomacyEdge(state, it.countryId, it.secondaryCountryId, 'allied', when + '締結盟約', it.asOf.year, it.asOf.month);
      } else if (it.eventType === 'ALLIANCE_EXPIRED') {
        setDiplomacyEdge(state, it.countryId, it.secondaryCountryId, 'wary', when + '盟約期滿', it.asOf.year, it.asOf.month);
      } else if (it.eventType === 'REBELLION') {
        setDiplomacyEdge(state, it.countryId, it.secondaryCountryId, 'war', when + '叛變割據開戰', it.asOf.year, it.asOf.month);
      }
    }
    if (Game.Exp4app && Game.Exp4app._assaultIntel) {
      Game.Exp4app._assaultIntel.refreshNodeIntelMonth(world, state, playerCountryId, arrivedIntel);
    }
    if (Game.War && Game.War._scoutWarning) {
      Game.War._scoutWarning.stepEnemyScoutWarnings(world, state, playerCountryId);
    }
  }

  function getPerceivedCourtEdgesForMinister(state, playerCountryId, ministerId) {
    var rels = (state && state.perception && state.perception.courtRelations) ? state.perception.courtRelations : {};
    var cc = state && state.court && state.court.countries ? state.court.countries[playerCountryId] : null;
    if (!cc) { return []; }
    var nameById = {};
    var activeSet = {};
    cc.ministers.forEach(function (m) {
      nameById[m.id] = m.name;
      if (m.status === 'active') { activeSet[m.id] = true; }
    });
    var out = [];
    Object.keys(rels).sort().forEach(function (k) {
      var e = rels[k];
      if (e.fromId !== ministerId && e.toId !== ministerId) { return; }
      var peerId = e.fromId === ministerId ? e.toId : e.fromId;
      if (!activeSet[peerId]) { return; }
      out.push({
        peerId: peerId,
        peerName: nameById[peerId] || peerId,
        kind: e.kind,
        confidence: e.confidence,
        confidenceLabel: confLabel(e.confidence),
        reason: e.reason,
        asOf: e.asOf
      });
    });
    out.sort(function (a, b) {
      var ra = confRank(a.confidence) + (a.kind !== 'clan' ? 5 : 0);
      var rb = confRank(b.confidence) + (b.kind !== 'clan' ? 5 : 0);
      return rb !== ra ? (rb - ra) : (a.peerId < b.peerId ? -1 : 1);
    });
    return out;
  }

  function buildCourtGraphData(world, state, playerCountryId, CT, EC) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    initPerceptionRelations(world, state, playerCountryId);
    var cards = Game.Exp4ap._cards.buildCourtCardsView(world, state, playerCountryId, CT, c);
    if (!cards) { return null; }
    var allM = cards.top6.concat(cards.others);
    var cx = 280;
    var cy = 190;
    var rx = 205;
    var ry = 138;
    var nodes = allM.map(function (m, idx) {
      var angle = (Math.PI * 2 * idx) / Math.max(1, allM.length) - Math.PI / 2;
      return {
        id: m.id, name: m.name, surname: m.surname, title: m.title,
        factionId: m.factionId, factionName: m.factionName, factionColor: m.factionColor,
        tagLine: m.tagLine, isTop6: idx < c.TOP_COURT_MINISTERS_COUNT,
        x: Math.round(cx + Math.cos(angle) * rx),
        y: Math.round(cy + Math.sin(angle) * ry)
      };
    });
    var activeIds = {};
    nodes.forEach(function (n) { activeIds[n.id] = true; });
    var rels = state.perception.courtRelations || {};
    var edges = [];
    Object.keys(rels).sort().forEach(function (k) {
      var e = rels[k];
      if (!activeIds[e.fromId] || !activeIds[e.toId]) { return; }
      edges.push({
        id: k, fromId: e.fromId, toId: e.toId, kind: e.kind,
        kindLabel: e.kind === 'rival' ? '不和' : (e.kind === 'ally' ? '結黨／親近' : '同宗'),
        confidence: e.confidence, confidenceLabel: confLabel(e.confidence),
        reason: e.reason, asOf: e.asOf
      });
    });
    return {
      width: 560, height: 380,
      centerNode: { id: 'RULER', name: cards.ruler.name, title: '國君', x: cx, y: cy },
      nodes: nodes, edges: edges, factions: c.FACTIONS
    };
  }

  function buildDiplomacyGraphData(world, state, playerCountryId) {
    initPerceptionRelations(world, state, playerCountryId);
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCountryId);
    var ownerCap = {};
    var ownerInfo = {};
    (pMap.nodes || []).forEach(function (nd) {
      if (!nd.isMajor) { return; }
      if (!ownerInfo[nd.owner]) {
        ownerInfo[nd.owner] = { id: nd.owner, name: nd.ownerName, color: nd.color };
      }
      if (nd.type === '都' || !ownerCap[nd.owner]) {
        ownerCap[nd.owner] = { x: nd.x, y: nd.y };
      }
    });
    var pCap = ownerCap[playerCountryId] || { x: 500, y: 350 };
    var cids = Object.keys(ownerInfo).sort();
    var others = cids.filter(function (id) { return id !== playerCountryId; });
    others.sort(function (a, b) {
      var ca = ownerCap[a] || pCap;
      var cb = ownerCap[b] || pCap;
      return Math.atan2(ca.y - pCap.y, ca.x - pCap.x) - Math.atan2(cb.y - pCap.y, cb.x - pCap.x);
    });

    var cx = 280;
    var cy = 190;
    var rx = 225;
    var ry = 148;
    var nodes = [];
    if (ownerInfo[playerCountryId]) {
      nodes.push({ id: playerCountryId, name: ownerInfo[playerCountryId].name, color: ownerInfo[playerCountryId].color, isPlayer: true, x: cx, y: cy });
    }
    others.forEach(function (cid, idx) {
      var ang = (Math.PI * 2 * idx) / Math.max(1, others.length) - Math.PI / 2;
      nodes.push({
        id: cid, name: ownerInfo[cid].name, color: ownerInfo[cid].color, isPlayer: false,
        x: Math.round(cx + Math.cos(ang) * rx), y: Math.round(cy + Math.sin(ang) * ry)
      });
    });

    var dEdges = state.perception.diplomacyEdges || {};
    var edges = [];
    var i, j;
    for (i = 0; i < cids.length; i += 1) {
      for (j = i + 1; j < cids.length; j += 1) {
        var a = cids[i];
        var b = cids[j];
        var k = pairKey(a, b);
        var rec = dEdges[k];
        if (rec) {
          edges.push({
            id: k, a: rec.a, b: rec.b,
            aName: ownerInfo[rec.a].name, bName: ownerInfo[rec.b].name,
            status: rec.status, statusLabel: statusLabel(rec.status),
            recentReason: rec.recentReason, asOf: rec.asOf
          });
        }
      }
    }
    return {
      width: 560, height: 380,
      playerCountryId: playerCountryId,
      nodes: nodes,
      edges: edges,
      unknownLabel: '不詳'
    };
  }

  Game.Exp4ap._rel = {
    pairKey: pairKey,
    initPerceptionRelations: initPerceptionRelations,
    recordCourtRelation: recordCourtRelation,
    syncCourtRelationsFromMonth: syncCourtRelationsFromMonth,
    setDiplomacyEdge: setDiplomacyEdge,
    syncDiplomacyFromIntel: syncDiplomacyFromIntel,
    getPerceivedCourtEdgesForMinister: getPerceivedCourtEdgesForMinister,
    buildCourtGraphData: buildCourtGraphData,
    buildDiplomacyGraphData: buildDiplomacyGraphData
  };
})(window.Game);
