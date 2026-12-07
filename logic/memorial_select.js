/**
 * logic/memorial_select.js
 * 從 memorial_engine.js 拆出：奏章模板資格判定（isTemplateEligible）與上奏者／反對者選取（pickRolesForTemplate）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function pickRolesForTemplate(tpl, world, state, cid, actives, rng, CT) {
    if (actives.length < 2) { return null; }
    var U = Game.War._util;
    var proposer = null;
    var opponent = null;
    var targetCountryId = null;
    var isSchemer = false;
    var i;

    if (tpl.id === 'C01') {
      var bestPair = null;
      var minTie = -24;
      for (i = 0; i < actives.length; i += 1) {
        var j;
        for (j = i + 1; j < actives.length; j += 1) {
          var tv = actives[i].ties[actives[j].id] || 0;
          if (tv < minTie) { minTie = tv; bestPair = [actives[i], actives[j]]; }
        }
      }
      if (!bestPair) { return null; }
      proposer = bestPair[0];
      opponent = bestPair[1];
      isSchemer = opponent.loyalty >= 55 && opponent.ambition < 65 && !opponent.foreignTie;
    } else if (tpl.id === 'P03') {
      var heavies = actives.filter(function (m) {
        return m.troopShare >= 28 && !(m.coupLockUntilAbsMonth && state.absMonth < m.coupLockUntilAbsMonth);
      });
      if (heavies.length === 0) { return null; }
      opponent = heavies[0];
      var othersH = actives.filter(function (m) { return m.id !== opponent.id; });
      proposer = othersH.sort(function (a, b) { return (a.ties[opponent.id] || 0) - (b.ties[opponent.id] || 0); })[0];
    } else if (tpl.id === 'C04') {
      var spies = actives.filter(function (m) { return Boolean(m.foreignTie); });
      if (spies.length > 0 && rng.bool(0.65)) {
        opponent = rng.pick(spies);
        proposer = rng.pick(actives.filter(function (m) { return m.id !== opponent.id; }));
        isSchemer = false;
      } else {
        var accusers = actives.filter(function (m) { return m.integrity < CT.LIE_INTEGRITY_THRESHOLD; });
        if (accusers.length === 0) { return null; }
        proposer = rng.pick(accusers);
        opponent = rng.pick(actives.filter(function (m) { return m.id !== proposer.id; }));
        isSchemer = !Boolean(opponent.foreignTie);
      }
    } else {
      var matchRole = function (role, pool) {
        if (role === 'military') { return pool.filter(function (m) { return m.factionId === 'military' || m.troopShare >= 15; }); }
        if (role === 'civil') { return pool.filter(function (m) { return m.title === '太宰' || m.title === '司徒' || m.title === '司空' || m.factionId === 'scholar'; }); }
        if (role === 'loyal') { return pool.filter(function (m) { return m.publicImage === '忠直之臣' || m.factionId === 'scholar' || m.factionId === 'royal'; }); }
        if (role === 'elder') { return pool.filter(function (m) { return m.age >= 45 || m.publicImage === '圓滑老臣'; }); }
        if (role === 'clan') { return pool.filter(function (m) { return m.factionId === 'clan'; }); }
        if (role === 'royal') { return pool.filter(function (m) { return m.factionId === 'royal'; }); }
        if (role === 'non_royal') { return pool.filter(function (m) { return m.factionId !== 'royal'; }); }
        if (role === 'ambitious') { return pool.filter(function (m) { return m.ambition >= 45 || m.troopShare >= 15; }); }
        if (role === 'schemer_or_loyal' || role === 'schemer_or_ambitious') {
          var sch = pool.filter(function (m) { return m.integrity < CT.LIE_INTEGRITY_THRESHOLD; });
          if (sch.length > 0 && rng.bool(0.45)) { return sch; }
          return pool;
        }
        if (role === 'diplomat_or_spy' || role === 'elder_or_spy') {
          var sp = pool.filter(function (m) { return Boolean(m.foreignTie); });
          if (sp.length > 0 && rng.bool(0.55)) { return sp; }
          return pool;
        }
        return pool;
      };
      var pPool = matchRole(tpl.proposerRole, actives);
      proposer = rng.pick(pPool.length > 0 ? pPool : actives);
      var rem = actives.filter(function (m) { return m.id !== proposer.id; });
      var oPool = matchRole(tpl.opponentRole, rem);
      opponent = rng.pick(oPool.length > 0 ? oPool : rem);
      if (tpl.schemerCapable) {
        isSchemer = tpl.category === 'DIP' ? Boolean(proposer.foreignTie) : (proposer.integrity < CT.LIE_INTEGRITY_THRESHOLD);
      }
    }

    if (tpl.category === 'DIP') {
      var othersC = U.activeIds(world, state).filter(function (x) { return x !== cid; });
      if (tpl.id === 'D04') {
        var rebs = othersC.filter(function (x) {
          return state.dynamicCountries && state.dynamicCountries[x] &&
            (state.war.recognizedRebels[cid] || []).indexOf(x) === -1;
        });
        if (rebs.length === 0) { return null; }
        targetCountryId = rng.pick(rebs);
      } else if (tpl.id === 'D01') {
        var nonAlly = othersC.filter(function (x) { return !U.activeWar(state, cid, x) && !U.allianceBetween(state, cid, x); });
        if (nonAlly.length === 0) { return null; }
        targetCountryId = (proposer.foreignTie && nonAlly.indexOf(proposer.foreignTie.countryId) !== -1)
          ? proposer.foreignTie.countryId : rng.pick(nonAlly);
      } else {
        var foes = othersC.filter(function (x) { return !U.activeWar(state, cid, x); });
        if (foes.length === 0) { return null; }
        targetCountryId = rng.pick(foes);
      }
    }

    return { proposer: proposer, opponent: opponent, targetCountryId: targetCountryId, isSchemer: isSchemer };
  }

  function isTemplateEligible(tpl, world, state, cid, month, absMonth, actives, B, W, EC) {
    var cd = state.countries[cid];
    if (!cd || cd.eliminated || actives.length < 2) { return false; }
    var mem = Game.Exp4ap._memEngine.ensureMemorialsState(state);
    var last = mem.cooldowns[tpl.id];
    if (typeof last === 'number' && (absMonth - last) < EC.MEMORIAL_TEMPLATE_COOLDOWN) { return false; }
    if (mem.active.some(function (a) { return a.templateId === tpl.id; })) { return false; }

    var U = Game.War._util;
    var consume = Math.max(1, cd.population * B.FOOD_PER_CAPITA);
    var foodMonths = cd.foodStock / consume;
    var mTax = Game.War._economy.countryMonthlyTax(state, cid, W);
    var upkeep = Math.round((cd.troops / 1000) * W.ARMY_UPKEEP_TREASURY_PER_1K);

    if (tpl.id === 'M01') { return cd.treasury >= 60 && cd.troops < Math.floor(cd.population * W.MAX_TROOPS_PER_POP * 0.9); }
    if (tpl.id === 'M02') { return cd.treasury >= 60 && U.ownedNodes(state, cid).length >= 1; }
    if (tpl.id === 'M03') { return cd.foodStock >= 600 && cd.morale <= 85; }
    if (tpl.id === 'M04') { return U.warsOf(state, cid).length === 0 && cd.troops >= 800 && upkeep >= mTax * 0.35; }
    if (tpl.id === 'F01') { return cd.treasury < Math.max(220, mTax * 8); }
    if (tpl.id === 'F02') { return cd.publicOrder < 78 || (cd.lastTaxAbs !== null && (absMonth - cd.lastTaxAbs) <= 8); }
    if (tpl.id === 'F03') { return cd.foodStock > 300 && actives.length >= 3; }
    if (tpl.id === 'F04') { return month >= 2 && month <= 7 && cd.treasury >= 40; }
    if (tpl.id === 'P01') {
      var held = {};
      actives.forEach(function (m) { m.fiefNodeIds.forEach(function (nid) { held[nid] = true; }); });
      return U.ownedNodes(state, cid).some(function (nid) { return state.nodeTypes[nid] !== '都' && !held[nid]; });
    }
    if (tpl.id === 'P02') { return actives.reduce(function (s, m) { return s + m.troopShare; }, 0) <= 92; }
    if (tpl.id === 'P03') { return actives.some(function (m) { return m.troopShare >= 28; }); }
    if (tpl.id === 'P04') { return cd.treasury >= 35 && (cd.morale < 78 || U.warsOf(state, cid).length > 0); }
    if (tpl.id === 'D01') { return U.alliesOf(state, cid).length < W.MAX_ACTIVE_ALLIANCES; }
    if (tpl.id === 'D02') { return cd.treasury >= 40; }
    if (tpl.id === 'D03') { return true; }
    if (tpl.id === 'D04') { return Object.keys(state.dynamicCountries || {}).length > 0; }
    if (tpl.id === 'S01') { return cd.inFamine || foodMonths < 8 || cd.publicOrder < 72; }
    if (tpl.id === 'S02') { return month === 11 || month === 12 || month === 1 || cd.publicOrder < 74; }
    if (tpl.id === 'S03') { return month >= 7 && month <= 11; }
    if (tpl.id === 'S04') { return foodMonths < 10 || cd.publicOrder < 72; }
    if (tpl.id === 'C01') { return actives.length >= 3; }
    if (tpl.id === 'C02') {
      var rCnt = actives.filter(function (m) { return m.factionId === 'royal'; }).length;
      return rCnt >= 1 && (actives.length - rCnt) >= 1;
    }
    if (tpl.id === 'C03') { return actives.length >= 4; }
    if (tpl.id === 'C04') { return actives.length >= 3; }
    return true;
  }

  Game.Exp4ap._memSelect = {
    pickRolesForTemplate: pickRolesForTemplate,
    isTemplateEligible: isTemplateEligible
  };
})(window.Game);
