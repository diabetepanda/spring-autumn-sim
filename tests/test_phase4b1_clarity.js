/**
 * tests/test_phase4b1_clarity.js
 * 4B-1 資訊清楚化測試 55～60（只驗證顯示層，不改既有判定）：
 * - 55：真實兵力改變、感知不變時，建議守軍不變
 * - 56：沒有鄰境情報時建議守軍為不詳
 * - 57：兵力上限拆解各項加總等於實際上限
 * - 58：科技白話估算與實際效果誤差 ≤ 1%
 * - 59：證據強弱只依感知資料
 * - 60：有 nodeIntel 時資訊列不再出現「遠邦虛實不詳」
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function within1pct(est, actual) {
    if (actual === 0) { return est === 0; }
    return Math.abs(est - actual) / Math.abs(actual) <= 0.01;
  }

  function boot(seed) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T);
    return { world: world, pid: pid, state: state, B: B, T: T, W: Game.War.DEFAULT_CONST };
  }

  function ownCityWithAdvice(ctx) {
    var cities = Game.War._view.buildCityListView(ctx.world, ctx.state, ctx.pid, ctx.W);
    var i;
    for (i = 0; i < cities.length; i += 1) {
      Game.Clarity.resetGarrisonAdviceCache();
      var adv = Game.Clarity.adviseOne(ctx.world, ctx.state, ctx.pid, cities[i].nodeId, null);
      if (adv && adv.hasThreatIntel && typeof adv.recommendedCount === 'number') {
        return { nodeId: cities[i].nodeId, advice: adv };
      }
    }
    return null;
  }

  function runTest55GarrisonIgnoresTruth() {
    var ctx = boot('CLARITY_GAR_55');
    var hit = ownCityWithAdvice(ctx);
    if (!hit) { return { pass: false, detail: '找不到有鄰境情報的本城' }; }
    var before = Game.Serialize.canonicalStringify(ctx.state);
    var st2 = Game.Serialize.deepClone(ctx.state);
    Object.keys(st2.countries).forEach(function (cid) {
      if (cid !== ctx.pid) { st2.countries[cid].troops = 99999; }
    });
    (st2.war.armies || []).forEach(function (a) {
      if (a.ownerCountryId !== ctx.pid) { a.troops = 88888; }
    });
    if (st2.war.minors) {
      Object.keys(st2.war.minors).forEach(function (k) { st2.war.minors[k].troops = 77777; });
    }
    Object.keys(st2.war.nodeDefenses || {}).forEach(function (nid) {
      if (st2.nodeOwners[nid] !== ctx.pid) { st2.war.nodeDefenses[nid] = ctx.W.NODE_DEFENSE_MAX; }
    });
    Game.Clarity.resetGarrisonAdviceCache();
    var mutated = Game.Clarity.adviseOne(ctx.world, st2, ctx.pid, hit.nodeId, null);
    Game.Clarity.resetGarrisonAdviceCache();
    var again = Game.Clarity.adviseOne(ctx.world, ctx.state, ctx.pid, hit.nodeId, null);
    var unchanged = again.recommendedCount === mutated.recommendedCount &&
      again.recommendText === mutated.recommendText &&
      again.perceivedThreatCount === mutated.perceivedThreatCount;
    var stepOk = again.recommendedCount % Game.Clarity.DEFAULT_CONST.GARRISON_TROOP_STEP === 0;
    var noMut = Game.Serialize.canonicalStringify(ctx.state) === before;
    return { pass: unchanged && stepOk && noMut && again.hasThreatIntel, detail: again.recommendText };
  }

  function runTest56UnknownWithoutIntel() {
    var ctx = boot('CLARITY_GAR_56');
    var cities = Game.War._view.buildCityListView(ctx.world, ctx.state, ctx.pid, ctx.W);
    if (!cities.length) { return { pass: false, detail: '無本城' }; }
    var st = Game.Serialize.deepClone(ctx.state);
    st.perception.nodeIntel = {};
    st.perception.intel = [];
    Game.Clarity.resetGarrisonAdviceCache();
    var adv = Game.Clarity.adviseOne(ctx.world, st, ctx.pid, cities[0].nodeId, null);
    var phrase = Game.Clarity.DEFAULT_CONST.GARRISON_UNKNOWN_TEXT;
    var pass = adv && adv.hasThreatIntel === false && adv.recommendedCount === null &&
      adv.recommendText === phrase && adv.recommendText.indexOf('不詳') !== -1;
    return { pass: pass, detail: adv ? adv.recommendText : 'null' };
  }

  function runTest57CapBreakdown() {
    var W = Game.War.DEFAULT_CONST;
    var rate = W.MAX_TROOPS_PER_POP;
    var samples = [0, 1, 20000, 12345];
    var i;
    for (i = 0; i < samples.length; i += 1) {
      var ex = Game.ClarityText.explainTroopCap(samples[i], rate);
      var sum = ex.items.reduce(function (s, it) { return s + it.amount; }, 0);
      var actual = Math.floor(samples[i] * rate);
      if (sum !== ex.cap || ex.sum !== ex.cap || ex.cap !== actual) {
        return { pass: false, detail: '樣本 ' + samples[i] + ' cap=' + ex.cap + ' sum=' + sum };
      }
    }
    var ctx = boot('CLARITY_CAP_57');
    var cd = ctx.state.countries[ctx.pid];
    var live = Game.ClarityText.explainTroopCap(cd.population, rate);
    var liveSum = live.items.reduce(function (s, it) { return s + it.amount; }, 0);
    var cities = Game.War._sessionState.getCityListView(ctx.world, ctx.pid, ctx.state);
    var cityOk = cities.every(function (c) {
      return c.capExplain && c.capExplain.sum === c.capExplain.cap && c.capExplain.cap === c.manpowerCap &&
        c.countryCap === live.cap;
    });
    var singleText = live.text.indexOf('合計') === -1;
    var multi = Game.ClarityText.formatCapText([
      { text: '戶口 2,000 × 每口可養 5.5 = 11,000', amount: 11000 },
      { text: '其他 +500', amount: 500 }
    ], 11500);
    var multiOk = multi.indexOf('合計 11,500') !== -1;
    var pass = liveSum === live.cap && live.cap === Math.floor(cd.population * rate) && cityOk && cities.length > 0 && singleText && multiOk;
    return { pass: pass, detail: live.text };
  }

  function harvestActual(world, state, pid, B, T) {
    var clone = Game.Serialize.deepClone(state);
    var before = clone.countries[pid].foodStock;
    Game.Turn._foodPop.settleFoodAndPopMonth(world, clone, { isHarvest: true }, {}, B, T, pid);
    return clone.countries[pid].foodStock - before;
  }

  function runTest58EffectMatches() {
    var ctx = boot('CLARITY_TECH_58');
    var cd = ctx.state.countries[ctx.pid];
    cd.foodYield = 15000;
    cd.pendingHarvestBonus = 0;
    cd.pendingHarvestPenalty = 0;
    cd.foodStock = 50000;
    cd.population = 20000;
    var plain = Game.ClarityText.harvestPlain(ctx.state, ctx.pid, 0.08);
    var withBonus = Game.Serialize.deepClone(ctx.state);
    withBonus.countries[ctx.pid].pendingHarvestBonus = 0.08;
    var actual = harvestActual(ctx.world, withBonus, ctx.pid, ctx.B, ctx.T) -
      harvestActual(ctx.world, ctx.state, ctx.pid, ctx.B, ctx.T);
    var harvestOk = within1pct(plain.amount, actual) && plain.text.indexOf('8%') !== -1;

    var popPlain = Game.ClarityText.popPlain(ctx.state, ctx.pid, 0.004);
    var popActual = Math.max(1, Math.round(cd.population * 0.004));
    var popOk = within1pct(popPlain.amount, popActual);

    var border = Game.ClarityText.borderPlain(ctx.state, ctx.pid, 0.12);
    var owned = Game.War._util.ownedNodes(ctx.state, ctx.pid);
    var nid = owned[owned.length - 1];
    var cur = ctx.state.war.nodeDefenses[nid] || 1;
    var next = Math.min(ctx.W.NODE_DEFENSE_MAX, Number((cur + 0.12).toFixed(2)));
    var borderActual = Number((next - cur).toFixed(2));
    var borderOk = within1pct(border.amount, borderActual);

    var pen = Game.ClarityText.harvestPlain(ctx.state, ctx.pid, -ctx.W.CONSCRIPT_BUSY_HARVEST_PENALTY);
    var penalized = Game.Serialize.deepClone(ctx.state);
    penalized.countries[ctx.pid].pendingHarvestPenalty = ctx.W.CONSCRIPT_BUSY_HARVEST_PENALTY;
    var penActual = harvestActual(ctx.world, ctx.state, ctx.pid, ctx.B, ctx.T) -
      harvestActual(ctx.world, penalized, ctx.pid, ctx.B, ctx.T);
    var penOk = within1pct(pen.amount, penActual);

    var preview = Game.War._preview.previewStateCommand(
      ctx.world, ctx.state, ctx.pid, { type: 'ENCOURAGE_FARM' }, ctx.B, ctx.T, ctx.W
    );
    var shown = (preview.changes || []).filter(function (ch) { return ch.effectKind === 'harvestBonus'; })[0];
    var previewOk = shown && within1pct(shown.effectAmount, actual) && preview.message.indexOf('+8%') === -1;

    return {
      pass: harvestOk && popOk && borderOk && penOk && previewOk,
      detail: '糧 ' + plain.amount + '/' + actual + ' 人 ' + popPlain.amount + '/' + popActual +
        ' 防 ' + border.amount + '/' + borderActual + ' 罰 ' + pen.amount + '/' + penActual
    };
  }

  function situationTier(world, state, pid) {
    var cards = Game.Exp4ap._cards.buildCourtCardsView(world, state, pid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST);
    var sit = Game.Clarity.buildCourtSituation(world, state, pid, cards);
    var acc = sit && sit.accusations && sit.accusations[0];
    return acc ? acc.evidenceTier : null;
  }

  function runTest59EvidencePerceptionOnly() {
    var ctx = boot('CLARITY_EV_59');
    var cc = ctx.state.court.countries[ctx.pid];
    var a = cc.ministers[0];
    var b = cc.ministers[1];
    Game.Exp4ap._memEngine.ensureMemorialsState(ctx.state);
    ctx.state.memorials.active.push({
      id: 'MEM_TEST_59', templateId: 'C01', category: 'FAC', title: '朝臣彈劾政敵請貶斥',
      summary: a.name + '上疏彈劾' + b.name, proposerId: a.id, proposerName: a.name, proposerTitle: a.title,
      opponentId: b.id, opponentName: b.name, opponentTitle: b.title,
      createdYear: ctx.state.year, createdMonth: ctx.state.month, deadlineAbsMonth: ctx.state.absMonth + 3, status: 'active'
    });
    ctx.state.court.signs.push({
      signId: 'SG59', countryId: ctx.pid, ministerId: b.id, ministerName: b.name, code: 'S_ENVOY',
      arriveAbsMonth: ctx.state.absMonth, year: ctx.state.year, month: ctx.state.month,
      arriveYear: ctx.state.year, arriveMonth: ctx.state.month, summary: '已抵達徵兆', source: 'test'
    });
    a.reportStats.correct = 4;
    a.reportStats.wrong = 1;
    var tier1 = situationTier(ctx.world, ctx.state, ctx.pid);
    b.loyalty = 3;
    b.integrity = 2;
    b.grievance = 99;
    b.ability = 5;
    b.ambition = 99;
    b.foreignTie = { countryId: 'X', kind: 'spy' };
    a.loyalty = 1;
    a.integrity = 1;
    ctx.state.countries[Object.keys(ctx.state.countries).filter(function (id) { return id !== ctx.pid; })[0]].troops = 123456;
    var tier2 = situationTier(ctx.world, ctx.state, ctx.pid);
    var facts = {
      accuserCorrect: 4, accuserWrong: 1, accusedSignCount: 1, relationConfirmed: false
    };
    var direct = Game.Clarity.gradeEvidence(facts).tier;
    var pass = tier1 && tier1 === tier2 && tier1 === direct && (tier1 === '薄弱' || tier1 === '可信' || tier1 === '確鑿');
    return { pass: pass, detail: tier1 + '→' + tier2 };
  }

  function runTest60InspectLine() {
    var ctx = boot('CLARITY_LINE_60');
    var intel = ctx.state.perception.nodeIntel || {};
    var nid = Object.keys(intel).sort()[0];
    if (!nid) { return { pass: false, detail: '沒有 nodeIntel' }; }
    var view = Game.War._sessionState.getNodeInspectView(ctx.world, ctx.pid, ctx.state, nid);
    var hasIntelOk = view && view.inspectLine && view.inspectLine.indexOf('遠邦虛實不詳') === -1;
    var st2 = Game.Serialize.deepClone(ctx.state);
    st2.perception.nodeIntel = {};
    if (st2.perception.countrySnapshots) {
      Object.keys(st2.perception.countrySnapshots).forEach(function (cid) {
        if (cid === ctx.pid) { return; }
        st2.perception.countrySnapshots[cid].foodStatusCode = 'UNKNOWN';
        st2.perception.countrySnapshots[cid].foodStatusText = '遠邦消息未至，倉廩虛實尚待傳報。';
      });
    }
    var hidden = Game.War._sessionState.getNodeInspectView(ctx.world, ctx.pid, st2, nid);
    var hiddenOk = hidden && hidden.inspectLine && hidden.inspectLine.indexOf('遠邦虛實不詳') !== -1 &&
      hidden.inspectLine.indexOf('稅／糧：不詳') !== -1;
    var st3 = Game.Serialize.deepClone(ctx.state);
    var owner = st3.perception.perceivedNodeOwners[nid];
    var snap = st3.perception.countrySnapshots[owner];
    if (snap) {
      snap.foodStatusCode = 'STABLE';
      snap.foodStatusText = '倉儲尚稱安穩，可敷數月軍民口糧。';
    }
    var knownFood = Game.War._sessionState.getNodeInspectView(ctx.world, ctx.pid, st3, nid);
    var foodOk = knownFood && knownFood.inspectLine.indexOf('遠邦虛實不詳') === -1 &&
      knownFood.inspectLine.indexOf('稅／糧：不詳') === -1 &&
      knownFood.inspectLine.indexOf('倉儲尚稱安穩') !== -1;
    return { pass: Boolean(hasIntelOk && hiddenOk && foodOk), detail: view ? view.inspectLine : '' };
  }

  function factionsConsistent(factions) {
    var i;
    for (i = 0; i < factions.length; i += 1) {
      var f = factions[i];
      var omitted = f.omittedCount || 0;
      if (f.memberCount !== (f.memberNames || []).length + omitted) { return false; }
      if (f.memberCount <= 0) { return false; }
    }
    return factions.length > 0;
  }

  function campNamed(factions, needle) {
    var i;
    for (i = 0; i < factions.length; i += 1) {
      if (factions[i].title.indexOf(needle) !== -1) { return factions[i]; }
    }
    return null;
  }

  function runTest61FactionListAndStability() {
    var packed = Game.Clarity.packFactionNames([
      { title: '甲', name: '一' }, { title: '甲', name: '二' }, { title: '甲', name: '三' },
      { title: '甲', name: '四' }, { title: '甲', name: '五' }
    ], 4);
    var packOk = packed.memberCount === 5 && packed.memberNames.length === 4 && packed.omittedCount === 1 &&
      packed.memberCount === packed.memberNames.length + packed.omittedCount;

    var ctx = boot('ACCUSE_1');
    var before = Game.Clarity.buildCourtSituation(ctx.world, ctx.state, ctx.pid, null);
    var step = Game.Turn.stepOneMonth(ctx.world, ctx.state, ctx.pid, ctx.B, ctx.T, { isFastForward: true, consecutiveMonths: 1 });
    if (!step.ok) { return { pass: false, detail: '回合失敗' }; }
    var after = Game.Clarity.buildCourtSituation(ctx.world, step.nextState, ctx.pid, null);
    var yan0 = campNamed(before.factions, '偃');
    var nan0 = campNamed(before.factions, '南宮');
    var yan1 = campNamed(after.factions, '偃');
    var nan1 = campNamed(after.factions, '南宮');
    var stable = yan0 && nan0 && yan1 && nan1 &&
      yan1.memberCount === yan0.memberCount && nan1.memberCount === nan0.memberCount &&
      nan1.memberNames.join('、').indexOf('南宮元直') !== -1 &&
      yan1.memberCount < 7;
    var countsOk = factionsConsistent(before.factions) && factionsConsistent(after.factions);

    var bridged = Game.Serialize.deepClone(step.nextState);
    Game.Exp4ap._rel.recordCourtRelation(bridged, 'M_C01_01', 'M_C01_03', 'ally', 'confirmed', '測試用結盟邊', 1, 4);
    var afterAlly = Game.Clarity.buildCourtSituation(ctx.world, bridged, ctx.pid, null);
    var allyOk = campNamed(afterAlly.factions, '偃').memberCount === yan0.memberCount &&
      campNamed(afterAlly.factions, '南宮').memberCount === nan0.memberCount;

    var acc = after.accusations.filter(function (a) { return a.templateId === 'C04'; })[0];
    var copyOk = after.actionTitle.indexOf('沿用') === -1 && acc && acc.options.length === 3 &&
      acc.options.every(function (o) { return o.effectText && o.effectText.indexOf('沿用') === -1; });
    return {
      pass: packOk && stable && countsOk && allyOk && copyOk,
      detail: (yan1 ? yan1.title + yan1.memberCount : '?') + '/' + (nan1 ? nan1.memberNames.join('、') : '?')
    };
  }

  globalScope.GameTestPhase4b1 = {
    runTest55GarrisonIgnoresTruth: runTest55GarrisonIgnoresTruth,
    runTest56UnknownWithoutIntel: runTest56UnknownWithoutIntel,
    runTest57CapBreakdown: runTest57CapBreakdown,
    runTest58EffectMatches: runTest58EffectMatches,
    runTest59EvidencePerceptionOnly: runTest59EvidencePerceptionOnly,
    runTest60InspectLine: runTest60InspectLine,
    runTest61FactionListAndStability: runTest61FactionListAndStability
  };
})(window);
