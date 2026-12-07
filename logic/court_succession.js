/**
 * logic/court_succession.js
 * 第三階段繼承與年齡死亡系統：
 * - 國君、繼承人與大臣每年長一歲；依年齡分段月死亡機率判定自然死亡。
 * - 國君死亡必有繼位者（嫡長子 → 其他子 → 兄弟 → 宗室旁支兜底），任何時刻無無主之國。
 * - 幼主（age < ADULT_AGE）由權勢最高大臣攝政，同時標記為叛變機會事件。
 * - 玩家國君死亡時無縫改操作繼位者；新增 RULER_DEATH 事件與 AI 重新決策觸發點。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function getMonthlyDeathProb(age, CT) {
    var bands = CT.MONTHLY_DEATH_PROB_BY_AGE;
    var i;
    for (i = 0; i < bands.length; i += 1) {
      if (age >= bands[i].minAge && age <= bands[i].maxAge) {
        return bands[i].prob;
      }
    }
    return bands[bands.length - 1].prob;
  }

  function findMostPowerfulMinister(courtC) {
    var actives = (courtC.ministers || []).filter(function (m) { return m.status === 'active'; });
    if (actives.length === 0) { return null; }
    actives.sort(function (a, b) {
      var pa = a.troopShare + a.fiefNodeIds.length * 15 + a.ability * 0.2;
      var pb = b.troopShare + b.fiefNodeIds.length * 15 + b.ability * 0.2;
      if (pb !== pa) { return pb - pa; }
      return compareIds(a.id, b.id);
    });
    return actives[0];
  }

  function ensureHeirsExist(courtC, rng, CT) {
    var aliveHeirs = (courtC.heirs || []).filter(function (h) { return h.alive; });
    if (aliveHeirs.length > 0) {
      return;
    }
    var Init = Game.Court._init;
    var used = {};
    used[courtC.ruler.name] = true;
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) { used[courtC.ministers[i].name] = true; }
    var surname = Init.extractSurname(courtC.ruler.name);
    var newAge = courtC.ruler.age >= 22 ? rng.int(1, Math.max(2, courtC.ruler.age - 18)) : rng.int(CT.ADULT_AGE, 35);
    courtC.heirs.push({
      id: 'H_' + courtC.countryId + '_' + String(courtC.heirs.length + 1),
      name: Init.nextUniquePersonName(rng, used, surname),
      relation: courtC.ruler.age >= 22 ? 'eldest_son' : 'brother',
      age: newAge,
      clanId: courtC.royalClanId,
      alive: true,
      linkedMinisterId: null
    });
  }

  /**
   * 執行單一國家的君主繼承（必選出繼位者；年幼必設攝政）
   */
  function performSuccession(state, world, cid, settledYear, settledMonth, settledAbsMonth, playerCountryId, travelCache, seqRef, rng, B, T, CT) {
    var courtC = state.court.countries[cid];
    var oldRulerName = courtC.ruler.name;
    var oldRulerAge = courtC.ruler.age;
    var aliveHeirs = (courtC.heirs || []).filter(function (h) { return h.alive; });

    var rankOrder = { eldest_son: 1, other_son: 2, brother: 3 };
    aliveHeirs.sort(function (a, b) {
      var ra = rankOrder[a.relation] || 9;
      var rb = rankOrder[b.relation] || 9;
      if (ra !== rb) { return ra - rb; }
      if (b.age !== a.age) { return b.age - a.age; }
      return compareIds(a.id, b.id);
    });

    var chosen = aliveHeirs[0] || null;
    var newRulerName;
    var newRulerAge;
    if (chosen) {
      chosen.alive = false;
      newRulerName = chosen.name;
      newRulerAge = chosen.age;
      if (chosen.linkedMinisterId) {
        var lm = courtC.ministers.filter(function (m) { return m.id === chosen.linkedMinisterId; })[0];
        if (lm && lm.status === 'active') {
          lm.status = 'dismissed';
          lm.troopShare = 0;
          lm.fiefNodeIds = [];
        }
      }
    } else {
      // 兜底：宗室旁支繼立，確保任何時刻絕無無主之國
      var Init = Game.Court._init;
      var used = {};
      used[oldRulerName] = true;
      var surname = Init.extractSurname(oldRulerName);
      newRulerName = Init.nextUniquePersonName(rng, used, surname);
      newRulerAge = rng.int(CT.ADULT_AGE + 2, 32);
    }

    var isMinor = newRulerAge < CT.ADULT_AGE;
    var regent = isMinor ? findMostPowerfulMinister(courtC) : null;

    var persPool = ['雄猜好戰', '老成持重', '深沉多謀', '剛愎自用', '仁厚守禮', '陰鷙善斷'];
    courtC.ruler = {
      id: 'R_' + cid + '_' + String(settledAbsMonth),
      name: newRulerName,
      age: newRulerAge,
      clanId: courtC.royalClanId,
      personality: rng.pick(persPool),
      reignStartYear: settledYear,
      reignStartMonth: settledMonth,
      isMinor: isMinor,
      isPuppet: false,
      regentMinisterId: regent ? regent.id : null
    };

    if (state.dynamicCountries && state.dynamicCountries[cid]) {
      state.dynamicCountries[cid].rulerName = newRulerName;
    }

    ensureHeirsExist(courtC, rng, CT);

    var Ev = Game.Turn._events;
    var ev = Ev.createTruthEvent({
      type: T.EVENT_TYPES.RULER_DEATH,
      year: settledYear,
      month: settledMonth,
      absMonth: settledAbsMonth,
      countryId: cid,
      severity: 3,
      cause: ['國君自然辭世（享年 ' + oldRulerAge + ' 歲）', isMinor ? '幼主繼位、權臣攝政' : '儲君依法繼位'],
      truthData: {
        oldRulerName: oldRulerName,
        newRulerName: newRulerName,
        newRulerAge: newRulerAge,
        isMinor: isMinor,
        regentMinisterId: regent ? regent.id : null,
        regentName: regent ? regent.name : null
      }
    }, world, state, playerCountryId, travelCache, seqRef, B, T);

    return ev;
  }

  /**
   * 單月年齡增長（每年第 1 月長 1 歲）、自然死亡與繼承檢查
   */
  function stepSuccessionMonth(state, world, settledYear, settledMonth, settledAbsMonth, playerCountryId, travelCache, seqRef, rng, B, T, CT, suppressRandom) {
    var cids = Object.keys(state.court.countries).sort(compareIds);
    var deathEvents = [];
    var opportunitiesByCountry = {};
    var isNewYear = settledMonth === 1;
    var i;
    var j;

    for (i = 0; i < cids.length; i += 1) {
      var cid = cids[i];
      if (state.countries[cid] && state.countries[cid].eliminated) { continue; }
      var courtC = state.court.countries[cid];
      var cRng = rng.fork('succ:' + cid);

      // 1. 每年 1 月全體長 1 歲；幼主成年時自動解除一般攝政（傀儡除外）
      if (isNewYear) {
        courtC.ruler.age += 1;
        if (courtC.ruler.isMinor && courtC.ruler.age >= CT.ADULT_AGE) {
          courtC.ruler.isMinor = false;
          if (!courtC.ruler.isPuppet) {
            courtC.ruler.regentMinisterId = null;
          }
        }
        for (j = 0; j < courtC.heirs.length; j += 1) {
          if (courtC.heirs[j].alive) { courtC.heirs[j].age += 1; }
        }
        for (j = 0; j < courtC.ministers.length; j += 1) {
          if (courtC.ministers[j].status === 'active') { courtC.ministers[j].age += 1; }
        }
      }

      if (suppressRandom) {
        continue;
      }

      // 2. 國君月死亡檢定
      if (cRng.bool(getMonthlyDeathProb(courtC.ruler.age, CT))) {
        var dEv = performSuccession(
          state, world, cid, settledYear, settledMonth, settledAbsMonth,
          playerCountryId, travelCache, seqRef, cRng, B, T, CT
        );
        deathEvents.push(dEv);
        opportunitiesByCountry[cid] = 'RULER_DEATH';
      } else if (courtC.ruler.isMinor) {
        opportunitiesByCountry[cid] = 'MINOR_RULER';
      }

      // 3. 在職大臣月死亡檢定（若傀儡攝政死亡，解除國君傀儡狀態）
      for (j = 0; j < courtC.ministers.length; j += 1) {
        var m = courtC.ministers[j];
        if (m.status !== 'active') { continue; }
        if (cRng.bool(getMonthlyDeathProb(m.age, CT))) {
          m.status = 'dead';
          m.endedAtAbsMonth = settledAbsMonth;
          m.troopShare = 0;
          m.fiefNodeIds = [];
          m.ties = {};
          m.signLedger = {};
          if (courtC.ruler.regentMinisterId === m.id) {
            courtC.ruler.regentMinisterId = null;
            courtC.ruler.isPuppet = false;
            if (courtC.ruler.isMinor) {
              var nextReg = findMostPowerfulMinister(courtC);
              courtC.ruler.regentMinisterId = nextReg ? nextReg.id : null;
            }
          }
        }
      }

      // 4. 繼承人死亡與補齊
      for (j = 0; j < courtC.heirs.length; j += 1) {
        if (courtC.heirs[j].alive && cRng.bool(getMonthlyDeathProb(courtC.heirs[j].age, CT))) {
          courtC.heirs[j].alive = false;
        }
      }
      ensureHeirsExist(courtC, cRng, CT);
    }

    return {
      deathEvents: deathEvents,
      opportunitiesByCountry: opportunitiesByCountry
    };
  }

  Game.Court._succession = {
    getMonthlyDeathProb: getMonthlyDeathProb,
    findMostPowerfulMinister: findMostPowerfulMinister,
    performSuccession: performSuccession,
    stepSuccessionMonth: stepSuccessionMonth
  };
})(window.Game);
