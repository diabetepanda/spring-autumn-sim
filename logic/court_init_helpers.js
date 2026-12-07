/**
 * logic/court_init_helpers.js
 * 朝廷初始化共用純輔助函式（從 court_init.js 拆出以維持單檔 <= 400 行）。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function clampInt(val, minV, maxV) {
    var n = Math.round(val);
    return n < minV ? minV : (n > maxV ? maxV : n);
  }

  function extractSurname(fullName) {
    var twoChar = ['公孫', '仲孫', '叔孫', '季孫', '百里', '司徒', '司空', '東門', '西門', '南宮', '北郭', '軒轅', '赫連', '慕容', '端木', '澹臺', '令狐', '宇文', '拓跋', '顓頊'];
    var i;
    for (i = 0; i < twoChar.length; i += 1) {
      if (fullName.indexOf(twoChar[i]) === 0) { return twoChar[i]; }
    }
    return fullName ? fullName.slice(0, 1) : '公孫';
  }

  function pickWeightedArchetype(rng, CT) {
    var keys = CT.ARCHETYPE_KEYS;
    var total = 0;
    var i;
    for (i = 0; i < keys.length; i += 1) { total += CT.ARCHETYPES[keys[i]].weight; }
    var roll = rng.next() * total;
    var acc = 0;
    for (i = 0; i < keys.length; i += 1) {
      acc += CT.ARCHETYPES[keys[i]].weight;
      if (roll < acc) { return keys[i]; }
    }
    return keys[0];
  }

  function nextUniquePersonName(rng, usedNames, forceSurname) {
    var naming = Game.Naming.createNamingContext(rng.fork('nm'));
    var attempt = 0;
    while (attempt < 200) {
      attempt += 1;
      var raw = naming.nextRulerName();
      var name = forceSurname ? (forceSurname + raw.slice(extractSurname(raw).length)) : raw;
      if (!usedNames[name]) {
        usedNames[name] = true;
        return name;
      }
    }
    var fallback = (forceSurname || '公孫') + '子' + String(Object.keys(usedNames).length + 1);
    usedNames[fallback] = true;
    return fallback;
  }

  function buildMinisterFromArchetype(params, rng, CT) {
    var spec = CT.ARCHETYPES[params.archetype];
    var age = params.age !== undefined
      ? params.age
      : rng.int(CT.MINISTER_INIT_AGE_RANGE[0], CT.MINISTER_INIT_AGE_RANGE[1]);
    return {
      id: params.id,
      countryId: params.countryId,
      name: params.name,
      title: params.title,
      age: age,
      status: 'active',
      clanId: params.clanId,
      clanName: params.clanName,
      isRoyalBrother: Boolean(params.isRoyalBrother),
      linkedHeirId: params.linkedHeirId || null,
      publicImage: spec.publicImage,
      publicResume: params.publicResume || ('世居' + params.clanName + '，久歷朝政。'),
      fiefNodeIds: [],
      fiefExpandedAtAbsMonth: null,
      reportStats: { correct: 0, wrong: 0, unverified: 0 },
      coupLockUntilAbsMonth: null,
      endedAtAbsMonth: null,
      signLedger: {},
      trueArchetype: params.archetype,
      trueIdentity: 'genuine',
      ability: rng.int(spec.ability[0], spec.ability[1]),
      loyalty: rng.int(spec.loyalty[0], spec.loyalty[1]),
      ambition: rng.int(spec.ambition[0], spec.ambition[1]),
      integrity: rng.int(spec.integrity[0], spec.integrity[1]),
      troopShare: 0,
      _troopWeight: rng.int(spec.troopWeight[0], spec.troopWeight[1]),
      grievance: rng.int(spec.grievance[0], spec.grievance[1]),
      ties: {},
      foreignTie: null,
      rebelPressure: 0,
      punishedAtAbsMonth: null
    };
  }

  function normalizeTroopShares(ministers, targetTotal) {
    var sumW = 0;
    var i;
    for (i = 0; i < ministers.length; i += 1) {
      sumW += Math.max(1, ministers[i]._troopWeight || 1);
    }
    var assigned = 0;
    for (i = 0; i < ministers.length; i += 1) {
      var share = Math.round((Math.max(1, ministers[i]._troopWeight || 1) / sumW) * targetTotal);
      ministers[i].troopShare = clampInt(share, 0, 100);
      assigned += ministers[i].troopShare;
      delete ministers[i]._troopWeight;
    }
    while (assigned > 100) {
      var maxIdx = 0;
      for (i = 1; i < ministers.length; i += 1) {
        if (ministers[i].troopShare > ministers[maxIdx].troopShare) { maxIdx = i; }
      }
      ministers[maxIdx].troopShare -= 1;
      assigned -= 1;
    }
  }

  Game.Court._initHelpers = {
    compareIds: compareIds,
    clampInt: clampInt,
    extractSurname: extractSurname,
    pickWeightedArchetype: pickWeightedArchetype,
    nextUniquePersonName: nextUniquePersonName,
    buildMinisterFromArchetype: buildMinisterFromArchetype,
    normalizeTroopShares: normalizeTroopShares
  };
})(window.Game);
