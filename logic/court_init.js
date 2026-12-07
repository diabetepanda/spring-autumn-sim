/**
 * logic/court_init.js
 * 第三階段開局朝廷生成（D-025）：
 * - 以 rng.fork('court_init') 決定性派生每個主要國家的國君、繼承人與 5~9 位大臣。
 * - 不改世界生成，GENERATOR_VERSION 維持 '1.0.0'；背景小邦不生成朝廷（D-022）。
 * - 嚴格與第一階段 truth.countries[cid].internalRisks 一致。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function initCountryCourt(cid, countryInfo, nonCapitalNodes, otherMajorIds, risks, rng, usedNames, CT, startYear, startMonth) {
    var H = Game.Court._initHelpers;
    var royalSurname = H.extractSurname(countryInfo.rulerName);
    var royalClanId = 'CLAN_' + cid + '_ROYAL';
    var royalClanName = royalSurname + '氏';

    var hasRegentRisk = false;
    var hasSuccRisk = false;
    var hasClanRisk = false;
    var hasUnrestRisk = false;
    var rIdx;
    for (rIdx = 0; rIdx < risks.length; rIdx += 1) {
      var tag = risks[rIdx] && risks[rIdx].clueTag;
      if (tag === 'risk_regent') { hasRegentRisk = true; }
      if (tag === 'risk_succession') { hasSuccRisk = true; }
      if (tag === 'risk_clan') { hasClanRisk = true; }
      if (tag === 'risk_unrest') { hasUnrestRisk = true; }
    }

    var rulerAge = rng.int(CT.RULER_INIT_AGE_RANGE[0], CT.RULER_INIT_AGE_RANGE[1]);
    var forceMinorRuler = false;
    if (hasSuccRisk) {
      if (rng.bool(0.5)) {
        rulerAge = rng.int(CT.RISK_SUCC_OLD_RULER_MIN, 64);
      } else {
        rulerAge = rng.int(8, CT.ADULT_AGE - 1);
        forceMinorRuler = true;
      }
    }

    var ruler = {
      id: 'R_' + cid + '_01',
      name: countryInfo.rulerName,
      age: rulerAge,
      clanId: royalClanId,
      personality: countryInfo.personality || null,
      reignStartYear: startYear,
      reignStartMonth: startMonth,
      isMinor: rulerAge < CT.ADULT_AGE,
      isPuppet: false,
      regentMinisterId: null
    };

    var heirs = [];
    var hSeq = 1;
    if (!forceMinorRuler) {
      var eldestAge = hasSuccRisk
        ? rng.int(5, CT.ADULT_AGE - 2)
        : H.clampInt(rulerAge - rng.int(18, 25), 4, Math.max(4, rulerAge - 16));
      heirs.push({
        id: 'H_' + cid + '_0' + String(hSeq),
        name: H.nextUniquePersonName(rng, usedNames, royalSurname),
        relation: 'eldest_son',
        age: eldestAge,
        clanId: royalClanId,
        alive: true,
        linkedMinisterId: null
      });
      hSeq += 1;
      if (rng.bool(0.65) && eldestAge >= 6) {
        heirs.push({
          id: 'H_' + cid + '_0' + String(hSeq),
          name: H.nextUniquePersonName(rng, usedNames, royalSurname),
          relation: 'other_son',
          age: H.clampInt(eldestAge - rng.int(2, 5), 1, Math.max(1, eldestAge - 1)),
          clanId: royalClanId,
          alive: true,
          linkedMinisterId: null
        });
        hSeq += 1;
      }
    }

    var brotherHeir = null;
    if (hasSuccRisk || forceMinorRuler || rng.bool(0.6)) {
      var broAge = forceMinorRuler
        ? rng.int(CT.ADULT_AGE + 4, 34)
        : H.clampInt(rulerAge - rng.int(2, 7), CT.ADULT_AGE + 2, 55);
      brotherHeir = {
        id: 'H_' + cid + '_0' + String(hSeq),
        name: H.nextUniquePersonName(rng, usedNames, royalSurname),
        relation: 'brother',
        age: broAge,
        clanId: royalClanId,
        alive: true,
        linkedMinisterId: null
      };
      heirs.push(brotherHeir);
    }

    var mCount = rng.int(CT.MINISTER_COUNT_MIN, CT.MINISTER_COUNT_MAX);
    var forcedSlots = [];
    if (hasRegentRisk) { forcedSlots.push('RISK_REGENT'); }
    if (hasSuccRisk && brotherHeir) { forcedSlots.push('RISK_SUCC_BROTHER'); }
    if (hasClanRisk) { forcedSlots.push('RISK_CLAN'); }
    if (hasUnrestRisk) { forcedSlots.push('RISK_UNREST'); }

    var ministers = [];
    var clanPool = [
      { id: royalClanId, name: royalClanName, surname: royalSurname },
      { id: 'CLAN_' + cid + '_01', name: '東門氏', surname: '東門' },
      { id: 'CLAN_' + cid + '_02', name: '南宮氏', surname: '南宮' },
      { id: 'CLAN_' + cid + '_03', name: '季孫氏', surname: '季孫' }
    ];
    var i;
    var regentCandidateId = null;
    var priorityFiefIds = [];

    for (i = 0; i < mCount; i += 1) {
      var mId = 'M_' + cid + '_' + (i + 1 < 10 ? '0' : '') + String(i + 1);
      var slot = i < forcedSlots.length ? forcedSlots[i] : null;
      var archetype = H.pickWeightedArchetype(rng, CT);
      var clanObj = rng.pick(clanPool);
      var mName = null;
      var mTitle = CT.MINISTER_TITLES[i % CT.MINISTER_TITLES.length];
      var isBro = false;
      var linkedH = null;
      var customAge;

      if (slot === 'RISK_REGENT') {
        archetype = 'AMBITIOUS_POWER';
        mTitle = rng.bool(0.5) ? '太宰' : '大司馬';
      } else if (slot === 'RISK_SUCC_BROTHER') {
        archetype = 'AMBITIOUS_POWER';
        clanObj = clanPool[0];
        mName = brotherHeir.name;
        mTitle = '公子卿';
        isBro = true;
        linkedH = brotherHeir.id;
        brotherHeir.linkedMinisterId = mId;
        customAge = brotherHeir.age;
      } else if (slot === 'RISK_CLAN') {
        archetype = rng.bool(0.6) ? 'MEDIOCRE_KIN' : 'TWO_FACED';
        clanObj = clanPool[0];
        mTitle = '宗伯';
      } else if (slot === 'RISK_UNREST') {
        archetype = 'GREEDY_VILLAIN';
      } else if (archetype === 'MEDIOCRE_KIN') {
        clanObj = clanPool[0];
      }

      if (!mName) { mName = H.nextUniquePersonName(rng, usedNames, clanObj.surname); }
      var m = H.buildMinisterFromArchetype({
        id: mId, countryId: cid, name: mName, title: mTitle, age: customAge,
        clanId: clanObj.id, clanName: clanObj.name, archetype: archetype,
        isRoyalBrother: isBro, linkedHeirId: linkedH
      }, rng, CT);

      if (slot === 'RISK_REGENT') {
        m.ambition = Math.max(m.ambition, CT.RISK_REGENT_AMBITION_MIN);
        m._troopWeight = 60;
        regentCandidateId = m.id;
        priorityFiefIds.push(m.id);
      } else if (slot === 'RISK_SUCC_BROTHER') {
        m.ambition = Math.max(m.ambition, CT.RISK_SUCC_BROTHER_AMBITION_MIN);
        m.loyalty = Math.min(m.loyalty, CT.RISK_SUCC_BROTHER_LOYALTY_MAX);
        priorityFiefIds.push(m.id);
      } else if (slot === 'RISK_CLAN') {
        m.grievance = Math.max(m.grievance, CT.SIGN_GRIEV_MIN);
        m.ambition = Math.max(m.ambition, CT.RISK_CLAN_AMBITION_MIN);
        m.loyalty = Math.min(m.loyalty, CT.RISK_CLAN_LOYALTY_MAX);
        priorityFiefIds.push(m.id);
      }
      if (hasUnrestRisk) { m.grievance = H.clampInt(m.grievance + CT.RISK_UNREST_GRIEV_BONUS, 0, 100); }
      ministers.push(m);
    }

    var targetTroopTotal = rng.int(CT.INITIAL_TOTAL_TROOP_SHARE_MIN, CT.INITIAL_TOTAL_TROOP_SHARE_MAX);
    H.normalizeTroopShares(ministers, targetTroopTotal);

    if (regentCandidateId) {
      var rc = ministers.filter(function (x) { return x.id === regentCandidateId; })[0];
      if (rc && rc.troopShare < CT.RISK_REGENT_TROOP_MIN) {
        var diff = CT.RISK_REGENT_TROOP_MIN - rc.troopShare;
        rc.troopShare = CT.RISK_REGENT_TROOP_MIN;
        for (i = 0; i < ministers.length && diff > 0; i += 1) {
          if (ministers[i].id !== rc.id && ministers[i].troopShare > 0) {
            var take = Math.min(diff, ministers[i].troopShare);
            ministers[i].troopShare -= take;
            diff -= take;
          }
        }
      }
    }

    var j;
    for (i = 0; i < ministers.length; i += 1) {
      for (j = i + 1; j < ministers.length; j += 1) {
        var baseTie = rng.int(CT.TIE_INIT_MIN, CT.TIE_INIT_MAX);
        if (ministers[i].clanId === ministers[j].clanId) { baseTie += CT.CLAN_SAME_TIE_BONUS; }
        var tVal = H.clampInt(baseTie, -100, 100);
        ministers[i].ties[ministers[j].id] = tVal;
        ministers[j].ties[ministers[i].id] = tVal;
      }
    }

    for (i = 0; i < priorityFiefIds.length; i += 1) {
      var pid = priorityFiefIds[i];
      var pm = ministers.filter(function (x) { return x.id === pid; })[0];
      if (!pm || ministers.length < 2) { continue; }
      var peer = ministers.filter(function (x) { return x.id !== pid; })[0];
      if ((pm.ties[peer.id] || 0) < CT.SIGN_TIE_MIN) {
        var allyTie = rng.int(CT.SIGN_TIE_MIN, 85);
        pm.ties[peer.id] = allyTie;
        peer.ties[pm.id] = allyTie;
      }
    }

    var availNodes = nonCapitalNodes.slice().sort(H.compareIds);
    var mByPriority = ministers.slice().sort(function (a, b) {
      var pa = priorityFiefIds.indexOf(a.id) !== -1 ? 0 : 1;
      var pb = priorityFiefIds.indexOf(b.id) !== -1 ? 0 : 1;
      if (pa !== pb) { return pa - pb; }
      if (b.troopShare !== a.troopShare) { return b.troopShare - a.troopShare; }
      return H.compareIds(a.id, b.id);
    });
    for (i = 0; i < availNodes.length && i < mByPriority.length; i += 1) {
      mByPriority[i].fiefNodeIds.push(availNodes[i]);
    }

    if (otherMajorIds.length > 0) {
      for (i = 0; i < ministers.length; i += 1) {
        var fm = ministers[i];
        if (fm.integrity <= CT.FOREIGN_TIE_INTEGRITY_MAX && rng.bool(CT.FOREIGN_TIE_INIT_PROB_BASE)) {
          fm.foreignTie = { countryId: rng.pick(otherMajorIds), kind: 'bribed' };
        }
      }
    }

    if (ruler.isMinor && ministers.length > 0) {
      var sortedPow = ministers.slice().sort(function (a, b) {
        var pa = a.troopShare + a.fiefNodeIds.length * 15 + a.ability * 0.2;
        var pb = b.troopShare + b.fiefNodeIds.length * 15 + b.ability * 0.2;
        return pb !== pa ? (pb - pa) : H.compareIds(a.id, b.id);
      });
      ruler.regentMinisterId = sortedPow[0].id;
    }

    return {
      countryId: cid, royalClanId: royalClanId, royalClanName: royalClanName,
      ruler: ruler, heirs: heirs, ministers: ministers, clanPunishedAtAbsMonth: {},
      lastRebelAbsMonth: null
    };
  }

  function initCourts(world, B, CT) {
    var H = Game.Court._initHelpers;
    var rootRng = Game.RNG.createRng(world.meta.actualSeed);
    var courtRng = rootRng.fork('court_init');
    var majorIds = Object.keys(world.truth.countries).sort(H.compareIds);
    var usedNames = {};
    var i;
    for (i = 0; i < majorIds.length; i += 1) { usedNames[world.truth.countries[majorIds[i]].rulerName] = true; }

    var nonCapByCountry = {};
    for (i = 0; i < world.map.nodes.length; i += 1) {
      var nd = world.map.nodes[i];
      if (world.truth.countries[nd.owner] && nd.type !== '都') {
        if (!nonCapByCountry[nd.owner]) { nonCapByCountry[nd.owner] = []; }
        nonCapByCountry[nd.owner].push(nd.id);
      }
    }

    var countriesCourt = {};
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var tc = world.truth.countries[cid];
      var others = majorIds.filter(function (x) { return x !== cid; });
      countriesCourt[cid] = initCountryCourt(
        cid, tc, nonCapByCountry[cid] || [], others,
        Array.isArray(tc.internalRisks) ? tc.internalRisks : [],
        courtRng.fork(cid), usedNames, CT, 1, B.START_MONTH
      );
    }

    return {
      countries: countriesCourt,
      reports: [], advices: [], signs: [], candidates: [], investigations: [],
      nextSeq: { report: 1, advice: 1, sign: 1, candidate: 1, inv: 1, minister: 100, country: 1 },
      talentStats: { totalGenerated: 0, genuine: 0, charlatan: 0, spy: 0 },
      rebelStats: { secessions: 0, coups: 0, byCountry: {} }
    };
  }

  Game.Court._init = {
    compareIds: function (a, b) { return Game.Court._initHelpers.compareIds(a, b); },
    clampInt: function (v, a, b) { return Game.Court._initHelpers.clampInt(v, a, b); },
    extractSurname: function (s) { return Game.Court._initHelpers.extractSurname(s); },
    nextUniquePersonName: function (r, u, f) { return Game.Court._initHelpers.nextUniquePersonName(r, u, f); },
    buildMinisterFromArchetype: function (p, r, c) { return Game.Court._initHelpers.buildMinisterFromArchetype(p, r, c); },
    initCountryCourt: initCountryCourt,
    initCourts: initCourts
  };
})(window.Game);
