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
    return tpl.options.map(function (o) { return { id: o.id, label: o.label }; });
  }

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

  function buildFactions(columnsView) {
    var c = C();
    var cols = (columnsView && columnsView.columns) ? columnsView.columns : [];
    return cols.slice(0, c.SITUATION_MAX_FACTIONS).map(function (col) {
      var names = (col.members || []).slice(0, c.SITUATION_FACTION_NAMES).map(function (m) {
        return m.title + m.name;
      });
      return {
        id: col.id,
        title: col.title,
        memberCount: (col.members || []).length,
        memberNames: names,
        accentColor: col.accentColor || '#6f6558'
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
    var columns = Game.Exp4app._relCols.buildCourtColumnsView(
      world, state, playerCid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST, Game.Exp4app.DEFAULT_CONST
    );
    var accusations = buildAccusations(state, cards);
    return {
      factions: buildFactions(columns),
      tasks: buildTasks(accusations, state),
      accusations: accusations
    };
  }

  Game.Clarity.gradeEvidence = gradeEvidence;
  Game.Clarity.buildCourtSituation = buildCourtSituation;
})(window.Game);
