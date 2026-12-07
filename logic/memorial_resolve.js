/**
 * logic/memorial_resolve.js
 * D-037 奏章選項兩層預覽（即時確切數字＋延遲僅公開說明）、原子批閱結算與回執（裁定 8）。
 * 同一模板之一般版與奸臣版，預覽與回執文字逐字完全相同，絕不洩漏真相。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function clampInt(v, lo, hi) {
    var n = Math.round(v);
    return n < lo ? lo : (n > hi ? hi : n);
  }

  function findActiveMemorial(state, memorialId) {
    var list = (state && state.memorials && Array.isArray(state.memorials.active)) ? state.memorials.active : [];
    var i;
    for (i = 0; i < list.length; i += 1) {
      if (list[i].id === memorialId) { return list[i]; }
    }
    return null;
  }

  function findOption(tpl, optionId) {
    if (!tpl || !Array.isArray(tpl.options)) { return null; }
    var i;
    for (i = 0; i < tpl.options.length; i += 1) {
      if (tpl.options[i].id === optionId) { return tpl.options[i]; }
    }
    return null;
  }

  function findMinister(courtC, mid) {
    if (!courtC || !Array.isArray(courtC.ministers) || !mid) { return null; }
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      if (courtC.ministers[i].id === mid) { return courtC.ministers[i]; }
    }
    return null;
  }

  function findAvailableFiefNode(state, cid, courtC) {
    var held = {};
    courtC.ministers.forEach(function (m) {
      if (m.status === 'active') {
        (m.fiefNodeIds || []).forEach(function (nid) { held[nid] = true; });
      }
    });
    var owned = Game.War._util.ownedNodes(state, cid);
    var i;
    for (i = 0; i < owned.length; i += 1) {
      if (state.nodeTypes[owned[i]] !== '都' && !held[owned[i]]) { return owned[i]; }
    }
    return null;
  }

  function computeImmediateDeltas(state, cid, mem, opt, B, W) {
    var cd = state.countries[cid];
    var cc = state.court.countries[cid];
    var imm = opt.imm || {};
    var out = {
      ok: true, reason: '',
      treasuryDelta: 0, foodDelta: 0, troopsDelta: 0,
      proposerTroopDelta: 0, opponentTroopDelta: 0,
      fiefNodeId: null
    };
    if (imm.treasury) {
      if (imm.treasury < 0 && cd.treasury + imm.treasury < 0) {
        out.ok = false;
        out.reason = '府庫不足（需 ' + (-imm.treasury) + '，現有 ' + cd.treasury + '）。';
        return out;
      }
      out.treasuryDelta = Math.round(imm.treasury);
    }
    if (imm.foodStock) {
      if (imm.foodStock < 0 && cd.foodStock + imm.foodStock < 0) {
        out.ok = false;
        out.reason = '存糧不足（需 ' + (-imm.foodStock) + '）。';
        return out;
      }
      out.foodDelta = Math.round(imm.foodStock);
    }
    if (imm.foodMonths) {
      var consume = Math.max(1, cd.population * B.FOOD_PER_CAPITA);
      var fNeed = Math.round(consume * (-imm.foodMonths));
      if (cd.foodStock < fNeed) {
        out.ok = false;
        out.reason = '倉糧不足以開倉賑災。';
        return out;
      }
      out.foodDelta = -fNeed;
    }
    if (imm.troops) {
      var cap = Math.floor(cd.population * W.MAX_TROOPS_PER_POP);
      out.troopsDelta = Math.max(0, Math.min(imm.troops, cap - cd.troops));
    }
    if (imm.troopsPct) {
      var homeT = Game.War._util.homeTroops(state, cid);
      var cut = Math.min(Math.max(0, homeT - W.DISBAND_MIN_TROOPS), Math.round(cd.troops * (-imm.troopsPct)));
      out.troopsDelta = -cut;
    }
    if (imm.proposerTroopDelta) {
      var pm = findMinister(cc, mem.proposerId);
      if (pm && pm.status === 'active') {
        var sumT = cc.ministers.reduce(function (s, m) { return s + (m.status === 'active' ? m.troopShare : 0); }, 0);
        var maxAdd = Math.max(0, 100 - sumT);
        out.proposerTroopDelta = imm.proposerTroopDelta > 0
          ? Math.min(imm.proposerTroopDelta, maxAdd)
          : Math.max(imm.proposerTroopDelta, -pm.troopShare);
      }
    }
    if (imm.opponentTroopDelta) {
      var om = findMinister(cc, mem.opponentId);
      if (om && om.status === 'active') {
        if (imm.opponentTroopDelta < 0 && om.coupLockUntilAbsMonth !== null && state.absMonth < om.coupLockUntilAbsMonth) {
          out.ok = false;
          out.reason = om.name + '方才逼宮專權，短期內無法削減其兵權。';
          return out;
        }
        out.opponentTroopDelta = Math.max(imm.opponentTroopDelta, -om.troopShare);
      }
    }
    if (imm.grantFiefToProposer) {
      var fn = findAvailableFiefNode(state, cid, cc);
      if (!fn) {
        out.ok = false;
        out.reason = '目前無閒置非國都城邑可加封。';
        return out;
      }
      out.fiefNodeId = fn;
    }
    return out;
  }

  function classifyAttitudeLists(mem, opt) {
    var att = opt.att || {};
    var sat = [];
    var dis = [];
    var pNet = (att.pL || 0) - (att.pG || 0);
    var oNet = (att.oL || 0) - (att.oG || 0);
    if (pNet > 0) { sat.push(mem.proposerTitle + ' ' + mem.proposerName); }
    else if (pNet < 0) { dis.push(mem.proposerTitle + ' ' + mem.proposerName); }
    if (oNet > 0) { sat.push(mem.opponentTitle + ' ' + mem.opponentName); }
    else if (oNet < 0) { dis.push(mem.opponentTitle + ' ' + mem.opponentName); }
    return { satisfied: sat, dissatisfied: dis };
  }

  /**
   * 兩層預覽核心（裁定 8）：絕不讀取任何真相鍵（isSchemerVariant / secretDelayedSpec 等）
   */
  function previewOptionCore(world, state, cid, mem, tpl, optionId, B, W) {
    if (!mem) { return { ok: false, code: 'NO_MEMORIAL', message: '找不到指定之待批奏章。', changes: [], risks: [], effectMonths: 0 }; }
    var opt = findOption(tpl, optionId);
    if (!tpl || !opt) { return { ok: false, code: 'NO_OPTION', message: '無效的批閱選項。', changes: [], risks: [], effectMonths: 0 }; }

    var cd = state.countries[cid];
    var cc = state.court.countries[cid];
    var d = computeImmediateDeltas(state, cid, mem, opt, B, W);
    if (!d.ok) {
      return { ok: false, code: 'CANNOT_APPLY', message: d.reason, changes: [], risks: opt.risks || [], effectMonths: 0, satisfiedNames: [], dissatisfiedNames: [] };
    }

    var changes = [];
    if (d.treasuryDelta !== 0) {
      changes.push({ label: '府庫', before: String(cd.treasury), after: String(cd.treasury + d.treasuryDelta), delta: d.treasuryDelta, direction: d.treasuryDelta > 0 ? 'up' : 'down' });
    }
    if (d.foodDelta !== 0) {
      changes.push({ label: '存糧', before: String(cd.foodStock), after: String(cd.foodStock + d.foodDelta), delta: d.foodDelta, direction: d.foodDelta > 0 ? 'up' : 'down' });
    }
    if (d.troopsDelta !== 0) {
      changes.push({ label: '常備兵冊', before: String(cd.troops), after: String(cd.troops + d.troopsDelta), delta: d.troopsDelta, direction: d.troopsDelta > 0 ? 'up' : 'down' });
    }
    if (d.proposerTroopDelta !== 0) {
      var pm = findMinister(cc, mem.proposerId);
      if (pm) {
        changes.push({ label: pm.name + '帳面兵權', before: pm.troopShare + '%', after: (pm.troopShare + d.proposerTroopDelta) + '%', delta: d.proposerTroopDelta, direction: d.proposerTroopDelta > 0 ? 'up' : 'down' });
      }
    }
    if (d.opponentTroopDelta !== 0) {
      var om = findMinister(cc, mem.opponentId);
      if (om) {
        changes.push({ label: om.name + '帳面兵權', before: om.troopShare + '%', after: (om.troopShare + d.opponentTroopDelta) + '%', delta: d.opponentTroopDelta, direction: d.opponentTroopDelta > 0 ? 'up' : 'down' });
      }
    }
    if (d.fiefNodeId) {
      var pm2 = findMinister(cc, mem.proposerId);
      var cnt = pm2 ? pm2.fiefNodeIds.length : 0;
      changes.push({ label: mem.proposerName + '封地數', before: String(cnt), after: String(cnt + 1), delta: 1, direction: 'up' });
    }
    var imm = opt.imm || {};
    if (imm.publicOrder) {
      changes.push({ label: '民心（趨勢）', before: '現狀', after: imm.publicOrder > 0 ? '回升' : '下降', delta: 0, direction: imm.publicOrder > 0 ? 'up' : 'down' });
    }
    if (imm.morale) {
      changes.push({ label: '士氣（趨勢）', before: '現狀', after: imm.morale > 0 ? '回升' : '下降', delta: 0, direction: imm.morale > 0 ? 'up' : 'down' });
    }
    if (imm.harvestBonus) {
      var hPlain = Game.ClarityText ? Game.ClarityText.harvestPlain(state, cid, imm.harvestBonus) : null;
      changes.push({
        label: '下次秋收', before: '基準',
        after: hPlain ? hPlain.text : ('提升 +' + Math.round(imm.harvestBonus * 100) + '%'),
        delta: hPlain ? hPlain.amount : 0, effectAmount: hPlain ? hPlain.amount : null, effectKind: 'harvestBonus', direction: 'up'
      });
    }

    var attLists = classifyAttitudeLists(mem, opt);
    var hint = opt.delayedPublicHint || null;
    if (opt.delayed && Game.ClarityText) { hint = Game.ClarityText.augmentDelayedHint(state, cid, opt.delayed, hint); }
    var effM = opt.delayed ? opt.delayed.months : (imm.startInvestigation ? Game.Court.DEFAULT_CONST.INVESTIGATE_MONTHS : 0);
    return {
      ok: true, code: 'OK',
      message: '批閱「' + mem.title + '」：' + opt.label,
      changes: changes,
      risks: (opt.risks || []).slice(),
      effectMonths: effM,
      delayedPublicHint: hint,
      satisfiedNames: attLists.satisfied,
      dissatisfiedNames: attLists.dissatisfied
    };
  }

  function previewMemorialOption(world, state, cid, memorialId, optionId, B, W) {
    var mem = findActiveMemorial(state, memorialId);
    if (!mem) { return { ok: false, code: 'NO_MEMORIAL', message: '找不到指定之待批奏章。', changes: [], risks: [], effectMonths: 0 }; }
    var tpl = Game.Exp4ap._memEngine.findTemplateById(mem.templateId);
    return previewOptionCore(world, state, cid, mem, tpl, optionId, B, W);
  }

  function applyOptionCore(world, state, cid, mem, tpl, optionId, B, T, W, CT, EC, opts) {
    var cfg = opts || {};
    var pr = previewOptionCore(world, state, cid, mem, tpl, optionId, B, W);
    if (!pr.ok) { return { ok: false, code: pr.code, message: pr.message, receipt: null }; }
    var opt = findOption(tpl, optionId);
    var cd = state.countries[cid];
    var cc = state.court.countries[cid];
    var Ec = Game.War._economy;
    var d = computeImmediateDeltas(state, cid, mem, opt, B, W);
    var imm = opt.imm || {};

    if (d.treasuryDelta !== 0) {
      cd.treasury = Math.max(0, cd.treasury + d.treasuryDelta);
      Ec.recordLedger(state, cid, cid, 'treasury', d.treasuryDelta, '奏章批閱：' + opt.label);
    }
    if (d.foodDelta !== 0) {
      cd.foodStock = Math.max(0, cd.foodStock + d.foodDelta);
      Ec.recordLedger(state, cid, cid, 'foodStock', d.foodDelta, '奏章批閱：' + opt.label);
    }
    if (d.troopsDelta !== 0) {
      cd.troops = Math.max(1, cd.troops + d.troopsDelta);
      Ec.recordLedger(state, cid, cid, 'troops', d.troopsDelta, '奏章批閱：' + opt.label);
    }
    if (imm.publicOrder) {
      var oNew = clampInt(cd.publicOrder + imm.publicOrder, 0, 100);
      Ec.recordLedger(state, cid, cid, 'publicOrder', oNew - cd.publicOrder, '奏章批閱：' + opt.label);
      cd.publicOrder = oNew;
    }
    if (imm.morale) {
      var mNew = clampInt(cd.morale + imm.morale, 0, 100);
      Ec.recordLedger(state, cid, cid, 'morale', mNew - cd.morale, '奏章批閱：' + opt.label);
      cd.morale = mNew;
    }
    if (imm.credit) {
      var cNew = clampInt(cd.credit + imm.credit, 0, 100);
      Ec.recordLedger(state, cid, cid, 'credit', cNew - cd.credit, '奏章批閱：' + opt.label);
      cd.credit = cNew;
    }
    if (imm.harvestBonus) {
      cd.pendingHarvestBonus = Math.min(W.ENCOURAGE_FARM_BONUS_CAP, (cd.pendingHarvestBonus || 0) + imm.harvestBonus);
    }

    var pm = findMinister(cc, mem.proposerId);
    var om = findMinister(cc, mem.opponentId);
    var att = opt.att || {};
    if (pm && pm.status === 'active') {
      if (d.proposerTroopDelta !== 0) { pm.troopShare = clampInt(pm.troopShare + d.proposerTroopDelta, 0, 100); }
      if (d.fiefNodeId) { pm.fiefNodeIds.push(d.fiefNodeId); pm.fiefExpandedAtAbsMonth = state.absMonth; }
      if (!cfg.skipBaseAtt) {
        pm.loyalty = clampInt(pm.loyalty + (att.pL || 0), 0, 100);
        pm.grievance = clampInt(pm.grievance + (att.pG || 0), 0, 100);
      }
      if (att.pA) { pm.ambition = clampInt(pm.ambition + att.pA, 0, 100); }
      pm.rebelPressure = Game.Court._rebel.computeRebelPressure(pm, CT);
    }
    if (om && om.status === 'active') {
      if (d.opponentTroopDelta !== 0) { om.troopShare = clampInt(om.troopShare + d.opponentTroopDelta, 0, 100); }
      if (!cfg.skipBaseAtt) {
        om.loyalty = clampInt(om.loyalty + (att.oL || 0), 0, 100);
        om.grievance = clampInt(om.grievance + (att.oG || 0), 0, 100);
      }
      om.rebelPressure = Game.Court._rebel.computeRebelPressure(om, CT);
    }
    if (pm && om && att.tie) {
      var nextTie = clampInt((pm.ties[om.id] || 0) + att.tie, -100, 100);
      pm.ties[om.id] = nextTie;
      om.ties[pm.id] = nextTie;
    }

    if (imm.markFriendlyTarget && mem.targetCountryId && Game.Exp4ap._rel) {
      Game.Exp4ap._rel.setDiplomacyEdge(state, cid, mem.targetCountryId, 'friendly', '第' + state.year + '年' + state.month + '月遣使交好', state.year, state.month);
    }
    if (imm.markWaryTarget && mem.targetCountryId && Game.Exp4ap._rel) {
      Game.Exp4ap._rel.setDiplomacyEdge(state, cid, mem.targetCountryId, 'wary', '第' + state.year + '年' + state.month + '月邊境爭執', state.year, state.month);
    }
    if (imm.recognizeRebelTarget && mem.targetCountryId) {
      var recEv = Game.Diplomacy.evalDiplomacy(world, state, cid, { type: 'RECOGNIZE_REBEL', targetCountryId: mem.targetCountryId }, B, T, W);
      if (recEv.ok) { recEv.apply(); }
    }
    if (imm.startInvestigation && om && om.status === 'active') {
      var invPick = cc.ministers.filter(function (x) { return x.status === 'active' && x.id !== om.id; })[0];
      if (invPick) {
        Game.Court._commands.executePlayerCommand(state, world, cid, {
          type: 'INVESTIGATE', targetMinisterId: om.id, investigatorMinisterId: invPick.id
        }, CT);
      }
    }

    // 排程預寫規則之延遲後果（若為奸臣變體則走 secretDelayedSpec，但不反映在回執文字）
    var chosenDelayed = (mem.isSchemerVariant && opt.secretDelayedSpec) ? opt.secretDelayedSpec : opt.delayed;
    if (chosenDelayed) {
      var effCopy = Game.Serialize.deepClone(chosenDelayed.spec || {});
      effCopy.targetCountryId = mem.targetCountryId || null;
      effCopy.opponentId = mem.opponentId || null;
      var deId = 'DE_' + String(state.memorials.nextSeq);
      state.memorials.nextSeq += 1;
      state.memorials.delayedEffects.push({
        id: deId, memorialId: mem.id, optionId: opt.id,
        triggerAbsMonth: state.absMonth + chosenDelayed.months,
        effectSpec: effCopy, label: chosenDelayed.label
      });
    }

    if (!cfg.skipBaseAtt) {
      state.memorials.active = state.memorials.active.filter(function (x) { return x.id !== mem.id; });
      state.memorials.history.push({
        id: mem.id, templateId: mem.templateId, category: mem.category,
        title: mem.title, status: 'resolved', chosenOptionId: opt.id, chosenLabel: opt.label,
        resolvedAbsMonth: state.absMonth
      });
      state.memorials.stats.handled += 1;
    }

    var receipt = {
      ok: true,
      memorialId: mem.id,
      summary: '已批閱「' + mem.title + '」：' + opt.label + '。',
      changes: pr.changes,
      satisfiedNames: pr.satisfiedNames,
      dissatisfiedNames: pr.dissatisfiedNames,
      delayedPublicHint: pr.delayedPublicHint,
      reaction: {
        ministerName: mem.proposerTitle + ' ' + mem.proposerName,
        quote: pr.satisfiedNames.indexOf(mem.proposerTitle + ' ' + mem.proposerName) !== -1
          ? '君侯聖斷，臣謹遵旨辦理。'
          : '臣謹遵君命，不敢復議。'
      }
    };
    return { ok: true, code: 'OK', message: receipt.summary, receipt: receipt };
  }

  function resolveMemorial(world, state, cid, memorialId, optionId, B, T, W, CT, EC) {
    var mem = findActiveMemorial(state, memorialId);
    if (!mem) { return { ok: false, code: 'NO_MEMORIAL', message: '找不到指定之待批奏章。', receipt: null }; }
    var tpl = Game.Exp4ap._memEngine.findTemplateById(mem.templateId);
    return applyOptionCore(world, state, cid, mem, tpl, optionId, B, T, W, CT, EC, null);
  }

  function buildMemorialsView(world, state, cid, B, W, EC) {
    return Game.Exp4ap._session.buildMemorialsViewData(world, state, cid, B, W, EC);
  }

  Game.Exp4ap._memResolve = {
    previewOptionCore: previewOptionCore,
    applyOptionCore: applyOptionCore,
    previewMemorialOption: previewMemorialOption,
    resolveMemorial: resolveMemorial,
    buildMemorialsView: buildMemorialsView
  };
})(window.Game);
