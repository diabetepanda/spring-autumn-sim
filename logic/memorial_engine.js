/**
 * logic/memorial_engine.js
 * D-037 奏章月度引擎：初始化／舊存檔相容補齊、24 模板觸發篩選、上奏者與反對者選取、
 * 奸臣偽裝變體標記、延遲後果結算與逾期預設後果（全決定性 rng.fork，零 AI、零 DOM）。
 */
(function (Game) {
  'use strict';

  function clampInt(v, lo, hi) {
    var n = Math.round(v);
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function allTemplates() {
    var a = (Game.Exp4ap && Game.Exp4ap._templatesA) || [];
    var b = (Game.Exp4ap && Game.Exp4ap._templatesB) || [];
    var c = (Game.Exp4ap && Game.Exp4ap._audienceTemplates) || [];
    return a.concat(b, c);
  }

  function findTemplateById(id) {
    var list = allTemplates();
    var i;
    for (i = 0; i < list.length; i += 1) {
      if (list[i].id === id) { return list[i]; }
    }
    return null;
  }

  function initMemorialsState() {
    return {
      active: [],
      history: [],
      delayedEffects: [],
      recentNotices: [],
      cooldowns: {},
      stats: {
        totalGenerated: 0,
        byCategory: { MIL: 0, FIN: 0, PER: 0, DIP: 0, DIS: 0, FAC: 0 },
        handled: 0,
        expired: 0
      },
      nextSeq: 1
    };
  }

  function ensureMemorialsState(state) {
    if (!state.memorials || typeof state.memorials !== 'object') {
      state.memorials = initMemorialsState();
    }
    if (!Array.isArray(state.memorials.active)) { state.memorials.active = []; }
    if (!Array.isArray(state.memorials.history)) { state.memorials.history = []; }
    if (!Array.isArray(state.memorials.delayedEffects)) { state.memorials.delayedEffects = []; }
    if (!Array.isArray(state.memorials.recentNotices)) { state.memorials.recentNotices = []; }
    if (!state.memorials.cooldowns) { state.memorials.cooldowns = {}; }
    if (!state.memorials.stats) {
      state.memorials.stats = { totalGenerated: 0, byCategory: { MIL: 0, FIN: 0, PER: 0, DIP: 0, DIS: 0, FAC: 0 }, handled: 0, expired: 0 };
    }
    if (typeof state.memorials.nextSeq !== 'number') { state.memorials.nextSeq = 1; }
    return state.memorials;
  }

  function pushNotice(state, year, month, absMonth, kind, title, detail, EC) {
    var mem = ensureMemorialsState(state);
    var nid = 'MN_' + String(mem.nextSeq);
    mem.nextSeq += 1;
    var shortTitle = title.length > EC.HEADLINE_MAX_CHARS ? (title.slice(0, EC.HEADLINE_MAX_CHARS - 1) + '…') : title;
    mem.recentNotices.push({
      id: nid, kind: kind, year: year, month: month, absMonth: absMonth,
      title: shortTitle, detail: detail
    });
  }

  function pushRecentAction(minister, text, EC) {
    if (!minister) { return; }
    if (!Array.isArray(minister.recentActions)) { minister.recentActions = []; }
    minister.recentActions.unshift(text);
    if (minister.recentActions.length > EC.MINISTER_RECENT_ACTIONS_MAX) {
      minister.recentActions = minister.recentActions.slice(0, EC.MINISTER_RECENT_ACTIONS_MAX);
    }
  }

  function findMinister(courtC, mid) {
    if (!courtC || !Array.isArray(courtC.ministers) || !mid) { return null; }
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      if (courtC.ministers[i].id === mid) { return courtC.ministers[i]; }
    }
    return null;
  }

  function pickRolesForTemplate(tpl, world, state, cid, actives, rng, CT) {
    return Game.Exp4ap._memSelect.pickRolesForTemplate(tpl, world, state, cid, actives, rng, CT);
  }

  function isTemplateEligible(tpl, world, state, cid, month, absMonth, actives, B, W, EC) {
    return Game.Exp4ap._memSelect.isTemplateEligible(tpl, world, state, cid, month, absMonth, actives, B, W, EC);
  }

  function applyEffectSpec(world, state, cid, spec, year, month, absMonth, B, W, CT) {
    var cd = state.countries[cid];
    if (!cd || cd.eliminated || !spec) { return; }
    var U = Game.War._util;
    var Ec = Game.War._economy;
    if (spec.treasury) {
      var tNew = Math.max(0, Math.round(cd.treasury + spec.treasury));
      Ec.recordLedger(state, cid, cid, 'treasury', tNew - cd.treasury, '奏章後續影響');
      cd.treasury = tNew;
    }
    if (spec.foodStock) {
      var fNew = Math.max(0, Math.round(cd.foodStock + spec.foodStock));
      Ec.recordLedger(state, cid, cid, 'foodStock', fNew - cd.foodStock, '奏章後續影響');
      cd.foodStock = fNew;
    }
    if (spec.morale) {
      var mNew = clampInt(cd.morale + spec.morale, 0, 100);
      Ec.recordLedger(state, cid, cid, 'morale', mNew - cd.morale, '奏章後續影響');
      cd.morale = mNew;
    }
    if (spec.publicOrder) {
      var oNew = clampInt(cd.publicOrder + spec.publicOrder, 0, 100);
      Ec.recordLedger(state, cid, cid, 'publicOrder', oNew - cd.publicOrder, '奏章後續影響');
      cd.publicOrder = oNew;
    }
    if (spec.credit) {
      var cNew = clampInt(cd.credit + spec.credit, 0, 100);
      Ec.recordLedger(state, cid, cid, 'credit', cNew - cd.credit, '奏章後續影響');
      cd.credit = cNew;
    }
    if (spec.harvestBonus) {
      cd.pendingHarvestBonus = Math.min(W.ENCOURAGE_FARM_BONUS_CAP, (cd.pendingHarvestBonus || 0) + spec.harvestBonus);
    }
    if (spec.popPct) {
      var addPop = Math.max(1, Math.round(cd.population * spec.popPct));
      cd.population += addPop;
      Ec.recordLedger(state, cid, cid, 'population', addPop, '賑災流民返鄉');
    }
    if (spec.borderDefense) {
      var owned = U.ownedNodes(state, cid);
      if (owned.length > 0) {
        var nid = owned[owned.length - 1];
        state.war.nodeDefenses[nid] = Math.min(W.NODE_DEFENSE_MAX, Number(((state.war.nodeDefenses[nid] || 1) + spec.borderDefense).toFixed(2)));
      }
    }
    if (spec.formAllianceTarget && spec.targetCountryId && !U.allianceBetween(state, cid, spec.targetCountryId) && !U.activeWar(state, cid, spec.targetCountryId)) {
      if (U.alliesOf(state, cid).length < W.MAX_ACTIVE_ALLIANCES) {
        var expAbs = absMonth + W.NEW_ALLIANCE_TERM_MONTHS;
        var expYM = Game.Turn._calendar.fromAbsMonth(expAbs, B);
        state.alliances.push({
          id: 'AL_' + (state.alliances.length + 1), countryA: cid, countryB: spec.targetCountryId,
          effective: true, startAbsMonth: absMonth, expireYear: expYM.year, expireMonth: expYM.month, expireAbsMonth: expAbs, active: true
        });
        if (state.perception.knownRelations.allyIds.indexOf(spec.targetCountryId) === -1) {
          state.perception.knownRelations.allyIds.push(spec.targetCountryId);
        }
        if (Game.Exp4ap._rel) {
          Game.Exp4ap._rel.setDiplomacyEdge(state, cid, spec.targetCountryId, 'allied', '第' + year + '年' + month + '月遣使締盟', year, month);
        }
      }
    }
    if (spec.markWaryTarget && spec.targetCountryId && Game.Exp4ap._rel) {
      Game.Exp4ap._rel.setDiplomacyEdge(state, cid, spec.targetCountryId, 'wary', '第' + year + '年' + month + '月外交折衝', year, month);
    }
    if (spec.revealTargetSnapshot && spec.targetCountryId && state.countries[spec.targetCountryId] && state.perception.countrySnapshots[spec.targetCountryId]) {
      var tc = state.countries[spec.targetCountryId];
      var desc = Game.Turn._intel.classifyFoodStatus(tc.foodStock, tc.population, B, Game.Turn.DEFAULT_CONST);
      state.perception.countrySnapshots[spec.targetCountryId].asOf = { year: year, month: month };
      state.perception.countrySnapshots[spec.targetCountryId].foodStatusCode = desc.code;
      state.perception.countrySnapshots[spec.targetCountryId].foodStatusText = desc.text;
    }
    if (spec.clearForeignTie && spec.opponentId) {
      var om = findMinister(state.court.countries[cid], spec.opponentId);
      if (om) { om.foreignTie = null; om.rebelPressure = Game.Court._rebel.computeRebelPressure(om, CT); }
    }
    if (spec.opponentClanGriev && spec.opponentId) {
      var cc = state.court.countries[cid];
      var om2 = findMinister(cc, spec.opponentId);
      if (om2 && cc) {
        cc.ministers.forEach(function (x) {
          if (x.status === 'active' && x.clanId === om2.clanId) {
            x.grievance = clampInt(x.grievance + spec.opponentClanGriev, 0, 100);
            x.rebelPressure = Game.Court._rebel.computeRebelPressure(x, CT);
          }
        });
      }
    }
  }

  function stepMemorialsMonth(world, state, cid, year, month, absMonth, rng, B, T, W, CT, EC, suppressRandom) {
    var mem = ensureMemorialsState(state);
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc || (state.countries[cid] && state.countries[cid].eliminated)) {
      return { newMemorials: [], expiredMemorials: [], triggeredDelayed: [] };
    }
    var triggeredDelayed = [];
    var expiredMemorials = [];
    var newMemorials = [];
    var i;

    // 0. D-038 上朝跨月收束（未開朝會則零動作、零懲罰）
    if (Game.Exp4app && Game.Exp4app._audience) {
      Game.Exp4app._audience.onMonthAdvance(state, cid, absMonth, CT);
    }

    // 1. 結算到期之延遲後果
    var keepDelayed = [];
    for (i = 0; i < mem.delayedEffects.length; i += 1) {
      var de = mem.delayedEffects[i];
      if (de.triggerAbsMonth <= absMonth) {
        applyEffectSpec(world, state, cid, de.effectSpec, year, month, absMonth, B, W, CT);
        pushNotice(state, year, month, absMonth, 'MEMORIAL_DELAYED', de.label, '先前奏章批閱之後續影響已顯現：' + de.label + '。', EC);
        triggeredDelayed.push(de);
      } else {
        keepDelayed.push(de);
      }
    }
    mem.delayedEffects = keepDelayed;

    // 2. 結算逾期未批奏章（預設後果）
    var keepActive = [];
    for (i = 0; i < mem.active.length; i += 1) {
      var am = mem.active[i];
      if (am.deadlineAbsMonth <= absMonth) {
        var tplE = findTemplateById(am.templateId);
        var expSpec = tplE && tplE.onExpire ? tplE.onExpire : { label: '奏章逾期未批' };
        applyEffectSpec(world, state, cid, expSpec, year, month, absMonth, B, W, CT);
        var pm = findMinister(cc, am.proposerId);
        if (pm && pm.status === 'active') {
          pm.grievance = clampInt(pm.grievance + EC.EXPIRE_PROPOSER_GRIEVANCE, 0, 100);
          pm.loyalty = clampInt(pm.loyalty + EC.EXPIRE_PROPOSER_LOYALTY, 0, 100);
          pm.rebelPressure = Game.Court._rebel.computeRebelPressure(pm, CT);
        }
        mem.stats.expired += 1;
        mem.history.push({ id: am.id, templateId: am.templateId, category: am.category, title: am.title, status: 'expired', resolvedAbsMonth: absMonth });
        pushNotice(state, year, month, absMonth, 'MEMORIAL_EXPIRED', '逾期：' + am.title, expSpec.label + '。', EC);
        expiredMemorials.push(am);
      } else {
        keepActive.push(am);
      }
    }
    mem.active = keepActive;

    // 3. 產生本月緊急奏章（D-038：僅危機類 URGENT_TEMPLATE_IDS 可於朝會外送達並中斷快轉）
    var c2 = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST) ? Game.Exp4app.DEFAULT_CONST : null;
    var urgentMax = c2 ? c2.URGENT_MAX_ACTIVE : EC.MAX_ACTIVE_MEMORIALS;
    var actives = cc.ministers.filter(function (m) { return m.status === 'active'; });
    var alignEven = Boolean(c2 && c2.URGENT_ALIGN_EVEN_MONTH);
    if (!suppressRandom && actives.length >= 2 && mem.active.length < urgentMax && (!alignEven || absMonth <= 3 || absMonth % 2 === 0)) {
      var urgentSet = {};
      if (c2 && Array.isArray(c2.URGENT_TEMPLATE_IDS)) {
        c2.URGENT_TEMPLATE_IDS.forEach(function (uid) { urgentSet[uid] = true; });
      }
      var list = allTemplates().filter(function (t) { return !c2 || urgentSet[t.id]; });
      var eligible = [];
      var crisisCats = {};
      for (i = 0; i < list.length; i += 1) {
        if (isTemplateEligible(list[i], world, state, cid, month, absMonth, actives, B, W, EC)) {
          eligible.push(list[i]);
          if (list[i].isCrisis) { crisisCats[list[i].category] = true; }
        }
      }
      var bonusCap = c2 ? c2.URGENT_CRISIS_BONUS_CAP : EC.MEMORIAL_CRISIS_BONUS_CAP;
      var baseProb = c2 ? c2.URGENT_BASE_MONTH_PROB : EC.MEMORIAL_BASE_MONTH_PROB;
      var bonusPer = c2 ? c2.URGENT_CRISIS_BONUS_PER_CAT : EC.MEMORIAL_CRISIS_BONUS_PER_CAT;
      var secProb = c2 ? c2.URGENT_SECOND_PROB : EC.MEMORIAL_SECOND_PROB;
      var crisisCnt = Math.min(bonusCap, Object.keys(crisisCats).length);
      var firstProb = Math.min(0.88, baseProb + crisisCnt * bonusPer);
      var wantCount = 0;
      if (eligible.length > 0 && rng.bool(firstProb)) {
        wantCount = 1;
        if (mem.active.length + 1 < urgentMax && eligible.length >= 2 && secProb > 0 && rng.bool(secProb)) {
          wantCount = 2;
        }
      }
      var usedCatThisMonth = {};
      var pickIdx;
      for (pickIdx = 0; pickIdx < wantCount && eligible.length > 0; pickIdx += 1) {
        var pool = eligible.filter(function (t) { return !usedCatThisMonth[t.category]; });
        if (pool.length === 0) { pool = eligible; }
        var totalW = 0;
        var weights = pool.map(function (t) {
          var cCnt = mem.stats.byCategory[t.category] || 0;
          var wVal = (t.isCrisis ? 1.35 : 1.0) / (1 + cCnt * 0.25);
          totalW += wVal;
          return wVal;
        });
        var roll = rng.next() * totalW;
        var acc = 0;
        var chosen = pool[0];
        for (i = 0; i < pool.length; i += 1) {
          acc += weights[i];
          if (roll <= acc) { chosen = pool[i]; break; }
        }
        var roles = pickRolesForTemplate(chosen, world, state, cid, actives, rng.fork('role:' + chosen.id), CT);
        if (!roles) {
          eligible = eligible.filter(function (t) { return t.id !== chosen.id; });
          continue;
        }
        var U = Game.War._util;
        var cName = roles.targetCountryId ? U.nameOf(world, state, roles.targetCountryId) : '鄰';
        var sumText = chosen.summary
          .replace(/\{P\}/g, roles.proposer.title + roles.proposer.name)
          .replace(/\{O\}/g, roles.opponent.title + roles.opponent.name)
          .replace(/\{C\}/g, cName);
        if (sumText.length > EC.MEMORIAL_SUMMARY_MAX_CHARS) {
          sumText = sumText.slice(0, EC.MEMORIAL_SUMMARY_MAX_CHARS - 1) + '…';
        }
        var mid = 'MEM_' + String(mem.nextSeq);
        mem.nextSeq += 1;
        var item = {
          id: mid, templateId: chosen.id, category: chosen.category,
          title: chosen.title, summary: sumText,
          proposerId: roles.proposer.id, proposerName: roles.proposer.name, proposerTitle: roles.proposer.title,
          opponentId: roles.opponent.id, opponentName: roles.opponent.name, opponentTitle: roles.opponent.title,
          targetCountryId: roles.targetCountryId,
          createdYear: year, createdMonth: month, createdAbsMonth: absMonth,
          deadlineAbsMonth: absMonth + EC.MEMORIAL_DEADLINE_MONTHS,
          status: 'active',
          isSchemerVariant: Boolean(roles.isSchemer),
          hiddenMotive: roles.isSchemer ? 'self_interest' : 'public_stance',
          hiddenBeneficiaryId: roles.isSchemer ? roles.proposer.id : 'crown'
        };
        mem.active.push(item);
        mem.cooldowns[chosen.id] = absMonth;
        mem.stats.totalGenerated += 1;
        mem.stats.byCategory[chosen.category] = (mem.stats.byCategory[chosen.category] || 0) + 1;
        usedCatThisMonth[chosen.category] = true;
        newMemorials.push(item);
        pushRecentAction(roles.proposer, '第' + year + '年' + month + '月上奏「' + chosen.title + '」', EC);
        if (Game.Exp4ap._rel) {
          Game.Exp4ap._rel.recordCourtRelation(
            state, roles.proposer.id, roles.opponent.id, 'rival', 'confirmed',
            '第' + year + '年' + month + '月爭論「' + chosen.title + '」', year, month
          );
        }
        eligible = eligible.filter(function (t) { return t.id !== chosen.id; });
      }
    }

    // 4. 修剪歷史與通知（保留近 24 月以控存檔大小）
    var keepCut = absMonth - EC.MEMORIAL_HISTORY_KEEP_MONTHS;
    if (keepCut > 0) {
      mem.history = mem.history.filter(function (h) { return h.resolvedAbsMonth >= keepCut; });
      mem.recentNotices = mem.recentNotices.filter(function (n) { return n.absMonth >= keepCut; });
    }

    return { newMemorials: newMemorials, expiredMemorials: expiredMemorials, triggeredDelayed: triggeredDelayed };
  }

  Game.Exp4ap._memEngine = {
    allTemplates: allTemplates,
    findTemplateById: findTemplateById,
    initMemorialsState: initMemorialsState,
    ensureMemorialsState: ensureMemorialsState,
    stepMemorialsMonth: stepMemorialsMonth,
    pushNotice: pushNotice,
    pushRecentAction: pushRecentAction
  };
})(window.Game);
