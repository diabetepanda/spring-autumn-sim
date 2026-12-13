/**
 * logic/directive_score.js
 * 4A 規則式戰略方針評分（D-009、D-031）：
 * 依君主性格（含幼主／傀儡採攝政映射，裁定 7）× 當前處境計算 6 項方針權重，
 * 並以 rng.fork('directive') 決定性抽選方針與目標國。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function R() { return Game.War._routes; }

  function addMods(scores, mod) {
    if (!mod) { return; }
    var ks = Object.keys(mod);
    var i;
    for (i = 0; i < ks.length; i += 1) { scores[ks[i]] = (scores[ks[i]] || 0) + mod[ks[i]]; }
  }

  function findNeighborMajors(world, state, cid, maxMonths, B) {
    var u = U();
    var own = u.ownedNodes(state, cid);
    if (!own.length) { return []; }
    var ids = u.activeIds(world, state);
    var out = [];
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var oid = ids[i];
      if (oid === cid) { continue; }
      var cap = u.capitalOf(state, oid);
      if (cap && R().minBaseDistance(world, cap, own, B) <= maxMonths) { out.push(oid); }
    }
    return out;
  }

  function findNearbyMinors(world, state, cid, maxMonths, B) {
    var u = U();
    var own = u.ownedNodes(state, cid);
    if (!own.length) { return []; }
    var mids = Object.keys(state.war.minors || {}).sort(u.compareIds);
    var out = [];
    var i;
    for (i = 0; i < mids.length; i += 1) {
      var mid = mids[i];
      if (state.war.minors[mid].eliminated) { continue; }
      var cap = world.truth.minorStates[mid].capitalNodeId;
      if (state.nodeOwners[cap] === mid && R().minBaseDistance(world, cap, own, B) <= maxMonths) { out.push(mid); }
    }
    return out;
  }

  /** 決定性評分與抽選單一國家之新戰略方針 */
  function chooseDirective(world, state, cid, rng, B, W, playerCid) {
    var u = U();
    var cd = state.countries[cid];
    var pers = u.personalityOf(world, state, cid);
    var base = W.DIRECTIVE_BASE_WEIGHTS[pers] || W.DIRECTIVE_BASE_WEIGHTS['老成持重'];
    var scores = {};
    W.DIRECTIVE_TYPES.forEach(function (dt) { scores[dt] = base[dt] || 10; });

    var totalNodes = world.map.nodes.length || 1;
    var ownNodes = u.ownedNodes(state, cid);
    var ownShare = ownNodes.length / totalNodes;
    var wars = u.warsOf(state, cid);
    var allies = u.alliesOf(state, cid);
    var neighbors = findNeighborMajors(world, state, cid, W.SIT_NEIGHBOR_REACH_MONTHS, B);
    var minors = findNearbyMinors(world, state, cid, W.SIT_NEIGHBOR_REACH_MONTHS, B);

    // 找未平定之叛變子國
    var rebels = Object.keys(state.dynamicCountries || {}).filter(function (dcid) {
      var dc = state.dynamicCountries[dcid];
      return dc && dc.parentCountryId === cid && state.countries[dcid] && !state.countries[dcid].eliminated;
    }).sort(u.compareIds);

    // 判斷處境
    var enemyNear = state.war.armies.some(function (a) {
      return a.ownerCountryId !== cid && u.activeWar(state, cid, a.ownerCountryId) && state.nodeOwners[a.nodeId] === cid;
    });
    if (wars.length > 0 || enemyNear) { addMods(scores, W.SITUATION_MODS.UNDER_ATTACK); }
    if (rebels.length > 0) { addMods(scores, W.SITUATION_MODS.REBEL_EXISTS); }

    var foodMonths = cd.population > 0 ? cd.foodStock / (cd.population * B.FOOD_PER_CAPITA) : 0;
    if (cd.inFamine || foodMonths < W.SIT_FOOD_TIGHT_MONTHS || cd.publicOrder < W.SIT_ORDER_LOW || cd.treasury < 40) {
      addMods(scores, W.SITUATION_MODS.WEAK_ECONOMY);
    }
    var initTroops = world.truth.countries[cid] ? world.truth.countries[cid].troops : 2000;
    if (cd.troops < initTroops * W.SIT_TROOPS_LOW_RATIO || cd.morale < W.SIT_MORALE_LOW) {
      addMods(scores, W.SITUATION_MODS.WEAK_ARMY);
    }
    if (ownShare >= W.SIT_OVEREXTENDED_SHARE) { addMods(scores, W.SITUATION_MODS.OVEREXTENDED); }

    var hasStrongEnemy = false;
    var hasSnowballNbr = false;
    var weakTarget = null;
    var i;
    for (i = 0; i < neighbors.length; i += 1) {
      var nid = neighbors[i];
      var nCd = state.countries[nid];
      if (!nCd || nCd.eliminated) { continue; }
      var nShare = u.ownedNodes(state, nid).length / totalNodes;
      if (nShare >= W.SIT_SNOWBALL_SHARE) { hasSnowballNbr = true; }
      if (Game.Diplomacy.isHostilePair(world, state, cid, nid) && nCd.troops > cd.troops * W.SIT_STRONG_ENEMY_RATIO) {
        hasStrongEnemy = true;
      }
      var nInit = world.truth.countries[nid] ? world.truth.countries[nid].troops : 2000;
      if (!u.activeTruce(state, cid, nid) && !u.allianceBetween(state, cid, nid) &&
          (nCd.troops < nInit * W.OPPORTUNITY_WEAK_RATIO || cd.troops >= nCd.troops * W.SIT_AMBITION_ADV_RATIO)) {
        if (!weakTarget || nCd.troops < (state.countries[weakTarget] ? state.countries[weakTarget].troops : 999999)) {
          weakTarget = nid;
        }
      }
    }
    if (hasStrongEnemy && allies.length < W.SIT_STRONG_ENEMY_ALLIES_MAX) { addMods(scores, W.SITUATION_MODS.STRONG_ENEMY); }
    if (hasSnowballNbr) { addMods(scores, W.SITUATION_MODS.SNOWBALL_NEIGHBOR); }
    if (weakTarget) { addMods(scores, W.SITUATION_MODS.NEIGHBOR_WEAK); }
    if (world.truth.countries[cid] && world.truth.countries[cid].expansionist && (weakTarget || minors.length > 0)) {
      addMods(scores, W.SITUATION_MODS.AMBITION_TARGET);
    }
    if (wars.length === 0 && !cd.inFamine && !hasStrongEnemy && !weakTarget) {
      addMods(scores, W.SITUATION_MODS.PEACEFUL);
    }

    // 挑選各方針對應目標與可行性遮罩（A1：依鄰國覬覦分數加權抽選弱勢／適攻對象）
    var expandTarget = weakTarget || (minors.length > 0 ? minors[0] : null);
    if (Game.Pressure && Game.Pressure._covet && weakTarget) {
      var covPicked = Game.Pressure._covet.pickCovetTarget(world, state, cid, playerCid || null, rng, B, W);
      if (covPicked && covPicked.targetCountryId) {
        var tCovCd = state.countries[covPicked.targetCountryId];
        var tCovInit = world.truth.countries[covPicked.targetCountryId] ? world.truth.countries[covPicked.targetCountryId].troops : 2000;
        if (tCovCd && (tCovCd.troops < tCovInit * W.OPPORTUNITY_WEAK_RATIO || cd.troops >= tCovCd.troops * W.SIT_AMBITION_ADV_RATIO)) {
          expandTarget = covPicked.targetCountryId;
        }
      }
    }
    if (expandTarget === playerCid && Game.Pressure && Game.Pressure._covet && !Game.Pressure._covet.canThreatenPlayer(state, cid, playerCid)) {
      expandTarget = minors.length > 0 ? minors[0] : null;
    }
    var allyCandidates = neighbors.filter(function (x) {
      return !u.allianceBetween(state, cid, x) && !u.activeWar(state, cid, x) && u.alliesOf(state, x).length < W.MAX_ACTIVE_ALLIANCES;
    });
    if (rebels.length === 0) { scores.SUPPRESS_REBEL = 0; }
    if (!expandTarget || ownShare >= W.SNOWBALL_MAX_SHARE - 0.05) { scores.EXPAND = 0; }
    if (allies.length >= W.MAX_ACTIVE_ALLIANCES || allyCandidates.length === 0) { scores.SEEK_ALLY = 0; }

    var valid = W.DIRECTIVE_TYPES.filter(function (dt) { return scores[dt] > 0; });
    if (valid.length === 0) { valid = ['WAIT_OPPORTUNITY']; scores.WAIT_OPPORTUNITY = 10; }
    var picked = rng.weightedPick(valid, function (dt) { return Math.pow(Math.max(1, scores[dt]), W.SCORE_WEIGHT_EXP); });

    var targetId = null;
    if (picked === 'EXPAND') { targetId = expandTarget; }
    else if (picked === 'SUPPRESS_REBEL') { targetId = rebels[0]; }
    else if (picked === 'SEEK_ALLY') { targetId = rng.pick(allyCandidates); }

    return { type: picked, targetCountryId: targetId, scores: scores };
  }

  Game.Directive._score = { chooseDirective: chooseDirective, findNeighborMajors: findNeighborMajors };
})(window.Game);
