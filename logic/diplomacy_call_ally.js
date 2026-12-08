/**
 * logic/diplomacy_call_ally.js
 * 4B-1.5 B-5(a)（D-054）玩家「約盟共伐〇〇」純感知成功機會預覽與按鈕清單（零 DOM、零真相讀取）：
 * - 嚴禁讀取盟約真假（effective）、evalDiplomacy 的 honorProb、盟友隱藏性格／兵力／信用／糧荒真值。
 * - 只讀我方自身公開外交威望等級、感知層外交邊（perception.diplomacyEdges）、認知地圖地緣與粗略國力、
 *   以及已抵達之盟友糧情快照，產生三段白話估計（較高／居中／偏低）與白話依據。
 */
(function (Game) {
  'use strict';

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function ownPrestigeGrade(state, playerCid) {
    var cd = state && state.countries ? state.countries[playerCid] : null;
    var val = cd && typeof cd.credit === 'number' ? cd.credit : 60;
    if (val >= 80) { return '信義素著'; }
    if (val >= 60) { return '尚守盟信'; }
    if (val >= 40) { return '頗受疑忌'; }
    return '失信於天下';
  }

  function powerGradeFromCities(cityCount, c2) {
    if (cityCount >= c2.POWER_STRONG_MIN_CITIES) { return '強'; }
    if (cityCount >= c2.POWER_MED_MIN_CITIES) { return '中'; }
    return '弱';
  }

  function computePerceivedCallAllyChance(world, state, playerCid, allyId, enemyId, EC2) {
    var c2 = EC2 || Game.Exp4app.DEFAULT_CONST;
    var U = Game.War._util;
    var pairKey = Game.Exp4ap._rel.pairKey;
    Game.Exp4ap._rel.initPerceptionRelations(world, state, playerCid);

    var allyName = U.nameOf(world, state, allyId);
    var enemyName = U.nameOf(world, state, enemyId);
    var score = 0;
    var reasons = [];

    // 1. 我方自身公開威望等級（不輸出原始 credit 數值）
    var grade = ownPrestigeGrade(state, playerCid);
    var gradeScore = (c2.CALL_ALLY_GRADE_SCORE && typeof c2.CALL_ALLY_GRADE_SCORE[grade] === 'number')
      ? c2.CALL_ALLY_GRADE_SCORE[grade] : 0;
    score += gradeScore;
    reasons.push('我方外交威望「' + grade + '」');

    // 2. 感知層盟友對該敵國的態度
    var dEdges = (state.perception && state.perception.diplomacyEdges) ? state.perception.diplomacyEdges : {};
    var aeEdge = dEdges[pairKey(allyId, enemyId)] || null;
    var aeStatus = aeEdge ? aeEdge.status : 'unknown';
    var edgeScore = (c2.CALL_ALLY_EDGE_SCORE && typeof c2.CALL_ALLY_EDGE_SCORE[aeStatus] === 'number')
      ? c2.CALL_ALLY_EDGE_SCORE[aeStatus] : 0;
    score += edgeScore;
    if (aeStatus === 'hostile') {
      reasons.push('據報' + allyName + '國與' + enemyName + '國素來敵對，較有意共伐');
    } else if (aeStatus === 'wary') {
      reasons.push('據報' + allyName + '國對' + enemyName + '國頗有猜忌');
    } else if (aeStatus === 'friendly' || aeStatus === 'allied') {
      reasons.push('據報' + allyName + '國與' + enemyName + '國交好，恐未必應援');
    } else {
      reasons.push('未悉' + allyName + '國與' + enemyName + '國往來深淺（不詳）');
    }

    // 3. 感知地圖上盟友與敵國是否接壤＋粗略國力
    var pMap = Game.Court._mapView.buildPerceivedMapView(world, state, playerCid);
    var nodeOwner = {};
    var cityCounts = {};
    (pMap.nodes || []).forEach(function (nd) {
      nodeOwner[nd.id] = nd.owner;
      if (nd.isMajor) { cityCounts[nd.owner] = (cityCounts[nd.owner] || 0) + 1; }
    });
    var bordersEnemy = false;
    (pMap.edges || []).forEach(function (e) {
      var oa = nodeOwner[e.from];
      var ob = nodeOwner[e.to];
      if ((oa === allyId && ob === enemyId) || (oa === enemyId && ob === allyId)) { bordersEnemy = true; }
    });
    if (bordersEnemy) {
      score += 1;
      reasons.push(allyName + '國與' + enemyName + '國疆界相接，出兵便利');
    } else {
      reasons.push(allyName + '國與' + enemyName + '國未直接接壤');
    }
    var allyPower = powerGradeFromCities(cityCounts[allyId] || 0, c2);
    var enemyPower = powerGradeFromCities(cityCounts[enemyId] || 0, c2);
    if (allyPower === '弱' && enemyPower === '強') {
      score -= 1;
      reasons.push('依現有情報' + allyName + '國力較弱而' + enemyName + '國勢強，恐存顧忌');
    }

    // 4. 感知層盟友已抵達糧情快照
    var snap = (state.perception && state.perception.countrySnapshots) ? state.perception.countrySnapshots[allyId] : null;
    if (snap && (snap.foodStatusCode === 'CRITICAL' || snap.foodStatusCode === 'EMPTY')) {
      score -= 1;
      reasons.push('據報' + allyName + '國近來存糧吃緊，未必願興師');
    }

    var chanceLabel = score >= c2.CALL_ALLY_HIGH_SCORE ? '較高'
      : (score >= c2.CALL_ALLY_MID_SCORE ? '居中' : '偏低');

    return {
      allyId: allyId,
      allyName: allyName,
      enemyId: enemyId,
      enemyName: enemyName,
      chanceLabel: chanceLabel,
      chanceText: '答應機會：' + chanceLabel,
      reasons: reasons,
      basisText: reasons.join('；') + '（此為依現有情報估算，對方真意仍須遣使後方知）'
    };
  }

  function enrichCallAllyPreview(basePreview, world, state, playerCid, allyId, enemyId, EC2) {
    if (!basePreview) { return basePreview; }
    var est = computePerceivedCallAllyChance(world, state, playerCid, allyId, enemyId, EC2);
    if (!basePreview.ok) {
      return {
        ok: false,
        code: basePreview.code,
        message: basePreview.message,
        changes: [],
        risks: [],
        effectMonths: 0,
        callAllyEstimate: est
      };
    }
    var changes = [
      { label: '外交對象', before: est.allyName + '國（盟友）', after: '約其共伐' + est.enemyName + '國', direction: 'up' },
      { label: '預估應援機會', before: '依現有情報', after: est.chanceText, direction: est.chanceLabel === '偏低' ? 'down' : 'up' }
    ];
    var risks = [
      est.basisText,
      '若對方推託不出兵，其盟信將受損，且本國短期內不宜再催。'
    ];
    return {
      ok: true,
      code: 'OK',
      message: '遣使約盟友' + est.allyName + '國共伐' + est.enemyName + '國（' + est.chanceText + '）',
      changes: changes,
      risks: risks,
      effectMonths: 0,
      callAllyEstimate: est
    };
  }

  function buildCallAllyOptionsForCard(world, state, playerCid, allyId, B, T, W, EC2) {
    var U = Game.War._util;
    if (!U.allianceBetween(state, playerCid, allyId)) { return []; }
    var wars = U.warsOf(state, playerCid);
    if (!wars || wars.length === 0) { return []; }
    var enemyIds = [];
    wars.forEach(function (w) {
      var foe = w.sideA === playerCid ? w.sideB : w.sideA;
      if (foe && foe !== allyId && enemyIds.indexOf(foe) === -1) { enemyIds.push(foe); }
    });
    enemyIds.sort(cmpId);
    return enemyIds.map(function (eid) {
      var cmd = { type: 'CALL_ALLY', targetCountryId: allyId, enemyCountryId: eid };
      var raw = Game.War._preview.previewStateCommand(world, state, playerCid, cmd, B, T, W);
      var enriched = enrichCallAllyPreview(raw, world, state, playerCid, allyId, eid, EC2);
      return {
        enemyCountryId: eid,
        enemyName: U.nameOf(world, state, eid),
        label: '約盟共伐' + U.nameOf(world, state, eid) + '國',
        cmd: cmd,
        preview: enriched
      };
    });
  }

  Game.Exp4app._dipCallAlly = {
    computePerceivedCallAllyChance: computePerceivedCallAllyChance,
    enrichCallAllyPreview: enrichCallAllyPreview,
    buildCallAllyOptionsForCard: buildCallAllyOptionsForCard
  };
})(window.Game);
