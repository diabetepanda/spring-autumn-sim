/**
 * logic/court_debate_engine.js
 * 4B-5「廷議」核心引擎：觸發、年上限、大臣立場與角色模型發言、派系互駁、真偽計分與事後回饋追蹤。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function CD() { return Game.CourtDebate.DEFAULT_CONST; }
  function Tpl() { return Game.CourtDebate._templates; }

  function ensureDebateState(state) {
    if (!state || !state.court) { return; }
    if (!state.court.debate || typeof state.court.debate !== 'object') {
      state.court.debate = {
        nextSeq: 1,
        yearCount: { year: state.year || 1, count: 0 },
        active: null,
        playerTendency: 'balanced',
        tendencyScore: 0,
        factionRejectStreak: { HAWK: 0, DOVE: 0, NEUTRAL: 0 },
        pendingRetro: [],
        retroLogs: [],
        stats: { totalDebates: 0, adopted: 0, autocrat: 0 }
      };
    }
    var d = state.court.debate;
    if (!d.yearCount) { d.yearCount = { year: state.year || 1, count: 0 }; }
    if (!d.factionRejectStreak) { d.factionRejectStreak = { HAWK: 0, DOVE: 0, NEUTRAL: 0 }; }
    if (!Array.isArray(d.pendingRetro)) { d.pendingRetro = []; }
    if (!Array.isArray(d.retroLogs)) { d.retroLogs = []; }
    if (!d.stats) { d.stats = { totalDebates: 0, adopted: 0, autocrat: 0 }; }
  }

  function getMinisterStance(minister) {
    if (!minister) { return 'NEUTRAL'; }
    var arch = minister.trueArchetype;
    if (arch === 'FIERCE_GENERAL' || arch === 'AMBITIOUS_POWER' || minister.troopShare >= 22 || minister.title === '大司馬' || minister.title === '將軍') {
      return 'HAWK';
    }
    if (arch === 'LOYAL_UPRIGHT' || arch === 'SMOOTH_VETERAN' || arch === 'GREEDY_VILLAIN') {
      return 'DOVE';
    }
    return 'NEUTRAL';
  }

  function classifyRoleTruth(minister) {
    if (!minister) { return 'mediocre'; }
    var cd = CD();
    if (minister.integrity >= 70 && minister.loyalty >= 68) { return 'loyal_blunt'; }
    if (minister.trueArchetype === 'GREEDY_VILLAIN' || (minister.integrity <= 32 && minister.loyalty <= 48)) { return 'flatterer'; }
    if (minister.ability >= cd.CAPABLE_ABILITY_MIN) { return 'capable'; }
    return 'mediocre';
  }

  /** B3. 後台真實計算各選項利弊分數（嚴格隱藏於 active.truth） */
  function computeTrueOptionScores(world, state, playerCid, topic, ctxData) {
    var cd = state.countries[playerCid];
    var troops = cd ? (cd.troops || 0) : 1000;
    var food = cd ? (cd.foodStock || 0) : 5000;
    var tre = cd ? (cd.treasury || 0) : 100;
    var order = cd ? (cd.publicOrder || 60) : 60;
    var warCnt = Game.War._util.warsOf(state, playerCid).length;
    var scores = {};

    if (topic === 'ULTIMATUM' || topic === 'WAR_DECISION' || topic === 'DIPLOMACY_PROPOSAL') {
      var targetId = ctxData && ctxData.targetCountryId ? ctxData.targetCountryId : null;
      var tCd = targetId ? state.countries[targetId] : null;
      var ratio = troops / Math.max(1, tCd ? (tCd.troops || 1) : troops);
      var ready = ratio >= 1.15 && food >= 6000 && warCnt <= 1;
      var weak = ratio < 0.72 || food < 3500 || warCnt >= 2;
      if (topic === 'ULTIMATUM') {
        scores.REJECT = ready ? 82 : (weak ? 22 : 48);
        scores.NEGOTIATE = (!ready && !weak) ? 80 : 62;
        scores.ACCEPT = weak ? 76 : 25;
      } else if (topic === 'WAR_DECISION') {
        scores.DECLARE_WAR = ready ? 84 : 20;
        scores.FORTIFY = (!ready && ratio >= 0.75) ? 78 : 58;
        scores.HOLD = weak ? 75 : 40;
      } else {
        scores.ACCEPT = weak ? 80 : 52;
        scores.NEGOTIATE = 72;
        scores.REJECT = ready ? 78 : 35;
      }
    } else if (topic === 'SUMMIT_INVITE') {
      scores.ATTEND = (tre >= 60 && warCnt <= 1) ? 80 : 64;
      scores.DECLINE = (warCnt >= 2 || tre < 30) ? 72 : 35;
    } else {
      scores.RELIEF = (food >= 4000 || order < 55) ? 82 : 52;
      scores.CONSERVE = (food < 4000 && tre < 120) ? 78 : 60;
      scores.SUPPRESS = (order >= 65 && tre < 80) ? 68 : 28;
    }

    var bestId = Object.keys(scores)[0];
    Object.keys(scores).forEach(function (k) {
      if (scores[k] > scores[bestId]) { bestId = k; }
    });
    return { optionScores: scores, bestOptionId: bestId };
  }

  function pickSpeakerRecommendation(minister, roleTruth, stance, truthEval, options, playerTendency, rng) {
    var cd = CD();
    var bestId = truthEval.bestOptionId;
    var altOpts = options.filter(function (o) { return o.id !== bestId; });
    var chosen = null;

    if (roleTruth === 'flatterer') {
      if (rng.bool(cd.FLATTERER_FOLLOW_PROB)) {
        var wantStance = playerTendency === 'hawk' ? 'HAWK' : (playerTendency === 'dove' ? 'DOVE' : 'NEUTRAL');
        chosen = options.filter(function (o) { return o.stance === wantStance; })[0] || options[0];
      } else {
        chosen = rng.pick(options);
      }
      return { option: chosen, isCorrect: chosen.id === bestId };
    }

    if (roleTruth === 'loyal_blunt') {
      var bluntAcc = rng.bool(cd.LOYAL_BLUNT_PROB);
      chosen = bluntAcc ? options.filter(function (o) { return o.id === bestId; })[0] : (altOpts[0] || options[0]);
      return { option: chosen, isCorrect: chosen.id === bestId };
    }

    var ab = Math.max(0, Math.min(100, minister.ability || 50)) / 100;
    var loy = Math.max(0, Math.min(100, minister.loyalty || 50)) / 100;
    var acc = cd.ACCURACY_BASE_MIN + ab * cd.ACCURACY_ABILITY_WEIGHT + loy * cd.ACCURACY_LOYALTY_WEIGHT;
    if (roleTruth === 'capable') { acc += cd.CAPABLE_BONUS; }
    else if (roleTruth === 'mediocre') { acc += cd.MEDIOCRE_PENALTY; }
    acc = Math.max(0.12, Math.min(0.95, acc));

    if (rng.bool(acc)) {
      chosen = options.filter(function (o) { return o.id === bestId; })[0] || options[0];
    } else {
      var sameStanceWrong = altOpts.filter(function (o) { return o.stance === stance; });
      chosen = sameStanceWrong.length ? sameStanceWrong[0] : (altOpts.length ? rng.pick(altOpts) : options[0]);
    }
    return { option: chosen, isCorrect: chosen.id === bestId };
  }

  function conveneCourtDebate(world, state, playerCid, spec, rng) {
    ensureDebateState(state);
    var cd = CD();
    var d = state.court.debate;
    var curYear = state.year || 1;
    if (d.yearCount.year !== curYear) {
      d.yearCount = { year: curYear, count: 0 };
    }
    if (!spec.ignoreCap && d.yearCount.count >= cd.DEBATE_MAX_PER_YEAR) {
      return { ok: false, code: 'CAP_REACHED', debate: null };
    }
    if (d.active && !spec.replaceActive) {
      return { ok: false, code: 'ALREADY_ACTIVE', debate: null };
    }
    var cc = state.court.countries[playerCid];
    var actives = cc ? cc.ministers.filter(function (m) { return m.status === 'active'; }) : [];
    if (actives.length < 2) { return { ok: false, code: 'NO_MINISTERS', debate: null }; }

    var topic = cd.TOPICS.indexOf(spec.topic) !== -1 ? spec.topic : 'WAR_DECISION';
    var options = (cd.TOPIC_OPTIONS[topic] || []).slice();
    var truthEval = computeTrueOptionScores(world, state, playerCid, topic, spec.context || {});

    // 選 3–5 位大臣（優先包含不同派系與高官位）
    var cnt = Math.min(actives.length, rng.int(cd.DEBATE_MIN_SPEAKERS, cd.DEBATE_MAX_SPEAKERS));
    var byStance = { HAWK: [], DOVE: [], NEUTRAL: [] };
    actives.forEach(function (m) { byStance[getMinisterStance(m)].push(m); });
    var picked = [];
    ['HAWK', 'DOVE', 'NEUTRAL'].forEach(function (st) {
      if (byStance[st].length > 0 && picked.length < cnt) {
        var m = rng.pick(byStance[st]);
        picked.push(m);
        byStance[st] = byStance[st].filter(function (x) { return x.id !== m.id; });
      }
    });
    var rest = actives.filter(function (m) { return picked.indexOf(m) === -1; });
    while (picked.length < cnt && rest.length > 0) {
      var extra = rng.pick(rest);
      picked.push(extra);
      rest = rest.filter(function (x) { return x.id !== extra.id; });
    }

    var tName = spec.context && spec.context.targetCountryId
      ? U().nameOf(world, state, spec.context.targetCountryId) : '鄰邦';
    var speakerCorrect = {};
    var speakerRoleTruth = {};
    var speakers = picked.map(function (m) {
      var stance = getMinisterStance(m);
      var roleTruth = classifyRoleTruth(m);
      var rec = pickSpeakerRecommendation(m, roleTruth, stance, truthEval, options, d.playerTendency, rng);
      speakerCorrect[m.id] = rec.isCorrect;
      speakerRoleTruth[m.id] = roleTruth;
      var line = Tpl().pickSpeech(roleTruth, stance, { optLabel: rec.option.label, target: tName }, rng);
      return {
        ministerId: m.id,
        name: m.name,
        title: m.title,
        publicImage: m.publicImage,
        stance: stance,
        stanceLabel: cd.STANCE_LABELS[stance],
        optionId: rec.option.id,
        optionLabel: rec.option.label,
        line: line
      };
    });

    // 派系互駁 1–2 句
    var rebuttals = [];
    var rMax = rng.int(cd.DEBATE_REBUTTAL_MIN, cd.DEBATE_REBUTTAL_MAX);
    var i;
    var j;
    for (i = 0; i < speakers.length && rebuttals.length < rMax; i += 1) {
      for (j = i + 1; j < speakers.length && rebuttals.length < rMax; j += 1) {
        if (speakers[i].stance !== speakers[j].stance) {
          rebuttals.push({
            speakerId: speakers[j].ministerId,
            speakerName: speakers[j].name,
            targetName: speakers[i].name,
            line: Tpl().pickRebuttal(speakers[j].stance, speakers[i].stance, {
              speaker: speakers[j].name, target: speakers[i].name
            }, rng)
          });
        }
      }
    }

    var debId = 'DEB_' + d.nextSeq;
    d.nextSeq += 1;
    d.yearCount.count += 1;
    d.stats.totalDebates += 1;

    var debate = {
      id: debId,
      topic: topic,
      title: spec.title || cd.TOPIC_LABELS[topic],
      summary: spec.summary || '',
      year: state.year,
      month: state.month,
      absMonth: state.absMonth,
      context: spec.context || {},
      options: options,
      speakers: speakers,
      rebuttals: rebuttals,
      status: 'pending',
      truth: {
        optionScores: truthEval.optionScores,
        bestOptionId: truthEval.bestOptionId,
        speakerCorrect: speakerCorrect,
        speakerRoleTruth: speakerRoleTruth
      }
    };
    d.active = debate;
    return { ok: true, code: 'OK', debate: debate };
  }

  Game.CourtDebate._engine = {
    ensureDebateState: ensureDebateState,
    getMinisterStance: getMinisterStance,
    classifyRoleTruth: classifyRoleTruth,
    computeTrueOptionScores: computeTrueOptionScores,
    conveneCourtDebate: conveneCourtDebate,
    stepCourtDebateMonth: function (ctx, ws, ss, be, ce) {
      return Game.CourtDebate._step.stepCourtDebateMonth(ctx, ws, ss, be, ce);
    },
    pruneDebateHistory: function (state) {
      return Game.CourtDebate._step.pruneDebateHistory(state);
    }
  };
})(window.Game);
