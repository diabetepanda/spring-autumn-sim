/**
 * logic/diplomacy_rebel.js
 * D-043 承認叛變新國得失計算、預覽強化與關係數值同步（從 diplomacy_cards.js 拆出以保單檔 ≤ 400 行）。
 * 嚴格只讀玩家認知資料與公開地圖，預覽與實際執行共用同一公式，確保關係變化數值完全一致。
 */
(function (Game) {
  'use strict';

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function formatSigned(n) { return n > 0 ? ('+' + n) : String(n); }

  function powerGradeFromCities(cityCount, c2) {
    if (cityCount >= c2.POWER_STRONG_MIN_CITIES) { return '強'; }
    if (cityCount >= c2.POWER_MED_MIN_CITIES) { return '中'; }
    return '弱';
  }

  function clampScore(v, c2) {
    var lo = typeof c2.DIPLOMACY_REL_SCORE_MIN === 'number' ? c2.DIPLOMACY_REL_SCORE_MIN : -100;
    var hi = typeof c2.DIPLOMACY_REL_SCORE_MAX === 'number' ? c2.DIPLOMACY_REL_SCORE_MAX : 100;
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function getRelationScore(state, cidA, cidB, EC2) {
    var c2 = EC2 || Game.Exp4app.DEFAULT_CONST;
    var map = c2.DIPLOMACY_REL_SCORE_BY_STATUS || { war: -80, hostile: -50, wary: -20, unknown: 0, friendly: 25, allied: 60 };
    var dEdges = (state && state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var k = Game.Exp4ap._rel.pairKey(cidA, cidB);
    var edge = dEdges[k];
    if (edge && typeof edge.score === 'number') { return edge.score; }
    var U = Game.War._util;
    if (U && state && state.war) {
      if (U.activeWar(state, cidA, cidB)) { return map.war; }
      if (U.allianceBetween(state, cidA, cidB)) { return map.allied; }
    }
    var st = edge ? edge.status : 'unknown';
    return typeof map[st] === 'number' ? map[st] : 0;
  }

  function computeRecognizeRebelEffects(world, state, playerCid, rebelCid, EC2) {
    var c2 = EC2 || Game.Exp4app.DEFAULT_CONST;
    var U = Game.War._util;
    var pairKey = Game.Exp4ap._rel.pairKey;
    Game.Exp4ap._rel.initPerceptionRelations(world, state, playerCid);
    var dc = state && state.dynamicCountries ? state.dynamicCountries[rebelCid] : null;
    if (!dc) { return null; }

    var parentCid = dc.parentCountryId || null;
    var parentName = parentCid ? U.nameOf(world, state, parentCid) : '原宗主';
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var nodeOwner = {};
    var ownerInfo = {};
    (pMap.nodes || []).forEach(function (nd) {
      nodeOwner[nd.id] = nd.owner;
      if (!nd.isMajor) { return; }
      if (!ownerInfo[nd.owner]) { ownerInfo[nd.owner] = { id: nd.owner, name: nd.ownerName, cityCount: 0 }; }
      ownerInfo[nd.owner].cityCount += 1;
    });
    var borderingSet = {};
    (pMap.edges || []).forEach(function (e) {
      var oa = nodeOwner[e.from];
      var ob = nodeOwner[e.to];
      if (oa === playerCid && ob && ob !== playerCid && ownerInfo[ob]) { borderingSet[ob] = true; }
      if (ob === playerCid && oa && oa !== playerCid && ownerInfo[oa]) { borderingSet[oa] = true; }
    });

    var parentBefore = parentCid && parentCid !== playerCid ? getRelationScore(state, playerCid, parentCid, c2) : 0;
    var parentAfter = parentCid && parentCid !== playerCid ? clampScore(parentBefore + c2.RECOGNIZE_REBEL_PARENT_DELTA, c2) : parentBefore;
    var parentDelta = parentAfter - parentBefore;

    var rebelBefore = getRelationScore(state, playerCid, rebelCid, c2);
    var rebelAfter = clampScore(rebelBefore + c2.RECOGNIZE_REBEL_NEW_DELTA, c2);
    var rebelDelta = rebelAfter - rebelBefore;

    var parentInfo = parentCid ? ownerInfo[parentCid] : null;
    var parentPowerGrade = parentInfo ? powerGradeFromCities(parentInfo.cityCount, c2) : '弱';
    var parentIsBordering = Boolean(parentCid && borderingSet[parentCid]);
    var parentBorderText = parentIsBordering ? '與我國接壤' : '不與我國接壤';

    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var parentKnownAllies = [];
    var hasParentExternalIntel = false;
    var otherIds = Object.keys(ownerInfo).sort(cmpId);
    var i;
    for (i = 0; i < otherIds.length; i += 1) {
      var oid = otherIds[i];
      if (!parentCid || oid === parentCid || oid === playerCid || oid === rebelCid) { continue; }
      var oe = dEdges[pairKey(parentCid, oid)];
      if (oe) {
        hasParentExternalIntel = true;
        if (oe.status === 'allied') {
          parentKnownAllies.push({ countryId: oid, name: ownerInfo[oid].name, estimatedDelta: c2.RECOGNIZE_REBEL_PARENT_ALLY_DELTA });
        }
      }
    }
    var parentAlliesText;
    if (parentKnownAllies.length > 0) {
      parentAlliesText = parentKnownAllies.map(function (a) { return a.name + '國'; }).join('、') +
        '可能不滿（關係約 ' + c2.RECOGNIZE_REBEL_PARENT_ALLY_DELTA + '）';
    } else if (hasParentExternalIntel) {
      parentAlliesText = '依現有情報暫無已知盟友';
    } else {
      parentAlliesText = '不詳';
    }

    var rpEdge = parentCid ? dEdges[pairKey(rebelCid, parentCid)] : null;
    var rpAtWar = null;
    if (parentCid === playerCid) {
      rpAtWar = Boolean(U.activeWar(state, playerCid, rebelCid));
    } else if (rpEdge) {
      rpAtWar = rpEdge.status === 'war';
    }
    var rpWarText = rpAtWar === true ? '交戰中' : (rpAtWar === false ? '目前非交戰中' : '不詳');

    return {
      rebelCountryId: rebelCid,
      rebelName: dc.name,
      parentCountryId: parentCid,
      parentName: parentName,
      foundedYear: dc.foundedYear,
      foundedMonth: dc.foundedMonth,
      rebelOriginText: '自' + parentName + '國叛出（第 ' + dc.foundedYear + ' 年 ' + dc.foundedMonth + ' 月）',
      parentScoreBefore: parentBefore,
      parentScoreAfter: parentAfter,
      parentRelationDelta: parentDelta,
      parentPowerGrade: parentPowerGrade,
      parentIsBordering: parentIsBordering,
      parentBorderText: parentBorderText,
      parentKnownAllies: parentKnownAllies,
      parentAlliesText: parentAlliesText,
      rebelScoreBefore: rebelBefore,
      rebelScoreAfter: rebelAfter,
      rebelRelationDelta: rebelDelta,
      rebelParentAtWar: rpAtWar,
      rebelParentWarText: rpWarText
    };
  }

  function enrichRecognizePreview(basePreview, world, state, playerCid, rebelCid, EC2) {
    if (!basePreview) { return basePreview; }
    var eff = computeRecognizeRebelEffects(world, state, playerCid, rebelCid, EC2);
    if (!eff) { return basePreview; }
    var changes = [
      {
        label: '原宗主 ' + eff.parentName + '國對我關係',
        before: String(eff.parentScoreBefore),
        after: String(eff.parentScoreAfter) + '（' + formatSigned(eff.parentRelationDelta) + '）',
        direction: eff.parentRelationDelta < 0 ? 'down' : 'flat'
      },
      {
        label: '新國 ' + eff.rebelName + '國對我關係',
        before: String(eff.rebelScoreBefore),
        after: String(eff.rebelScoreAfter) + '（' + formatSigned(eff.rebelRelationDelta) + '，日後結盟率 +20%）',
        direction: eff.rebelRelationDelta > 0 ? 'up' : 'flat'
      },
      {
        label: '原宗主 ' + eff.parentName + '國國力與地緣',
        before: '國力：' + eff.parentPowerGrade,
        after: eff.parentBorderText,
        direction: 'flat'
      },
      {
        label: '原宗主盟友反應',
        before: '依情報評估',
        after: eff.parentAlliesText,
        direction: eff.parentKnownAllies.length > 0 ? 'down' : 'flat'
      },
      {
        label: eff.rebelName + '國與' + eff.parentName + '國戰況',
        before: eff.rebelOriginText,
        after: eff.rebelParentWarText,
        direction: 'flat'
      }
    ];
    var risks = (basePreview.risks || []).slice();
    risks.push('原宗主' + eff.parentName + '國（國力：' + eff.parentPowerGrade + '，' + eff.parentBorderText + '）對我關係將變化 ' + formatSigned(eff.parentRelationDelta) + ' 並轉為敵對。');
    if (eff.parentKnownAllies.length > 0) {
      risks.push('原宗主盟友（' + eff.parentKnownAllies.map(function (a) { return a.name + '國'; }).join('、') + '）可能對我國不滿。');
    } else if (eff.parentAlliesText === '不詳') {
      risks.push('原宗主盟友情報不詳，承認前須留意潛在連帶敵意。');
    }
    return {
      ok: basePreview.ok,
      code: basePreview.code,
      message: '承認' + eff.rebelName + '國（' + eff.rebelOriginText + '）',
      changes: changes,
      risks: risks,
      effectMonths: 0,
      recognizeDetail: eff
    };
  }

  function applyRecognizeRelationSync(state, playerCid, tid, when, y, m, world) {
    var pairKey = Game.Exp4ap._rel.pairKey;
    var c2 = Game.Exp4app.DEFAULT_CONST;
    var eff = world ? computeRecognizeRebelEffects(world, state, playerCid, tid, c2) : null;
    var rebelAfter = eff ? eff.rebelScoreAfter : clampScore(getRelationScore(state, playerCid, tid, c2) + c2.RECOGNIZE_REBEL_NEW_DELTA, c2);
    var rebelDelta = eff ? eff.rebelRelationDelta : c2.RECOGNIZE_REBEL_NEW_DELTA;
    Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, tid, 'friendly', when + '承認新國', y, m);
    var rk = pairKey(playerCid, tid);
    if (state.perception && state.perception.diplomacyEdges && state.perception.diplomacyEdges[rk]) {
      state.perception.diplomacyEdges[rk].score = rebelAfter;
      state.perception.diplomacyEdges[rk].lastDelta = rebelDelta;
    }
    if (!state.dynamicRelations[tid]) { state.dynamicRelations[tid] = {}; }
    state.dynamicRelations[tid][playerCid] = state.dynamicRelations[tid][playerCid] || {};
    state.dynamicRelations[tid][playerCid].relationScore = rebelAfter;
    state.dynamicRelations[tid][playerCid].relationDelta = rebelDelta;

    var dc = state.dynamicCountries && state.dynamicCountries[tid];
    if (dc && dc.parentCountryId && dc.parentCountryId !== playerCid) {
      var parentAfter = eff ? eff.parentScoreAfter : clampScore(getRelationScore(state, playerCid, dc.parentCountryId, c2) + c2.RECOGNIZE_REBEL_PARENT_DELTA, c2);
      var parentDelta = eff ? eff.parentRelationDelta : c2.RECOGNIZE_REBEL_PARENT_DELTA;
      var pk = pairKey(playerCid, dc.parentCountryId);
      var curPSt = (state.perception && state.perception.diplomacyEdges && state.perception.diplomacyEdges[pk]) ? state.perception.diplomacyEdges[pk].status : null;
      Game.Exp4ap._rel.setDiplomacyEdge(state, playerCid, dc.parentCountryId, curPSt === 'war' ? 'war' : 'hostile', when + '承認其叛國交惡', y, m);
      if (state.perception && state.perception.diplomacyEdges && state.perception.diplomacyEdges[pk]) {
        state.perception.diplomacyEdges[pk].score = parentAfter;
        state.perception.diplomacyEdges[pk].lastDelta = parentDelta;
      }
      if (!state.dynamicRelations[dc.parentCountryId]) { state.dynamicRelations[dc.parentCountryId] = {}; }
      state.dynamicRelations[dc.parentCountryId][playerCid] = state.dynamicRelations[dc.parentCountryId][playerCid] || { hostile: true };
      state.dynamicRelations[dc.parentCountryId][playerCid].hostile = true;
      state.dynamicRelations[dc.parentCountryId][playerCid].relationScore = parentAfter;
      state.dynamicRelations[dc.parentCountryId][playerCid].relationDelta = parentDelta;
    }
  }

  Game.Exp4app._dipRebel = {
    getRelationScore: getRelationScore,
    computeRecognizeRebelEffects: computeRecognizeRebelEffects,
    enrichRecognizePreview: enrichRecognizePreview,
    applyRecognizeRelationSync: applyRecognizeRelationSync
  };
})(window.Game);
