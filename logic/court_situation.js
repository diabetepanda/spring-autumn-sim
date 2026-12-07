/**
 * logic/court_situation.js
 * D-047 朝堂局勢摘要與彈劾／舉報卡。只做顯示：派系取現成可觀察分欄，不新增朝堂機制。
 * 證據強弱只讀已核實奏報、已抵達徵兆、perception.courtRelations，不讀忠誠／誠信／外通等真相欄。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function C() { return Game.Clarity.DEFAULT_CONST; }

  function gradeEvidence(facts, constOverride) {
    var c = constOverride || C();
    var f = facts || {};
    var score = 0;
    var verified = (f.accuserCorrect || 0) + (f.accuserWrong || 0);
    if (verified >= c.EVIDENCE_MIN_VERIFIED) {
      var acc = f.accuserCorrect / verified;
      if (acc >= c.EVIDENCE_GOOD_ACC) { score += c.EVIDENCE_GOOD_POINTS; }
      else if (acc >= c.EVIDENCE_FAIR_ACC) { score += c.EVIDENCE_FAIR_POINTS; }
    }
    var signs = f.accusedSignCount || 0;
    if (signs >= c.EVIDENCE_SIGN_MANY) { score += c.EVIDENCE_SIGN_MANY_POINTS; }
    else if (signs >= 1) { score += c.EVIDENCE_SIGN_ONE_POINTS; }
    if (f.relationConfirmed) { score += c.EVIDENCE_CONFIRMED_POINTS; }
    var tier = '薄弱';
    if (score >= c.EVIDENCE_SOLID_SCORE) { tier = '確鑿'; }
    else if (score >= c.EVIDENCE_CREDIBLE_SCORE) { tier = '可信'; }
    return { tier: tier, score: score };
  }

  function cardById(cards, id) {
    if (!cards) { return null; }
    var all = (cards.top6 || []).concat(cards.others || []);
    var i;
    for (i = 0; i < all.length; i += 1) {
      if (all[i].id === id) { return all[i]; }
    }
    return null;
  }

  function relationConfirmed(state, idA, idB) {
    var rels = (state.perception && state.perception.courtRelations) ? state.perception.courtRelations : {};
    var keys = Object.keys(rels);
    var i;
    for (i = 0; i < keys.length; i += 1) {
      var e = rels[keys[i]];
      if (!e) { continue; }
      var hit = (e.fromId === idA && e.toId === idB) || (e.fromId === idB && e.toId === idA);
      if (hit && e.confidence === 'confirmed') { return true; }
    }
    return false;
  }

  function factsFor(state, cards, accuserId, accusedId) {
    var accuser = cardById(cards, accuserId);
    var accused = cardById(cards, accusedId);
    var rs = accuser && accuser.reportStats ? accuser.reportStats : {};
    var signs = accused && Array.isArray(accused.arrivedSigns) ? accused.arrivedSigns.length : 0;
    return {
      accuserCorrect: rs.correct || 0,
      accuserWrong: rs.wrong || 0,
      accusedSignCount: signs,
      relationConfirmed: relationConfirmed(state, accuserId, accusedId)
    };
  }

  function optionLabels(templateId) {
    var tpl = Game.Exp4ap._memEngine.findTemplateById(templateId);
    if (!tpl || !tpl.options) { return []; }
    var book = (C().ACCUSATION_EFFECTS && C().ACCUSATION_EFFECTS[templateId]) || {};
    return tpl.options.map(function (o) {
      return { id: o.id, label: o.label, effectText: book[o.id] || '' };
    });
  }

  function cmpId(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  /**
   * 摘要派系只連「同宗」邊。結盟／舉薦／結黨傳聞會把不同姓連成一片，
   * 一件奏章同月抵達的 ally 邊就會把南宮黨併進偃黨；那種連通留給完整關係分欄。
   */
  function clanComponents(state, cards) {
    var all = (cards.top6 || []).concat(cards.others || []);
    var byId = {};
    var adj = {};
    all.forEach(function (m) { byId[m.id] = m; adj[m.id] = []; });
    var rels = (state.perception && state.perception.courtRelations) ? state.perception.courtRelations : {};
    Object.keys(rels).sort().forEach(function (k) {
      var e = rels[k];
      if (!e || e.kind !== 'clan' || !byId[e.fromId] || !byId[e.toId]) { return; }
      adj[e.fromId].push(e.toId);
      adj[e.toId].push(e.fromId);
    });
    var visited = {};
    var comps = [];
    all.forEach(function (m) {
      if (visited[m.id]) { return; }
      var q = [m.id];
      var comp = [];
      visited[m.id] = true;
      while (q.length > 0) {
        var cur = q.shift();
        comp.push(byId[cur]);
        (adj[cur] || []).forEach(function (nb) {
          if (!visited[nb]) { visited[nb] = true; q.push(nb); }
        });
      }
      comp.sort(function (a, b) {
        if (b.powerRank !== a.powerRank) { return b.powerRank - a.powerRank; }
        return cmpId(a.id, b.id);
      });
      comps.push(comp);
    });
    return comps;
  }

  function packFactionNames(members, limit) {
    var cap = typeof limit === 'number' ? limit : C().SITUATION_FACTION_NAMES;
    var shown = members.slice(0, cap);
    var omitted = Math.max(0, members.length - shown.length);
    return {
      memberCount: members.length,
      memberNames: shown.map(function (m) { return m.title + m.name; }),
      omittedCount: omitted
    };
  }

  function packMembers(members) { return packFactionNames(members); }

  function buildAccusations(state, cards) {
    var c = C();
    var active = (state.memorials && state.memorials.active) ? state.memorials.active : [];
    var out = [];
    var i;
    for (i = 0; i < active.length; i += 1) {
      var m = active[i];
      if (c.ACCUSATION_TEMPLATE_IDS.indexOf(m.templateId) === -1) { continue; }
      var facts = factsFor(state, cards, m.proposerId, m.opponentId);
      var grade = gradeEvidence(facts, c);
      out.push({
        memorialId: m.id,
        templateId: m.templateId,
        kindLabel: c.ACCUSATION_LABELS[m.templateId] || '舉報',
        accuserName: m.proposerName,
        accuserTitle: m.proposerTitle,
        accusedName: m.opponentName,
        accusedTitle: m.opponentTitle,
        reason: m.summary,
        evidenceTier: grade.tier,
        evidenceScore: grade.score,
        options: optionLabels(m.templateId)
      });
    }
    return out;
  }

  function buildFactions(state, cards) {
    var c = C();
    var comps = clanComponents(state, cards);
    var named = comps.filter(function (cp) { return cp.length >= 2; });
    var neutral = [];
    comps.filter(function (cp) { return cp.length < 2; }).forEach(function (cp) {
      neutral = neutral.concat(cp);
    });
    named.sort(function (a, b) {
      if (b[0].powerRank !== a[0].powerRank) { return b[0].powerRank - a[0].powerRank; }
      return cmpId(a[0].id, b[0].id);
    });
    var used = {};
    var slots = named.map(function (cp, idx) {
      var leader = cp[0];
      var title = leader.surname + '黨';
      if (used[title]) { title = leader.name + '派'; }
      used[title] = true;
      var packed = packMembers(cp);
      return {
        id: 'CLAN_' + (idx + 1),
        title: title,
        memberCount: packed.memberCount,
        memberNames: packed.memberNames,
        omittedCount: packed.omittedCount,
        accentColor: leader.factionColor || '#6f6558',
        members: cp
      };
    });
    if (neutral.length > 0) {
      var packedN = packMembers(neutral);
      slots.push({
        id: 'CLAN_NEUTRAL',
        title: '中立',
        memberCount: packedN.memberCount,
        memberNames: packedN.memberNames,
        omittedCount: packedN.omittedCount,
        accentColor: '#6f6558',
        members: neutral
      });
    }
    var maxN = c.SITUATION_MAX_FACTIONS;
    if (slots.length > maxN) {
      var keep = slots.slice(0, maxN - 1);
      var restMembers = [];
      slots.slice(maxN - 1).forEach(function (slot) { restMembers = restMembers.concat(slot.members); });
      var packedR = packMembers(restMembers);
      keep.push({
        id: 'CLAN_OTHER',
        title: '其他',
        memberCount: packedR.memberCount,
        memberNames: packedR.memberNames,
        omittedCount: packedR.omittedCount,
        accentColor: '#6f6558'
      });
      slots = keep;
    }
    return slots.map(function (slot) {
      return {
        id: slot.id,
        title: slot.title,
        memberCount: slot.memberCount,
        memberNames: slot.memberNames,
        omittedCount: slot.omittedCount,
        accentColor: slot.accentColor
      };
    });
  }

  function buildTasks(accusations, state) {
    var c = C();
    var tasks = [];
    var i;
    for (i = 0; i < accusations.length && tasks.length < c.SITUATION_MAX_TASKS; i += 1) {
      var a = accusations[i];
      tasks.push({
        id: 'task-' + a.memorialId,
        text: '處理' + a.kindLabel + '：' + a.accuserName + ' 告 ' + a.accusedName
      });
    }
    var aud = state.audience;
    if (tasks.length < c.SITUATION_MAX_TASKS && aud && aud.deferred && aud.deferred.length > 0 &&
        aud.lastHeldAbsMonth !== state.absMonth) {
      tasks.push({ id: 'task-audience', text: '上朝處理留中 ' + aud.deferred.length + ' 件' });
    }
    var active = (state.memorials && state.memorials.active) ? state.memorials.active : [];
    for (i = 0; i < active.length && tasks.length < c.SITUATION_MAX_TASKS; i += 1) {
      var m = active[i];
      if (c.ACCUSATION_TEMPLATE_IDS.indexOf(m.templateId) !== -1) { continue; }
      tasks.push({ id: 'task-' + m.id, text: '批閱奏章：' + m.title });
    }
    return tasks.slice(0, c.SITUATION_MAX_TASKS);
  }

  function buildCourtSituation(world, state, playerCid, cardsView) {
    if (!world || !state || !playerCid) { return null; }
    var cards = cardsView || Game.Exp4ap._cards.buildCourtCardsView(
      world, state, playerCid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST
    );
    if (!cards) { return null; }
    var accusations = buildAccusations(state, cards);
    return {
      factions: buildFactions(state, cards),
      tasks: buildTasks(accusations, state),
      accusations: accusations,
      actionTitle: C().ACCUSATION_ACTION_TITLE
    };
  }

  Game.Clarity.gradeEvidence = gradeEvidence;
  Game.Clarity.buildCourtSituation = buildCourtSituation;
  Game.Clarity.packFactionNames = packFactionNames;
})(window.Game);
