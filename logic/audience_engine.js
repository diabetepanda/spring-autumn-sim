/**
 * logic/audience_engine.js
 * D-038 上朝生命週期引擎（全決定性 rng.fork，零 AI、零 DOM、零真相外洩）：
 * - 初始化／舊存檔補齊、每月最多上朝一次、核心前 3–6 名大臣出班奏事（與緊急奏章完全分池）
 * - 留中延至下次朝會一次，退朝未決視同留中；跨月未上朝則零懲罰、不中斷快轉。
 */
(function (Game) {
  'use strict';

  function clampInt(v, lo, hi) {
    var n = Math.round(v);
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function EC2() { return Game.Exp4app.DEFAULT_CONST; }

  function initAudienceState() {
    return {
      lastHeldAbsMonth: null,
      current: null,
      deferred: [],
      history: [],
      cooldowns: {},
      stats: { totalHeld: 0, totalItems: 0, approved: 0, rejected: 0, deferred: 0, lapsed: 0, byCategory: { MIL: 0, FIN: 0, PER: 0, DIP: 0, DIS: 0, FAC: 0 } },
      nextSeq: 1
    };
  }

  function ensureAudienceState(state) {
    if (!state.audience || typeof state.audience !== 'object') { state.audience = initAudienceState(); }
    var a = state.audience;
    if (!Array.isArray(a.deferred)) { a.deferred = []; }
    if (!Array.isArray(a.history)) { a.history = []; }
    if (!a.cooldowns || typeof a.cooldowns !== 'object') { a.cooldowns = {}; }
    if (!a.stats) { a.stats = initAudienceState().stats; }
    if (!a.stats.byCategory) { a.stats.byCategory = { MIL: 0, FIN: 0, PER: 0, DIP: 0, DIS: 0, FAC: 0 }; }
    if (typeof a.nextSeq !== 'number') { a.nextSeq = 1; }
    return a;
  }

  function findMinister(cc, mid) {
    if (!cc || !Array.isArray(cc.ministers) || !mid) { return null; }
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) {
      if (cc.ministers[i].id === mid) { return cc.ministers[i]; }
    }
    return null;
  }

  function getUrgentIdSet(c2) {
    var set = {};
    (c2.URGENT_TEMPLATE_IDS || []).forEach(function (id) { set[id] = true; });
    return set;
  }

  function isAudienceTemplateEligible(tpl, world, state, cid, month, absMonth, actives, usedIds, B, W, EC, c2) {
    if (!tpl || usedIds[tpl.id]) { return false; }
    var aud = ensureAudienceState(state);
    var last = aud.cooldowns[tpl.id];
    if (typeof last === 'number' && (absMonth - last) < c2.AUDIENCE_TEMPLATE_COOLDOWN) { return false; }
    var cd = state.countries[cid];
    if (tpl.id === 'A01') { return cd.treasury >= 35; }
    if (tpl.id === 'A02') { return cd.treasury >= 20; }
    if (tpl.id === 'A03') { return cd.treasury >= 15; }
    if (tpl.id === 'A04') { return cd.treasury >= 20 && Game.War._util.activeIds(world, state).length > 1; }
    if (tpl.id === 'A05') { return cd.treasury >= 25; }
    if (tpl.id === 'A06') { return cd.treasury >= 15; }
    return Game.Exp4ap._memSelect.isTemplateEligible(tpl, world, state, cid, month, absMonth, actives, B, W, EC);
  }

  function openAudience(world, state, cid, B, T, W, CT, EC) {
    var c2 = EC2();
    var R = Game.Exp4app._audResolve;
    var aud = ensureAudienceState(state);
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc || (state.countries[cid] && state.countries[cid].eliminated)) {
      return { ok: false, code: 'NO_COURT', message: '目前無法召開朝會。' };
    }
    if (aud.current && aud.current.absMonth === state.absMonth && !aud.current.closed) {
      return { ok: true, code: 'ALREADY_OPEN', message: '本月朝會正在進行中。' };
    }
    if (aud.lastHeldAbsMonth === state.absMonth) {
      return { ok: false, code: 'ALREADY_HELD', message: '本月已上朝退朝，下月方可再召朝會。' };
    }

    var cards = Game.Exp4ap._cards.buildCourtCardsView(world, state, cid, CT, EC);
    var rankedPub = cards ? cards.top6.concat(cards.others) : [];
    var speakerCount = Math.min(c2.COURT_MAX_SPEAKERS, Math.max(c2.COURT_MIN_SPEAKERS, Math.min(rankedPub.length, c2.COURT_MAX_SPEAKERS)));
    var chosenPub = rankedPub.slice(0, Math.min(speakerCount, rankedPub.length));
    var speakers = chosenPub.map(function (p) { return findMinister(cc, p.id); }).filter(Boolean);
    if (speakers.length < 2) {
      return { ok: false, code: 'TOO_FEW_MINISTERS', message: '在職大臣不足，暫無法召開朝會。' };
    }

    var audRng = Game.RNG.createRng(world.meta.actualSeed).fork('audience:' + state.year + ':' + state.month);
    var reasonBaseRng = audRng.fork('stance_reasons');
    var urgentSet = getUrgentIdSet(c2);
    var nonUrgentPool = Game.Exp4ap._memEngine.allTemplates().filter(function (t) { return !urgentSet[t.id]; });
    var actives = cc.ministers.filter(function (m) { return m.status === 'active'; });

    var items = [];
    var usedTplIds = {};
    var speakerHasItem = {};
    var i;

    var carry = aud.deferred.slice();
    aud.deferred = [];
    for (i = 0; i < carry.length && items.length < speakers.length; i += 1) {
      var dItem = carry[i];
      var pmD = findMinister(cc, dItem.proposerId);
      if (!pmD || pmD.status !== 'active') { continue; }
      var omD = findMinister(cc, dItem.opponentId);
      if (!omD || omD.status !== 'active' || omD.id === pmD.id) {
        omD = speakers.filter(function (s) { return s.id !== pmD.id; })[0] || pmD;
      }
      var tplD = Game.Exp4ap._memEngine.findTemplateById(dItem.templateId);
      if (!tplD || urgentSet[tplD.id]) { continue; }
      dItem.opponentId = omD.id;
      dItem.opponentName = omD.name;
      dItem.opponentTitle = omD.title;
      dItem.stances = R.buildStances(tplD, dItem.id, pmD, omD, speakers, dItem.targetCountryId, reasonBaseRng, audRng.fork('st_d:' + dItem.id));
      dItem.decision = null;
      dItem.deferCount = 1;
      items.push(dItem);
      usedTplIds[tplD.id] = true;
      speakerHasItem[pmD.id] = true;
    }

    var U = Game.War._util;
    for (i = 0; i < speakers.length; i += 1) {
      var sp = speakers[i];
      if (speakerHasItem[sp.id]) { continue; }
      var spRng = audRng.fork('sp:' + sp.id);
      var elig = nonUrgentPool.filter(function (t) {
        return isAudienceTemplateEligible(t, world, state, cid, state.month, state.absMonth, actives, usedTplIds, B, W, EC, c2);
      });
      if (elig.length === 0) { elig = nonUrgentPool.filter(function (t) { return !usedTplIds[t.id]; }); }
      if (elig.length === 0) { continue; }
      var weights = elig.map(function (t) { return R.scoreTemplateForSpeaker(t, sp, state); });
      var sumW = weights.reduce(function (s, x) { return s + x; }, 0);
      var roll = spRng.next() * sumW;
      var acc = 0;
      var chosen = elig[0];
      var k;
      for (k = 0; k < elig.length; k += 1) {
        acc += weights[k];
        if (roll <= acc) { chosen = elig[k]; break; }
      }
      var opp = R.pickOpponentForSpeaker(chosen, sp, actives, spRng);
      var targetCid = null;
      if (chosen.category === 'DIP') {
        var othersC = U.activeIds(world, state).filter(function (x) { return x !== cid && !U.activeWar(state, cid, x); });
        if (othersC.length > 0) {
          targetCid = (sp.foreignTie && othersC.indexOf(sp.foreignTie.countryId) !== -1) ? sp.foreignTie.countryId : spRng.pick(othersC);
        }
      }
      var isSchemer = false;
      if (chosen.schemerCapable) {
        isSchemer = chosen.category === 'DIP' ? Boolean(sp.foreignTie) : (sp.integrity < CT.LIE_INTEGRITY_THRESHOLD);
      }
      var cName = targetCid ? U.nameOf(world, state, targetCid) : '鄰';
      // 修正 B：發言引文只保留奏事大臣本人主張，去除「；{O}反對…」後半段，避免與表態列重複
      var baseSummary = chosen.summary.split('；')[0];
      if (baseSummary.slice(-1) !== '。') { baseSummary += '。'; }
      var speech = baseSummary
        .replace(/\{P\}/g, sp.title + sp.name)
        .replace(/\{O\}/g, opp.title + opp.name)
        .replace(/\{C\}/g, cName);
      if (speech.length > c2.AUDIENCE_SPEECH_MAX_CHARS) {
        speech = speech.slice(0, c2.AUDIENCE_SPEECH_MAX_CHARS - 1) + '…';
      }
      var itemId = 'AUD_' + String(state.absMonth) + '_' + String(aud.nextSeq);
      aud.nextSeq += 1;
      var fObj = EC.FACTIONS[sp.factionId] || EC.FACTIONS.clan;
      items.push({
        id: itemId, templateId: chosen.id, category: chosen.category,
        title: chosen.title, speech: speech,
        proposerId: sp.id, proposerName: sp.name, proposerTitle: sp.title,
        proposerSurname: Game.Court._initHelpers.extractSurname(sp.name),
        proposerFactionColor: fObj.color,
        opponentId: opp.id, opponentName: opp.name, opponentTitle: opp.title,
        targetCountryId: targetCid,
        stances: R.buildStances(chosen, itemId, sp, opp, speakers, targetCid, reasonBaseRng, spRng.fork('stances')),
        deferCount: 0, decision: null,
        isSchemerVariant: isSchemer,
        hiddenMotive: isSchemer ? 'self_interest' : 'public_stance',
        hiddenBeneficiaryId: isSchemer ? sp.id : 'crown'
      });
      usedTplIds[chosen.id] = true;
      aud.cooldowns[chosen.id] = state.absMonth;
      aud.stats.totalItems += 1;
      aud.stats.byCategory[chosen.category] = (aud.stats.byCategory[chosen.category] || 0) + 1;
    }

    aud.current = {
      year: state.year, month: state.month, absMonth: state.absMonth,
      approvedCount: 0, maxApprove: c2.COURT_MAX_APPROVE,
      closed: false, items: items
    };
    aud.lastHeldAbsMonth = state.absMonth;
    aud.stats.totalHeld += 1;
    return { ok: true, code: 'OK', message: '已升帳上朝，共 ' + items.length + ' 位大臣出班奏事。' };
  }

  function closeAudience(state, cid, CT) {
    var c2 = EC2();
    var aud = ensureAudienceState(state);
    var cur = aud.current;
    if (!cur || cur.closed) { return { ok: true, code: 'OK', message: '已退朝。' }; }
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    var nextDeferred = [];
    (cur.items || []).forEach(function (it) {
      if (it.decision === 'deferred' || (!it.decision && it.deferCount === 0)) {
        nextDeferred.push({
          id: it.id, templateId: it.templateId, category: it.category, title: it.title, speech: it.speech,
          proposerId: it.proposerId, proposerName: it.proposerName, proposerTitle: it.proposerTitle,
          proposerSurname: it.proposerSurname, proposerFactionColor: it.proposerFactionColor,
          opponentId: it.opponentId, opponentName: it.opponentName, opponentTitle: it.opponentTitle,
          targetCountryId: it.targetCountryId, deferCount: 1,
          isSchemerVariant: it.isSchemerVariant, hiddenMotive: it.hiddenMotive, hiddenBeneficiaryId: it.hiddenBeneficiaryId
        });
        if (!it.decision) { it.decision = 'deferred'; aud.stats.deferred += 1; }
      } else if (!it.decision && it.deferCount >= 1) {
        it.decision = 'lapsed';
        aud.stats.lapsed += 1;
        var pm = findMinister(cc, it.proposerId);
        if (pm && pm.status === 'active') {
          pm.grievance = clampInt(pm.grievance + c2.AUDIENCE_LAPSE_PROPOSER_GRIEV, 0, 100);
          pm.rebelPressure = Game.Court._rebel.computeRebelPressure(pm, CT);
        }
      }
    });
    aud.deferred = nextDeferred;
    cur.closed = true;
    aud.history.push({ year: cur.year, month: cur.month, absMonth: cur.absMonth, approvedCount: cur.approvedCount, totalCount: cur.items.length });
    return { ok: true, code: 'OK', message: '已退朝（本次准奏 ' + cur.approvedCount + '/' + cur.maxApprove + ' 件）。' };
  }

  function onMonthAdvance(state, cid, settledAbsMonth, CT) {
    var aud = ensureAudienceState(state);
    if (aud.current && !aud.current.closed) { closeAudience(state, cid, CT); }
    aud.current = null;
    var cut = settledAbsMonth - EC2().AUDIENCE_HISTORY_KEEP_MONTHS;
    if (cut > 0) { aud.history = aud.history.filter(function (h) { return h.absMonth >= cut; }); }
  }

  function buildAudienceView(world, state, cid, B, W, EC) {
    var aud = ensureAudienceState(state);
    var cur = aud.current;
    var isOpen = Boolean(cur && !cur.closed && cur.absMonth === state.absMonth);
    var heldThisMonth = aud.lastHeldAbsMonth === state.absMonth;
    var R = Game.Exp4app._audResolve;
    var itemsView = isOpen ? cur.items.map(function (it) {
      return {
        id: it.id, templateId: it.templateId, category: it.category,
        categoryLabel: EC.MEMORIAL_CATEGORY_LABELS[it.category] || it.category,
        title: it.title, speech: it.speech,
        proposerId: it.proposerId, proposerName: it.proposerName, proposerTitle: it.proposerTitle,
        proposerSurname: it.proposerSurname, proposerFactionColor: it.proposerFactionColor,
        stances: (it.stances || []).slice(),
        deferCount: it.deferCount || 0,
        decision: it.decision || null,
        approvePreview: R.previewAudienceItem(world, state, cid, it.id, 'approve', B, W),
        rejectPreview: R.previewAudienceItem(world, state, cid, it.id, 'reject', B, W)
      };
    }) : [];
    return {
      isOpen: isOpen, heldThisMonth: heldThisMonth,
      canOpen: !heldThisMonth && !(state.war && state.war.playerFallen),
      deferredCount: aud.deferred.length,
      year: state.year, month: state.month,
      approvedCount: isOpen ? cur.approvedCount : 0,
      maxApprove: isOpen ? cur.maxApprove : EC2().COURT_MAX_APPROVE,
      items: itemsView
    };
  }

  Game.Exp4app._audience = {
    initAudienceState: initAudienceState,
    ensureAudienceState: ensureAudienceState,
    openAudience: openAudience,
    previewAudienceItem: function (world, state, cid, itemId, decision, B, W) {
      return Game.Exp4app._audResolve.previewAudienceItem(world, state, cid, itemId, decision, B, W);
    },
    decideAudienceItem: function (world, state, cid, itemId, decision, B, T, W, CT, EC) {
      return Game.Exp4app._audResolve.decideAudienceItem(world, state, cid, itemId, decision, B, T, W, CT, EC);
    },
    closeAudience: closeAudience,
    onMonthAdvance: onMonthAdvance,
    buildAudienceView: buildAudienceView
  };
})(window.Game);
