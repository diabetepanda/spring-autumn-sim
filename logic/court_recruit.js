/**
 * logic/court_recruit.js
 * 第三階段每年人才池、每季毛遂自薦與大臣暗訪調查結算（從 court_commands.js 拆出以保單檔 <= 400 行）。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function padSeq(prefix, n) {
    var s = String(n);
    while (s.length < 4) { s = '0' + s; }
    return prefix + s;
  }

  function findMinister(courtC, ministerId) {
    if (!courtC || !Array.isArray(courtC.ministers)) { return null; }
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      if (courtC.ministers[i].id === ministerId) { return courtC.ministers[i]; }
    }
    return null;
  }

  function pickIdentity(rng, probs) {
    var r = rng.next();
    if (r < probs.genuine) { return 'genuine'; }
    if (r < probs.genuine + probs.charlatan) { return 'charlatan'; }
    return 'spy';
  }

  function createCandidate(state, world, countryId, sourceKind, absMonth, rng, CT) {
    var probs = sourceKind === 'self_recommended' ? CT.SELF_REC_IDENTITY_PROBS : CT.TALENT_IDENTITY_PROBS;
    var identity = pickIdentity(rng, probs);
    var Init = Game.Court._init;
    var used = {};
    var cids = Object.keys(state.court.countries);
    var i;
    for (i = 0; i < cids.length; i += 1) {
      var cc = state.court.countries[cids[i]];
      used[cc.ruler.name] = true;
      cc.ministers.forEach(function (m) { used[m.name] = true; });
    }
    var name = Init.nextUniquePersonName(rng, used, null);
    var surname = Init.extractSurname(name);
    var archetype = identity === 'spy' ? 'TWO_FACED'
      : (identity === 'charlatan' ? 'GREEDY_VILLAIN' : rng.pick(['DEEP_STRATEGIST', 'LOYAL_UPRIGHT', 'FIERCE_GENERAL', 'SMOOTH_VETERAN']));
    var resumes = [
      '曾遊學列國，熟稔典章兵法。',
      '出身邊邑舊族，久歷地方治務。',
      '門下多賓客，自言通曉縱橫之術。',
      '少習弓馬兵略，曾於鄉邑禦盜有功。'
    ];
    var foreignPool = Object.keys(world.public.countries).filter(function (x) { return x !== countryId; });
    var spyMaster = identity === 'spy' && foreignPool.length > 0 ? rng.pick(foreignPool) : null;

    state.court.talentStats.totalGenerated += 1;
    state.court.talentStats[identity] = (state.court.talentStats[identity] || 0) + 1;

    var cid = padSeq('CD_', state.court.nextSeq.candidate);
    state.court.nextSeq.candidate += 1;
    return {
      candidateId: cid, countryId: countryId, sourceKind: sourceKind,
      name: name, clanName: surname + '氏', age: rng.int(22, 48),
      publicResume: rng.pick(resumes),
      createdAbsMonth: absMonth, expireAbsMonth: absMonth + CT.SELF_REC_EXPIRE_MONTHS, status: 'pending',
      trueIdentity: identity, trueArchetype: archetype, spyMasterCountryId: spyMaster
    };
  }

  function stepRecruitmentMonth(state, world, playerCountryId, year, month, absMonth, CT, suppressRandom) {
    var i;
    for (i = 0; i < state.court.candidates.length; i += 1) {
      var cand = state.court.candidates[i];
      if (cand.status === 'pending' && absMonth >= cand.expireAbsMonth) { cand.status = 'expired'; }
    }
    if (suppressRandom) { return; }

    var rootRng = Game.RNG.createRng(world.meta.actualSeed);
    if (month === 1 || (year === 1 && month === Game.Balance.DEFAULT_CONST.START_MONTH)) {
      var yearRng = rootRng.fork('talent:' + String(year));
      var count = yearRng.int(CT.TALENT_POOL_PER_YEAR_MIN, CT.TALENT_POOL_PER_YEAR_MAX);
      for (i = 0; i < count; i += 1) {
        state.court.candidates.push(createCandidate(state, world, playerCountryId, 'talent_pool', absMonth, yearRng.fork('tp' + i), CT));
      }
    }
    if (month % 3 === 0) {
      var qRng = rootRng.fork('selfrec:' + String(year) + ':' + String(month));
      if (qRng.bool(CT.SELF_REC_QUARTERLY_PROB)) {
        state.court.candidates.push(createCandidate(state, world, playerCountryId, 'self_recommended', absMonth, qRng, CT));
      }
    }
    if (state.court.candidates.length > 40) {
      state.court.candidates = state.court.candidates.filter(function (c) {
        return c.status === 'pending' || (absMonth - c.createdAbsMonth) <= 24;
      });
    }
  }

  function stepInvestigationsMonth(state, world, settledYear, settledMonth, settledAbsMonth, rng, CT) {
    var completed = [];
    var i;
    for (i = 0; i < state.court.investigations.length; i += 1) {
      var inv = state.court.investigations[i];
      if (inv.status !== 'active' || inv.completeAbsMonth > settledAbsMonth) { continue; }
      var courtC = state.court.countries[inv.countryId];
      var target = findMinister(courtC, inv.targetMinisterId);
      var investigator = findMinister(courtC, inv.investigatorMinisterId);
      inv.status = 'completed';
      inv.completedAt = { year: settledYear, month: settledMonth };

      if (!target || !investigator || investigator.status !== 'active') {
        inv.conclusion = '原派調查官已離任或對象不在職，查無定論。';
        inv.isTruthful = true;
        completed.push(inv);
        continue;
      }

      var tieVal = investigator.ties[target.id] || 0;
      var sameMaster = Boolean(investigator.foreignTie && target.foreignTie &&
        investigator.foreignTie.countryId === target.foreignTie.countryId);
      var lowIntegrity = investigator.integrity < CT.LIE_INTEGRITY_THRESHOLD;
      var willLie = sameMaster || (lowIntegrity && (tieVal >= 45 || tieVal <= -40 || rng.bool(0.35)));

      var hasRealRisk = target.loyalty <= 38 || target.ambition >= 70 || Boolean(target.foreignTie);
      var hasForeign = Boolean(target.foreignTie);
      var reportRisk = hasRealRisk;
      var reportForeign = hasForeign;
      if (willLie) {
        if (tieVal >= 45 || sameMaster) {
          reportRisk = false;
          reportForeign = false;
        } else {
          reportRisk = !hasRealRisk;
          reportForeign = !hasForeign;
        }
      }

      var parts = [];
      parts.push(reportRisk ? '此人忠誠可疑，似懷異志。' : '觀其平日言行，忠謹尚無顯著異常。');
      parts.push(reportForeign ? '暗訪所見，疑與外國使節有私下往來。' : '查無私通外國實據。');
      inv.conclusion = investigator.name + '密報（查核' + target.name + '）：' + parts.join('');
      inv.isTruthful = (reportRisk === hasRealRisk) && (reportForeign === hasForeign);
      completed.push(inv);
    }
    return completed;
  }

  Game.Court._recruit = {
    stepRecruitmentMonth: stepRecruitmentMonth,
    stepInvestigationsMonth: stepInvestigationsMonth
  };
})(window.Game);
