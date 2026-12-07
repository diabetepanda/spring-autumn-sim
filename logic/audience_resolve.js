/**
 * logic/audience_resolve.js
 * 從 audience_engine.js 拆出：朝會議題配對、群臣公開表態（忠臣／奸臣共用詞庫）、
 * 兩層預覽（複用 D-037）、准奏／駁回／留中裁決結算（全決定性、零 DOM、零真相外洩）。
 */
(function (Game) {
  'use strict';

  function clampInt(v, lo, hi) {
    var n = Math.round(v);
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function EC2() { return Game.Exp4app.DEFAULT_CONST; }

  function findMinister(cc, mid) {
    if (!cc || !Array.isArray(cc.ministers) || !mid) { return null; }
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) {
      if (cc.ministers[i].id === mid) { return cc.ministers[i]; }
    }
    return null;
  }

  function findCurrentItem(state, itemId) {
    var cur = state && state.audience ? state.audience.current : null;
    if (!cur || !Array.isArray(cur.items)) { return null; }
    var i;
    for (i = 0; i < cur.items.length; i += 1) {
      if (cur.items[i].id === itemId) { return cur.items[i]; }
    }
    return null;
  }

  function scoreTemplateForSpeaker(tpl, speaker, state) {
    var score = 10;
    if (speaker.title === '大司馬' || speaker.title === '將軍') {
      if (tpl.category === 'MIL') { score += 22; }
    } else if (speaker.title === '司徒' || speaker.title === '司空') {
      if (tpl.category === 'FIN' || tpl.category === 'DIS') { score += 22; }
    } else if (speaker.title === '太宰' || speaker.title === '宗伯') {
      if (tpl.category === 'PER' || tpl.category === 'FAC') { score += 20; }
    } else if (speaker.title === '客卿' || speaker.title === '中大夫') {
      if (tpl.category === 'DIP' || tpl.category === 'FIN') { score += 20; }
    }
    if (speaker.factionId === 'military' && tpl.category === 'MIL') { score += 8; }
    if (speaker.factionId === 'royal' && (tpl.id === 'C02' || tpl.id === 'A06')) { score += 10; }
    if (speaker.factionId === 'clan' && tpl.id === 'P02') { score += 10; }
    if (speaker.factionId === 'scholar' && (tpl.category === 'FIN' || tpl.category === 'PER')) { score += 6; }
    if (speaker.ambition >= 60 && (tpl.id === 'P01' || tpl.id === 'C03' || tpl.id === 'P02')) { score += 10; }
    if (speaker.integrity < Game.Court.DEFAULT_CONST.LIE_INTEGRITY_THRESHOLD && tpl.schemerCapable) { score += 8; }
    if (speaker.foreignTie && tpl.category === 'DIP') { score += 12; }
    var cCnt = (state.audience && state.audience.stats && state.audience.stats.byCategory[tpl.category]) || 0;
    return score / (1 + cCnt * 0.08);
  }

  function pickOpponentForSpeaker(tpl, speaker, actives, rng) {
    var rem = actives.filter(function (m) { return m.id !== speaker.id; });
    if (rem.length === 0) { return speaker; }
    var sorted = rem.slice().sort(function (a, b) {
      return (speaker.ties[a.id] || 0) - (speaker.ties[b.id] || 0);
    });
    if (tpl.id === 'C01' || tpl.id === 'C03') { return sorted[0]; }
    if (tpl.opponentRole === 'military') {
      var mil = rem.filter(function (m) { return m.factionId === 'military' || m.troopShare >= 15; });
      if (mil.length) { return rng.pick(mil); }
    } else if (tpl.opponentRole === 'civil') {
      var civ = rem.filter(function (m) { return m.title === '太宰' || m.title === '司徒' || m.title === '司空' || m.factionId === 'scholar'; });
      if (civ.length) { return rng.pick(civ); }
    } else if (tpl.opponentRole === 'clan') {
      var cl = rem.filter(function (m) { return m.factionId === 'clan'; });
      if (cl.length) { return rng.pick(cl); }
    }
    return rng.bool(0.55) ? sorted[0] : rng.pick(rem);
  }

  function buildStances(tpl, itemId, proposer, opponent, speakers, targetCountryId, reasonRng, stanceRng) {
    var out = [];
    var i;
    for (i = 0; i < speakers.length; i += 1) {
      var m = speakers[i];
      if (m.id === proposer.id) { continue; }
      var stance = 'abstain';
      if (m.id === opponent.id) {
        stance = 'oppose';
      } else {
        var score = 0;
        var tieP = m.ties[proposer.id] || 0;
        var tieO = m.ties[opponent.id] || 0;
        if (m.clanId && m.clanId === proposer.clanId) { score += 25; }
        if (m.factionId === proposer.factionId) { score += 14; }
        if (m.factionId === opponent.factionId) { score -= 10; }
        score += (tieP - tieO) * 0.4;
        if (tpl.category === 'DIP' && m.foreignTie && targetCountryId && m.foreignTie.countryId === targetCountryId) {
          score += 30;
        }
        score += stanceRng.int(-15, 15);
        if (score >= 12) { stance = 'support'; }
        else if (score <= -12) { stance = 'oppose'; }
        else { stance = 'abstain'; }
      }
      // 修正 4：表態理由候選集僅依 (category, stance)，抽選不依奸臣身分
      var cands = Game.Exp4app._templates.getStanceReasonCandidates(tpl.category, stance);
      var rRng = reasonRng.fork(itemId + ':' + m.id + ':' + stance);
      var reason = rRng.pick(cands);
      var maxLen = EC2().AUDIENCE_STANCE_MAX_CHARS;
      if (reason.length > maxLen) { reason = reason.slice(0, maxLen - 1) + '…'; }
      out.push({
        ministerId: m.id,
        ministerName: m.name,
        ministerTitle: m.title,
        surname: Game.Court._initHelpers.extractSurname(m.name),
        factionColor: (Game.Exp4ap.DEFAULT_CONST.FACTIONS[m.factionId] || Game.Exp4ap.DEFAULT_CONST.FACTIONS.clan).color,
        stance: stance,
        stanceLabel: stance === 'support' ? '附議' : (stance === 'oppose' ? '反對' : '不語'),
        reason: reason
      });
    }
    return out;
  }

  function previewAudienceItem(world, state, cid, itemId, decision, B, W) {
    var item = findCurrentItem(state, itemId);
    if (!item) { return { ok: false, code: 'NO_ITEM', message: '找不到指定朝會議案。', changes: [], risks: [], effectMonths: 0 }; }
    var cur = state.audience.current;
    if (decision === 'defer') {
      var willLapse = item.deferCount >= 1;
      return {
        ok: true, code: 'OK',
        message: willLapse ? '此案已留中一次，本次不准即作罷。' : '留中暫緩，延至下次朝會再議（無即時懲罰）。',
        changes: [], risks: willLapse ? ['提議大臣將微有失意。'] : [], effectMonths: 0,
        delayedPublicHint: null, satisfiedNames: [], dissatisfiedNames: []
      };
    }
    if (decision === 'approve' && cur.approvedCount >= cur.maxApprove) {
      return { ok: false, code: 'APPROVE_LIMIT_REACHED', message: '本次朝會准奏已達上限（' + cur.maxApprove + '/' + cur.maxApprove + '）。', changes: [], risks: [], effectMonths: 0 };
    }
    var tpl = Game.Exp4ap._memEngine.findTemplateById(item.templateId);
    var optId = decision === 'approve' ? 'approve' : 'reject';
    return Game.Exp4ap._memResolve.previewOptionCore(world, state, cid, item, tpl, optId, B, W);
  }

  function decideAudienceItem(world, state, cid, itemId, decision, B, T, W, CT, EC) {
    var c2 = EC2();
    var aud = Game.Exp4app._audience.ensureAudienceState(state);
    var cur = aud.current;
    if (!cur || cur.closed) { return { ok: false, code: 'NO_AUDIENCE', message: '目前無進行中之朝會。', receipt: null }; }
    var item = findCurrentItem(state, itemId);
    if (!item) { return { ok: false, code: 'NO_ITEM', message: '找不到指定議案。', receipt: null }; }
    if (item.decision) { return { ok: false, code: 'ALREADY_DECIDED', message: '此議案已裁決。', receipt: null }; }

    var cc = state.court.countries[cid];
    var pm = findMinister(cc, item.proposerId);

    if (decision === 'defer') {
      if (item.deferCount >= 1) {
        item.decision = 'lapsed';
        if (pm && pm.status === 'active') {
          pm.grievance = clampInt(pm.grievance + c2.AUDIENCE_LAPSE_PROPOSER_GRIEV, 0, 100);
          pm.rebelPressure = Game.Court._rebel.computeRebelPressure(pm, CT);
        }
        aud.stats.lapsed += 1;
        return {
          ok: true, code: 'OK', message: '「' + item.title + '」已留中一次，本次作罷。',
          receipt: { ok: true, itemId: item.id, decision: 'lapsed', summary: '前朝留中議案「' + item.title + '」作罷。', changes: [], satisfiedNames: [], dissatisfiedNames: [item.proposerTitle + ' ' + item.proposerName], delayedPublicHint: null }
        };
      }
      item.decision = 'deferred';
      aud.stats.deferred += 1;
      return {
        ok: true, code: 'OK', message: '已將「' + item.title + '」留中，延至下次朝會再議。',
        receipt: { ok: true, itemId: item.id, decision: 'deferred', summary: '「' + item.title + '」留中，延至下次朝會再議。', changes: [], satisfiedNames: [], dissatisfiedNames: [], delayedPublicHint: null }
      };
    }

    if (decision === 'approve' && cur.approvedCount >= cur.maxApprove) {
      return { ok: false, code: 'APPROVE_LIMIT_REACHED', message: '本次朝會准奏已達上限（' + cur.maxApprove + '/' + cur.maxApprove + '）。', receipt: null };
    }

    var tpl = Game.Exp4ap._memEngine.findTemplateById(item.templateId);
    var optId = decision === 'approve' ? 'approve' : 'reject';
    var res = Game.Exp4ap._memResolve.applyOptionCore(world, state, cid, item, tpl, optId, B, T, W, CT, EC, { skipBaseAtt: true });
    if (!res.ok) { return res; }

    var sat = [];
    var dis = [];
    if (decision === 'approve') {
      cur.approvedCount += 1;
      item.decision = 'approved';
      aud.stats.approved += 1;
      if (pm && pm.status === 'active') {
        pm.grievance = clampInt(pm.grievance + c2.AUDIENCE_APPROVE_PROPOSER_GRIEV, 0, 100);
        pm.loyalty = clampInt(pm.loyalty + c2.AUDIENCE_APPROVE_PROPOSER_LOYALTY, 0, 100);
        pm.rebelPressure = Game.Court._rebel.computeRebelPressure(pm, CT);
        sat.push(item.proposerTitle + ' ' + item.proposerName);
      }
      (item.stances || []).forEach(function (st) {
        var sm = findMinister(cc, st.ministerId);
        if (!sm || sm.status !== 'active') { return; }
        if (st.stance === 'support') {
          sm.grievance = clampInt(sm.grievance + c2.AUDIENCE_APPROVE_SUPPORTER_GRIEV, 0, 100);
          sm.rebelPressure = Game.Court._rebel.computeRebelPressure(sm, CT);
          sat.push(st.ministerTitle + ' ' + st.ministerName);
        } else if (st.stance === 'oppose') {
          sm.grievance = clampInt(sm.grievance + c2.AUDIENCE_APPROVE_OPPOSER_GRIEV, 0, 100);
          sm.rebelPressure = Game.Court._rebel.computeRebelPressure(sm, CT);
          dis.push(st.ministerTitle + ' ' + st.ministerName);
        }
      });
    } else {
      item.decision = 'rejected';
      aud.stats.rejected += 1;
      if (pm && pm.status === 'active') {
        pm.grievance = clampInt(pm.grievance + c2.AUDIENCE_REJECT_PROPOSER_GRIEV, 0, 100);
        pm.loyalty = clampInt(pm.loyalty + c2.AUDIENCE_REJECT_PROPOSER_LOYALTY, 0, 100);
        pm.rebelPressure = Game.Court._rebel.computeRebelPressure(pm, CT);
        dis.push(item.proposerTitle + ' ' + item.proposerName);
      }
      (item.stances || []).forEach(function (st) {
        var sm = findMinister(cc, st.ministerId);
        if (!sm || sm.status !== 'active') { return; }
        if (st.stance === 'support') {
          sm.grievance = clampInt(sm.grievance + c2.AUDIENCE_REJECT_SUPPORTER_GRIEV, 0, 100);
          sm.rebelPressure = Game.Court._rebel.computeRebelPressure(sm, CT);
          dis.push(st.ministerTitle + ' ' + st.ministerName);
        } else if (st.stance === 'oppose') {
          sm.grievance = clampInt(sm.grievance + c2.AUDIENCE_REJECT_OPPOSER_GRIEV, 0, 100);
          sm.rebelPressure = Game.Court._rebel.computeRebelPressure(sm, CT);
          sat.push(st.ministerTitle + ' ' + st.ministerName);
        }
      });
    }

    if (Game.Exp4ap._rel) {
      var firstSup = (item.stances || []).filter(function (s) { return s.stance === 'support'; })[0];
      var firstOpp = (item.stances || []).filter(function (s) { return s.stance === 'oppose'; })[0];
      if (firstSup) {
        Game.Exp4ap._rel.recordCourtRelation(state, item.proposerId, firstSup.ministerId, 'ally', 'confirmed', '第' + state.year + '年' + state.month + '月朝會附議', state.year, state.month);
      }
      if (firstOpp) {
        Game.Exp4ap._rel.recordCourtRelation(state, item.proposerId, firstOpp.ministerId, 'rival', 'confirmed', '第' + state.year + '年' + state.month + '月朝會廷爭', state.year, state.month);
      }
    }

    Game.Exp4ap._memEngine.pushRecentAction(pm, '第' + state.year + '年' + state.month + '月朝會奏「' + item.title + '」', EC);
    res.receipt.decision = item.decision;
    res.receipt.satisfiedNames = sat;
    res.receipt.dissatisfiedNames = dis;
    return res;
  }

  Game.Exp4app._audResolve = {
    scoreTemplateForSpeaker: scoreTemplateForSpeaker,
    pickOpponentForSpeaker: pickOpponentForSpeaker,
    buildStances: buildStances,
    previewAudienceItem: previewAudienceItem,
    decideAudienceItem: decideAudienceItem
  };
})(window.Game);
