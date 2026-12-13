/**
 * logic/negotiation_view.js
 * 4B-4 B3 / C1 純感知談判視圖建構器（嚴禁讀洩漏真實底線、耐心確值或兵力比確值，零 DOM）。
 */
(function (Game) {
  'use strict';

  function NC() { return Game.Negotiation.DEFAULT_CONST; }

  function buildPatienceInterval(world, sess, nc) {
    var tr = sess.truth;
    var truePat = Math.max(0, Math.min(100, Math.round(tr.patience || 0)));
    var maxPat = Math.max(1, tr.maxPatience || 60);
    var truePct = Math.round((truePat / maxPat) * 100);
    var envoyFactor = Math.max(0, Math.min(1, ((tr.envoyAbility || 50) - 35) / 60));
    var intelFactor = Math.max(0, Math.min(1, tr.intelQuality || 0.3));
    var halfW = Math.round(nc.EST_BASE_HALF - envoyFactor * nc.EST_ENVOY_NARROW - intelFactor * nc.EST_INTEL_NARROW);
    halfW = Math.max(nc.EST_MIN_HALF, Math.min(nc.EST_MAX_HALF, halfW));
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('neg_est:' + sess.id + ':' + sess.round);
    var shift = rng.int(-Math.floor(halfW * 0.6), Math.floor(halfW * 0.6));
    var rawCenter = truePct + shift;
    var step = nc.EST_ROUND_STEP || 5;
    var low = Math.max(0, Math.floor((rawCenter - halfW) / step) * step);
    var high = Math.min(100, Math.ceil((rawCenter + halfW) / step) * step);
    if (low > truePct) { low = Math.max(0, Math.floor(truePct / step) * step); }
    if (high < truePct) { high = Math.min(100, Math.ceil(truePct / step) * step); }
    if (high <= low) { high = Math.min(100, low + step); }
    var mid = Math.round((low + high) / 2);
    var bandText = '估計約 ' + low + '% ～ ' + high + '%';
    var moodLabel = mid <= 30 ? '幾近耐盡' : (mid <= 55 ? '尚可周旋' : '從容有餘');
    return { lowPct: low, highPct: high, midPct: mid, width: high - low, text: bandText, moodLabel: moodLabel };
  }

  function buildRiskHint(patienceEst, tr, sess) {
    if (sess.status !== 'active') {
      return sess.status === 'deal' ? '雙方已達成協議，可收起使節覆命。'
        : (sess.status === 'withdrawn' ? '對方已退讓撤回，無需再議。' : '談判已然破裂，須備應變之策。');
    }
    if (patienceEst.highPct <= 35 || patienceEst.midPct <= 32) {
      return '對方似乎已無耐心，強硬或拖延恐致破局！';
    }
    if (tr.powerRatio >= 1.25) {
      return '我方兵勢似弱於彼，威脅恐成虛張聲勢，一旦識破將破局損信。';
    }
    if (sess.round >= tr.maxRounds) {
      return '此乃最後一回合，若未能讓步或利誘成約，恐將無功而返。';
    }
    return '局勢尚在拉鋸之中，宜視我方籌碼權衡讓步、威脅或利誘。';
  }

  function buildBottomLineHint(world, sess) {
    var tr = sess.truth;
    var gap = (tr.bottomLine || 50) - (sess.termValue || 40);
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('neg_bl:' + sess.id + ':' + sess.round);
    var jitter = rng.int(-5, 5);
    var perceivedGap = gap + jitter;
    if (perceivedGap <= 8) { return '對方語氣漸緩，似已接近底線，再退一步或行禮可成。'; }
    if (perceivedGap <= 20) { return '對方仍有所求，尚在討價還價之間。'; }
    return '對方要價甚堅，距其心目底線尚有距離。';
  }

  function buildNegotiationView(world, state, playerCid) {
    if (!world || !state || !state.war || !state.war.negotiation) { return null; }
    var nc = NC();
    var sess = state.war.negotiation.active;
    var recent = state.war.negotiation.recentOutcomes || [];
    if (!sess) {
      return { hasActive: false, recentOutcomes: recent.slice() };
    }
    var patEst = buildPatienceInterval(world, sess, nc);
    var pCd = state.countries[playerCid] || { treasury: 0, foodStock: 0, troops: 0 };
    var u = Game.War._util;
    var bribeCost = Game.Negotiation._engine.computeBribeCost(state, playerCid);
    var ratingFn = Game.Exp4b15c && Game.Exp4b15c._rebelEst ? Game.Exp4b15c._rebelEst.abilityRatingOf : null;
    var envoyRating = ratingFn ? ratingFn(sess.truth.envoyAbility || 50) : '乙中';

    var actions = nc.ACTIONS.map(function (act) {
      var ok = sess.status === 'active';
      var reason = nc.ACTION_HINTS[act];
      if (act === 'BRIBE') {
        if (!bribeCost.ok) { ok = false; reason = '府庫與存糧不足，無法利誘。'; }
        else { reason = '贈 ' + bribeCost.gold + ' 金 ' + bribeCost.food + ' 石糧，促成協議並緩和對方態度'; }
      }
      return { action: act, label: nc.ACTION_LABELS[act], ok: ok, hint: reason };
    });

    return {
      hasActive: true,
      id: sess.id,
      kind: sess.kind,
      kindLabel: nc.KIND_LABELS[sess.kind] || sess.kind,
      status: sess.status,
      aiCountryId: sess.aiCountryId,
      aiName: sess.aiName,
      round: sess.round,
      maxRoundsHint: sess.stalledOnce ? '已展延一回合' : '約 2～4 回合決斷',
      envoyName: sess.envoyName,
      envoyTitle: sess.envoyTitle,
      envoyRating: envoyRating,
      termSummary: sess.termSummary,
      lastAiLine: sess.lastAiLine,
      history: (sess.history || []).slice(),
      patienceEst: patEst,
      bottomLineHint: buildBottomLineHint(world, sess),
      riskHint: buildRiskHint(patEst, sess.truth, sess),
      playerCardHints: {
        ledgerTroops: pCd.troops || 0,
        ledgerTreasury: pCd.treasury || 0,
        ledgerFood: pCd.foodStock || 0,
        allyCount: u.alliesOf(state, playerCid).length,
        cityCount: u.ownedNodes(state, playerCid).length
      },
      actions: actions,
      recentOutcomes: recent.slice()
    };
  }

  Game.Negotiation._view = {
    buildPatienceInterval: buildPatienceInterval,
    buildNegotiationView: buildNegotiationView
  };
})(window.Game);
