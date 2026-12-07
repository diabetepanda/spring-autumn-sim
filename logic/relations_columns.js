/**
 * logic/relations_columns.js
 * D-039 分欄式關係資料建構器（純邏輯、零 DOM、零真相外洩）：
 * - 朝廷關係分欄：僅讀 perception.courtRelations，以 ally／clan 連通分量形成可觀察陣營（如東門黨／百里黨／中立），
 *   每張大臣卡直接列出最多 2 條主要恩怨（與某人不和／親近）。
 * - 外交關係五欄：僅讀 perception.diplomacyEdges 與認知地圖，依與玩家關係分五欄：
 *   盟友／親善／中立或不詳／猜忌／敵對或交戰；附各國對他國之已知關係查詢（無情報標「不詳」）。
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

  function buildCourtColumnsView(world, state, playerCountryId, CT, EC, EC2) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var c2 = EC2 || Game.Exp4app.DEFAULT_CONST;
    Game.Exp4ap._rel.initPerceptionRelations(world, state, playerCountryId);
    var cardsView = Game.Exp4ap._cards.buildCourtCardsView(world, state, playerCountryId, CT, c);
    if (!cardsView) { return null; }

    var allM = cardsView.top6.concat(cardsView.others);
    var byId = {};
    var adj = {};
    allM.forEach(function (m) { byId[m.id] = m; adj[m.id] = []; });

    // 僅依 perception.courtRelations 的 ally／clan 邊建立可觀察陣營連通分量
    var rels = (state.perception && state.perception.courtRelations) ? state.perception.courtRelations : {};
    Object.keys(rels).sort().forEach(function (k) {
      var e = rels[k];
      if (!byId[e.fromId] || !byId[e.toId]) { return; }
      if (e.kind === 'ally' || e.kind === 'clan') {
        adj[e.fromId].push(e.toId);
        adj[e.toId].push(e.fromId);
      }
    });

    var visited = {};
    var comps = [];
    allM.forEach(function (m) {
      if (visited[m.id]) { return; }
      var q = [m.id];
      var comp = [];
      visited[m.id] = true;
      while (q.length > 0) {
        var cur = q.shift();
        comp.push(byId[cur]);
        (adj[cur] || []).forEach(function (nb) {
          if (!visited[nb]) { visited[nb] = true; q.push(nb); }
        });
      }
      comp.sort(function (a, b) {
        if (b.powerRank !== a.powerRank) { return b.powerRank - a.powerRank; }
        return cmpId(a.id, b.id);
      });
      comps.push(comp);
    });

    var namedComps = comps.filter(function (cp) { return cp.length >= 2; });
    var neutralList = [];
    comps.filter(function (cp) { return cp.length < 2; }).forEach(function (cp) {
      neutralList = neutralList.concat(cp);
    });
    namedComps.sort(function (a, b) {
      if (b[0].powerRank !== a[0].powerRank) { return b[0].powerRank - a[0].powerRank; }
      return cmpId(a[0].id, b[0].id);
    });

    var maxNamed = c2.COURT_COL_MAX_NAMED_CAMPS || 4;
    if (namedComps.length > maxNamed) {
      namedComps.slice(maxNamed).forEach(function (extra) { neutralList = neutralList.concat(extra); });
      namedComps = namedComps.slice(0, maxNamed);
    }

    function toCard(m) {
      var edges = Game.Exp4ap._rel.getPerceivedCourtEdgesForMinister(state, playerCountryId, m.id);
      // 主要恩怨優先 rival 與 ally，再補 clan，最多 2 條
      var maxTies = c2.COURT_COL_MAX_TIES || 2;
      var ties = edges.slice(0, maxTies).map(function (e) {
        var verb = e.kind === 'rival' ? '不和' : (e.kind === 'ally' ? '親近' : '同宗');
        var prefix = e.confidence === 'confirmed' ? '' : '傳';
        return {
          peerId: e.peerId,
          peerName: e.peerName,
          kind: e.kind,
          confidence: e.confidence,
          confidenceLabel: e.confidenceLabel,
          text: prefix + '與' + e.peerName + verb,
          reason: e.reason
        };
      });
      return {
        id: m.id, name: m.name, surname: m.surname, title: m.title,
        factionId: m.factionId, factionName: m.factionName, factionColor: m.factionColor,
        assignedTroopPct: m.assignedTroopPct, tagLine: m.tagLine,
        majorTies: ties
      };
    }

    var usedNames = {};
    var columns = namedComps.map(function (cp, idx) {
      var leader = cp[0];
      var baseName = leader.surname + '黨';
      if (usedNames[baseName]) { baseName = leader.name + '派'; }
      usedNames[baseName] = true;
      return {
        id: 'CAMP_' + (idx + 1),
        title: baseName,
        accentColor: leader.factionColor,
        members: cp.map(toCard)
      };
    });

    neutralList.sort(function (a, b) {
      if (b.powerRank !== a.powerRank) { return b.powerRank - a.powerRank; }
      return cmpId(a.id, b.id);
    });
    columns.push({
      id: 'CAMP_NEUTRAL',
      title: '中立',
      accentColor: '#6f6558',
      members: neutralList.map(toCard)
    });

    return {
      ruler: cardsView.ruler,
      columns: columns,
      totalActive: allM.length
    };
  }

  function buildDiplomacyColumnsView(world, state, playerCountryId, EC2) {
    var c2 = EC2 || Game.Exp4app.DEFAULT_CONST;
    var maxReason = c2.DIPLOMACY_REASON_MAX_CHARS || 24;
    Game.Exp4ap._rel.initPerceptionRelations(world, state, playerCountryId);
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCountryId);

    var ownerInfo = {};
    (pMap.nodes || []).forEach(function (nd) {
      if (!nd.isMajor) { return; }
      if (!ownerInfo[nd.owner]) {
        ownerInfo[nd.owner] = { id: nd.owner, name: nd.ownerName, color: nd.color, cityCount: 0 };
      }
      ownerInfo[nd.owner].cityCount += 1;
    });

    var foreignIds = Object.keys(ownerInfo).filter(function (id) { return id !== playerCountryId; }).sort(cmpId);
    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var pairKey = Game.Exp4ap._rel.pairKey;

    var colsMap = {
      allied: { id: 'allied', title: '盟友', accentColor: '#1f5f8b', countries: [] },
      friendly: { id: 'friendly', title: '親善', accentColor: '#2c7a4b', countries: [] },
      neutral_unknown: { id: 'neutral_unknown', title: '中立或不詳', accentColor: '#7a7266', countries: [] },
      wary: { id: 'wary', title: '猜忌', accentColor: '#9c7a1f', countries: [] },
      hostile_war: { id: 'hostile_war', title: '敵對或交戰', accentColor: '#b02020', countries: [] }
    };

    foreignIds.forEach(function (cid) {
      var info = ownerInfo[cid];
      var edge = dEdges[pairKey(playerCountryId, cid)] || null;
      var st = edge ? edge.status : 'unknown';
      var colId = 'neutral_unknown';
      if (st === 'allied') { colId = 'allied'; }
      else if (st === 'friendly') { colId = 'friendly'; }
      else if (st === 'wary') { colId = 'wary'; }
      else if (st === 'hostile' || st === 'war') { colId = 'hostile_war'; }

      // 該國對其他已知主要國的關係（僅讀 perception.diplomacyEdges，無情報寫「不詳」）
      var knownOthers = [];
      var unknownOtherNames = [];
      foreignIds.forEach(function (oid) {
        if (oid === cid) { return; }
        var oe = dEdges[pairKey(cid, oid)] || null;
        if (oe) {
          knownOthers.push({
            targetId: oid,
            targetName: ownerInfo[oid].name,
            status: oe.status,
            statusLabel: statusLabel(oe.status),
            recentReason: trunc(oe.recentReason, maxReason),
            asOf: oe.asOf
          });
        } else {
          unknownOtherNames.push(ownerInfo[oid].name + '國');
        }
      });

      colsMap[colId].countries.push({
        id: cid,
        name: info.name,
        color: info.color,
        status: st,
        statusLabel: statusLabel(st),
        recentReason: edge ? trunc(edge.recentReason, maxReason) : '尚無近期交涉',
        asOf: edge ? edge.asOf : null,
        knownOthers: knownOthers,
        unknownCount: unknownOtherNames.length,
        unknownLabel: '不詳'
      });
    });

    return {
      playerCountryId: playerCountryId,
      columns: [
        colsMap.allied,
        colsMap.friendly,
        colsMap.neutral_unknown,
        colsMap.wary,
        colsMap.hostile_war
      ],
      totalForeign: foreignIds.length
    };
  }

  Game.Exp4app._relCols = {
    buildCourtColumnsView: buildCourtColumnsView,
    buildDiplomacyColumnsView: buildDiplomacyColumnsView
  };
})(window.Game);
