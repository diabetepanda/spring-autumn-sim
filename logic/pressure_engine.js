/**
 * logic/pressure_engine.js
 * 4B-4 A2 邊境屯兵預警引擎（2–4 月、情報誤差／漏報、玩家增防重評撤兵與亂世檢核）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  var _pendingInitDifficulty = null;
  function U() { return Game.War._util; }
  function PC() { return Game.Pressure.DEFAULT_CONST; }
  function Cov() { return Game.Pressure._covet; }
  function Ult() { return Game.Pressure._ultimatum; }

  function setInitDifficultyOnce(diff) {
    var pc = PC();
    _pendingInitDifficulty = pc.DIFFICULTY_PROFILES[diff] ? diff : pc.DEFAULT_DIFFICULTY;
  }

  function consumeInitDifficultyOnce() {
    var d = _pendingInitDifficulty;
    _pendingInitDifficulty = null;
    return d || PC().DEFAULT_DIFFICULTY;
  }

  function ensurePressureState(state, initDifficulty) {
    if (!state) { return; }
    var pc = PC();
    if (!state.difficulty || !pc.DIFFICULTY_PROFILES[state.difficulty]) {
      state.difficulty = (initDifficulty && pc.DIFFICULTY_PROFILES[initDifficulty]) ? initDifficulty : pc.DEFAULT_DIFFICULTY;
    }
    if (state.war) {
      if (!state.war.pressure || typeof state.war.pressure !== 'object') { state.war.pressure = {}; }
      var p = state.war.pressure;
      if (!p.nextSeq) { p.nextSeq = { massing: 1, ultimatum: 1, hostage: 1, vassal: 1 }; }
      if (!Array.isArray(p.massings)) { p.massings = []; }
      if (!Array.isArray(p.ultimatums)) { p.ultimatums = []; }
      if (!Array.isArray(p.hostages)) { p.hostages = []; }
      if (!Array.isArray(p.vassals)) { p.vassals = []; }
      if (!p.grudges || typeof p.grudges !== 'object') { p.grudges = {}; }
      if (!p.cooldowns || typeof p.cooldowns !== 'object') { p.cooldowns = { globalPlayerUntil: 0, byCountry: {} }; }
      if (!p.cooldowns.byCountry) { p.cooldowns.byCountry = {}; }
    }
    if (state.perception) {
      if (!Array.isArray(state.perception.massingWarnings)) { state.perception.massingWarnings = []; }
      if (!Array.isArray(state.perception.ultimatums)) { state.perception.ultimatums = []; }
    }
  }

  function computeIntelQuality(world, state, playerCid, aiCid, borderNodeId) {
    var u = U();
    var q = 0.25;
    var ni = state.perception && state.perception.nodeIntel ? state.perception.nodeIntel[borderNodeId] : null;
    if (ni && typeof ni.absMonth === 'number') {
      var age = Math.max(0, (state.absMonth || 1) - ni.absMonth);
      q += age <= 2 ? 0.28 : (age <= 5 ? 0.16 : 0.08);
    }
    var intel = (state.perception && Array.isArray(state.perception.intel)) ? state.perception.intel : [];
    var recentCount = 0;
    var i;
    for (i = Math.max(0, intel.length - 18); i < intel.length; i += 1) {
      if (intel[i] && (intel[i].countryId === aiCid || intel[i].secondaryCountryId === aiCid)) { recentCount += 1; }
    }
    q += Math.min(0.20, recentCount * 0.06);
    var cc = state.court && state.court.countries ? state.court.countries[playerCid] : null;
    if (cc && Array.isArray(cc.ministers)) {
      var scouts = cc.ministers.filter(function (m) {
        return m.status === 'active' && (m.publicImage === '深謀之士' || m.publicImage === '幹練近臣');
      }).length;
      q += Math.min(0.18, scouts * 0.06);
    }
    var scoutReps = (state.perception && Array.isArray(state.perception.enemyScoutReports)) ? state.perception.enemyScoutReports : [];
    if (scoutReps.some(function (r) { return r.enemyCountryId === aiCid; })) { q += 0.08; }
    return u.clamp(q, 0.08, 0.95);
  }

  function computeDefenseScoreAt(world, state, playerCid, targetNodeId, W) {
    var u = U();
    var gar = u.garrisonAt(world, state, targetNodeId, W);
    var def = (state.war && state.war.nodeDefenses && typeof state.war.nodeDefenses[targetNodeId] === 'number')
      ? state.war.nodeDefenses[targetNodeId] : 1.0;
    var fortBoost = (state.war.fortify || []).some(function (f) { return f.nodeId === targetNodeId; }) ? 1.08 : 1.0;
    var nearbyArmies = 0;
    (state.war.armies || []).forEach(function (a) {
      if (a.ownerCountryId === playerCid && (a.nodeId === targetNodeId || a.destinationNodeId === targetNodeId)) {
        nearbyArmies += a.troops || 0;
      }
    });
    return Math.round((gar * def * fortBoost) + nearbyArmies * 0.85);
  }

  function buildPerceivedMassingWarning(world, state, playerCid, m, intelQ, curAbs) {
    var pc = PC();
    var u = U();
    var ult = Ult();
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('mass_est:' + curAbs + ':' + m.id);
    var errSpan = pc.MASSING_ERR_MAX - intelQ * (pc.MASSING_ERR_MAX - pc.MASSING_ERR_MIN);
    var noise = rng.float(-errSpan, errSpan);
    var unit = pc.MASSING_ROUND_UNIT;
    var estHead = Math.max(unit, Math.round(m.plannedTroops * (1 + noise) / unit) * unit);
    var estMin = Math.max(unit, Math.round(estHead * (1 - errSpan * 0.55) / unit) * unit);
    var estMax = Math.max(estMin + unit, Math.round(estHead * (1 + errSpan * 0.55) / unit) * unit);
    var wan = (estHead / 10000).toFixed(1);
    var aggName = u.nameOf(world, state, m.aggressorCid);
    var bName = ult.nodeNameOf(world, m.aiBorderNodeId);
    var tName = ult.nodeNameOf(world, m.targetNodeId);
    var ownPub = world.public.countries[m.aggressorCid] || (state.dynamicCountries && state.dynamicCountries[m.aggressorCid]);
    var ym = Game.Turn._calendar.fromAbsMonth(curAbs, Game.Balance.DEFAULT_CONST);
    return {
      warningId: 'MW_' + m.id, massingId: m.id, aggressorId: m.aggressorCid, aggressorName: aggName,
      color: ownPub ? ownPub.color : '#a81c1c', borderNodeId: m.aiBorderNodeId, borderNodeName: bName,
      targetNodeId: m.targetNodeId, targetNodeName: tName, estHeadcount: estHead, estMin: estMin, estMax: estMax,
      estWanText: '約 ' + wan + ' 萬',
      estHeadcountText: '約 ' + wan + ' 萬（估 ' + estMin + '～' + estMax + ' 人）',
      intelQuality: Number(intelQ.toFixed(2)),
      intelGradeText: intelQ >= 0.65 ? '情報詳實' : (intelQ >= 0.35 ? '斥候略探' : '傳聞模糊'),
      headline: aggName + '軍於' + bName + '屯兵約' + wan + '萬',
      summary: aggName + '國於我邊城「' + tName + '」外之「' + bName + '」集結重兵約 ' + wan + ' 萬（估 ' + estMin + '～' + estMax + ' 人），恐將來犯！',
      spottedYear: ym.year, spottedMonth: ym.month, spottedAbsMonth: curAbs, status: 'active'
    };
  }

  function startBorderMassing(ctx, aiCid, targetCid, covetRes, W) {
    var state = ctx.state;
    var world = ctx.world;
    var pc = PC();
    ensurePressureState(state);
    var pr = state.war.pressure;
    if (targetCid !== ctx.playerCountryId) { return null; }
    if (!Cov().canThreatenPlayer(state, aiCid, targetCid)) { return null; }
    var already = pr.massings.some(function (m) {
      return m.status === 'massing' && m.aggressorCid === aiCid && m.targetCid === targetCid;
    }) || pr.ultimatums.some(function (ul) {
      return (ul.status === 'pending' || ul.status === 'negotiating') && ul.fromCountryId === aiCid && ul.toCountryId === targetCid;
    });
    if (already) { return null; }

    var rng = ctx.rootRng.fork('mass_init:' + ctx.settledAbsMonth + ':' + aiCid + ':' + targetCid);
    var rawDur = rng.int(pc.MASSING_MIN_MONTHS, pc.MASSING_MAX_MONTHS);
    // 偶數月對齊（D-082 合併同月停止）：使屯兵期滿勒索與定期會盟／邊境檢查自然匯聚，不增加碎停
    var dur = (rawDur % 2 !== 0 && rawDur + 1 <= pc.MASSING_MAX_MONTHS) ? (rawDur + 1) : (rawDur % 2 !== 0 ? Math.max(pc.MASSING_MIN_MONTHS, rawDur - 1) : rawDur);
    var bp = covetRes && covetRes.targetBorderNodeId ? covetRes : Cov().findBorderPair(world, state, aiCid, targetCid, ctx.B);
    if (!bp.targetBorderNodeId || !bp.aiBorderNodeId) { return null; }

    var u = U();
    var homeT = u.homeTroops(state, aiCid);
    var planned = Math.max(W.MIN_DISPATCH_TROOPS, Math.round(homeT * pc.MASSING_PLAN_SEND_RATIO));
    var id = 'MS_' + pr.nextSeq.massing;
    pr.nextSeq.massing += 1;

    var intelQ = computeIntelQuality(world, state, targetCid, aiCid, bp.aiBorderNodeId);
    var missed = intelQ < pc.MASSING_INTEL_MISS_THRESHOLD && rng.bool(pc.MASSING_MISS_PROB_LOW_INTEL);
    var massing = {
      id: id, aggressorCid: aiCid, targetCid: targetCid,
      aiBorderNodeId: bp.aiBorderNodeId, targetNodeId: bp.targetBorderNodeId,
      startAbsMonth: ctx.settledAbsMonth, readyAbsMonth: ctx.settledAbsMonth + dur,
      baselineDefenseScore: computeDefenseScoreAt(world, state, targetCid, bp.targetBorderNodeId, W),
      baselineRatio: (state.countries[aiCid].troops || 1) / Math.max(1, state.countries[targetCid].troops || 1),
      plannedTroops: planned, stopAlerted: !missed, missedInitially: missed, status: 'massing'
    };
    pr.massings.push(massing);
    var prof = Cov().getProfile(state);
    pr.cooldowns.globalPlayerUntil = ctx.settledAbsMonth + prof.globalPlayerMassingCooldown;
    pr.cooldowns.byCountry[aiCid] = ctx.settledAbsMonth + prof.massingPlayerCooldownMonths;

    var warn = null;
    if (!missed) {
      warn = buildPerceivedMassingWarning(world, state, targetCid, massing, intelQ, ctx.settledAbsMonth);
      state.perception.massingWarnings.push(warn);
    }
    return { massing: massing, warning: warn, stoppedNow: !missed };
  }

  function pushPressureNotice(state, ctx, kind, title, detail) {
    if (!state.memorials || !Array.isArray(state.memorials.recentNotices)) { return; }
    state.memorials.recentNotices.push({
      id: 'PN_' + ctx.settledAbsMonth + '_' + state.memorials.recentNotices.length,
      kind: kind, title: title, detail: detail,
      year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth
    });
    if (state.memorials.recentNotices.length > 24) {
      state.memorials.recentNotices = state.memorials.recentNotices.slice(-24);
    }
  }

  function stepPressureMonth(ctx, W) {
    var state = ctx.state;
    var world = ctx.world;
    var pc = PC();
    var u = U();
    var ult = Ult();
    var ec = Game.War._economy;
    ensurePressureState(state);
    var pr = state.war.pressure;
    var pCid = ctx.playerCountryId;
    var newMassings = [];
    var newUltimatums = [];
    var i;

    pr.hostages = pr.hostages.filter(function (h) { return h.active && h.expireAbsMonth > ctx.settledAbsMonth; });
    for (i = 0; i < pr.vassals.length; i += 1) {
      var v = pr.vassals[i];
      if (!v.active) { continue; }
      var vCd = state.countries[v.vassalCid];
      var sCd = state.countries[v.suzerainCid];
      if (!vCd || vCd.eliminated || !sCd || sCd.eliminated || v.expireAbsMonth <= ctx.settledAbsMonth || u.activeWar(state, v.vassalCid, v.suzerainCid)) {
        v.active = false; continue;
      }
      var trib = Math.min(Math.max(0, Math.round(vCd.treasury || 0)), Math.max(1, Math.round(ec.countryMonthlyTax(state, v.vassalCid, W) * (v.monthlyGoldRatio || 0.15))));
      if (trib > 0) {
        vCd.treasury -= trib; sCd.treasury += trib;
        ec.recordLedger(state, v.vassalCid, pCid, 'treasury', -trib, '稱臣歲貢');
      }
    }
    pr.vassals = pr.vassals.filter(function (v) { return v.active; });

    for (i = 0; i < pr.ultimatums.length; i += 1) {
      var ul = pr.ultimatums[i];
      if (ul.status === 'pending' && ctx.settledAbsMonth >= ul.expireAbsMonth) {
        ul.status = 'expired';
        ult.launchWarFromMassing(ctx, ul.fromCountryId, ul.toCountryId, ul.targetNodeId, ul.massingId, '勒索逾期拒從開戰', W);
        pushPressureNotice(state, ctx, 'PRESSURE_WAR', ul.fromName + '國因勒索逾期發兵', ul.fromName + '國限期已滿，大軍壓境宣戰來犯！');
      }
    }

    for (i = 0; i < pr.massings.length; i += 1) {
      var m = pr.massings[i];
      if (m.status !== 'massing') { continue; }
      var aCd = state.countries[m.aggressorCid];
      var tCd = state.countries[m.targetCid];
      if (!aCd || aCd.eliminated || !tCd || tCd.eliminated || aCd.inFamine ||
          u.allianceBetween(state, m.aggressorCid, m.targetCid) || u.activeTruce(state, m.aggressorCid, m.targetCid) ||
          u.activeWar(state, m.aggressorCid, m.targetCid) || state.nodeOwners[m.targetNodeId] !== m.targetCid) {
        ult.clearMassingAndAlert(state, m.id, 'aborted');
        continue;
      }

      var curDefScore = computeDefenseScoreAt(world, state, m.targetCid, m.targetNodeId, W);
      var curRatio = (aCd.troops || 1) / Math.max(1, tCd.troops || 1);
      var strengthened = curDefScore >= m.baselineDefenseScore * pc.MASSING_ABORT_DEFENSE_MULT ||
        (m.baselineRatio >= 1.0 && curRatio * pc.MASSING_ABORT_TROOP_RATIO <= m.baselineRatio);
      if (strengthened) {
        var reRng = ctx.rootRng.fork('mass_re:' + ctx.settledAbsMonth + ':' + m.id);
        var pers = u.personalityOf(world, state, m.aggressorCid);
        var abortProb = u.clamp(pc.MASSING_ABORT_PROB_BASE + (pc.MASSING_ABORT_PERSONALITY_MOD[pers] || 0), 0.15, 0.9);
        if (reRng.bool(abortProb)) {
          ult.clearMassingAndAlert(state, m.id, 'aborted');
          pushPressureNotice(state, ctx, 'PRESSURE_ABORT', u.nameOf(world, state, m.aggressorCid) + '軍見備退兵',
            u.nameOf(world, state, m.aggressorCid) + '國見我「' + ult.nodeNameOf(world, m.targetNodeId) + '」戒備森嚴，遂撤軍罷兵。');
          continue;
        }
      }

      if (m.missedInitially && !m.stopAlerted) {
        var iq2 = computeIntelQuality(world, state, m.targetCid, m.aggressorCid, m.aiBorderNodeId);
        var dRng = ctx.rootRng.fork('mass_redet:' + ctx.settledAbsMonth + ':' + m.id);
        if (!dRng.bool(pc.MASSING_MISS_PROB_LOW_INTEL * (1 - iq2))) {
          m.stopAlerted = true;
          var lateWarn = buildPerceivedMassingWarning(world, state, m.targetCid, m, iq2, ctx.settledAbsMonth);
          state.perception.massingWarnings.push(lateWarn);
          newMassings.push(lateWarn);
        }
      }

      if (ctx.settledAbsMonth >= m.readyAbsMonth) {
        var uRng = ctx.rootRng.fork('mass_ready:' + ctx.settledAbsMonth + ':' + m.id);
        var uPers = u.personalityOf(world, state, m.aggressorCid);
        var uProb = u.clamp(Cov().getProfile(state).ultimatumProbBase + (pc.ULTIMATUM_PERSONALITY_MOD[uPers] || 0), 0.25, 0.92);
        if (uRng.bool(uProb)) {
          var dem = ult.buildUltimatumDemand(world, state, m.aggressorCid, m.targetCid, m, uRng, W, pc);
          var pubA = world.public.countries[m.aggressorCid] || (state.dynamicCountries && state.dynamicCountries[m.aggressorCid]);
          var ulObj = {
            id: 'UL_' + pr.nextSeq.ultimatum, massingId: m.id, fromCountryId: m.aggressorCid,
            fromName: u.nameOf(world, state, m.aggressorCid), color: pubA ? pubA.color : '#9d1c1c',
            toCountryId: m.targetCid, targetNodeId: m.targetNodeId, targetNodeName: ult.nodeNameOf(world, m.targetNodeId),
            terms: dem.terms, termSummary: dem.summary, openingQuote: dem.quote,
            createdAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + pc.ULTIMATUM_DEADLINE_MONTHS, status: 'pending'
          };
          pr.nextSeq.ultimatum += 1;
          pr.ultimatums.push(ulObj);
          m.status = 'ultimatum';
          newUltimatums.push(ulObj);
        } else {
          var profR = Cov().getProfile(state);
          var surpRatio = typeof profR.surpriseWarRatio === 'number' ? profR.surpriseWarRatio : pc.MASSING_SURPRISE_WAR_RATIO;
          if (aCd.troops >= tCd.troops * surpRatio) {
            ult.launchWarFromMassing(ctx, m.aggressorCid, m.targetCid, m.targetNodeId, m.id, '屯兵期滿突襲開戰', W);
          } else {
            ult.clearMassingAndAlert(state, m.id, 'aborted');
          }
        }
      }
    }

    ult.stepPlayerWarFollowupAndStale(ctx, W);
    var prof = Cov().getProfile(state);
    var pCities = u.ownedNodes(state, pCid).length;
    var curMaxThreats = (prof.earlyCapUntilAbsMonth > 0 && ctx.settledAbsMonth < prof.earlyCapUntilAbsMonth)
      ? Math.min(prof.maxConcurrentPlayerWars, prof.earlyMaxConcurrentPlayerWars || 1)
      : prof.maxConcurrentPlayerWars;
    if (ctx.settledAbsMonth >= pc.MASSING_MIN_START_ABS_MONTH &&
        ctx.settledAbsMonth % prof.massingCheckIntervalMonths === 0 &&
        ctx.settledAbsMonth >= (pr.cooldowns.globalPlayerUntil || 0) &&
        !(prof.avoidPileOn && u.warsOf(state, pCid).length > 0 && pCities <= 1) &&
        Cov().countActivePlayerThreats(state, pCid) < curMaxThreats) {
      var ids = u.activeIds(world, state);
      var mCands = [];
      for (i = 0; i < ids.length; i += 1) {
        var cid = ids[i];
        if (cid === pCid) { continue; }
        var cd = state.countries[cid];
        if (!cd || cd.eliminated || cd.inFamine) { continue; }
        if ((pr.cooldowns.byCountry[cid] || 0) > ctx.settledAbsMonth) { continue; }
        var maxExistingWars = typeof prof.maxAggressorExistingWars === 'number' ? prof.maxAggressorExistingWars : 0;
        if (u.activeWar(state, cid, pCid) || u.warsOf(state, cid).length > maxExistingWars ||
            u.allianceBetween(state, cid, pCid) || u.activeTruce(state, cid, pCid)) { continue; }
        var pCd = state.countries[pCid];
        var minTR = typeof prof.minTroopRatio === 'number' ? prof.minTroopRatio : pc.MASSING_MIN_TROOP_RATIO;
        if (!pCd || cd.troops < pCd.troops * minTR) { continue; }
        var cv = Cov().computeCovetScore(world, state, cid, pCid, ctx.B, W, pc);
        var maxNear = typeof prof.nearMassingMaxMonths === 'number' ? prof.nearMassingMaxMonths : 2.5;
        var reachOk = prof.allowNearMassing ? (cv.bordering || (typeof cv.distMonths === 'number' && cv.distMonths <= maxNear)) : cv.bordering;
        if (cv.score >= prof.covetThreshold && reachOk) {
          mCands.push({ cid: cid, score: cv.score, covet: cv });
        }
      }
      if (mCands.length > 0) {
        var mRng = ctx.rootRng.fork('mass_pick:' + ctx.settledAbsMonth + ':' + pCid);
        if (mRng.bool(prof.massingBaseProb)) {
          var picked = mRng.weightedPick(mCands, function (x) { return Math.pow(Math.max(1, x.score), pc.COVET_PICK_EXP); });
          var started = startBorderMassing(ctx, picked.cid, pCid, picked.covet, W);
          if (started && started.warning && started.stoppedNow) { newMassings.push(started.warning); }
        }
      }
    }

    pr.massings = pr.massings.filter(function (m) {
      return m.status === 'massing' || m.status === 'ultimatum' || (ctx.settledAbsMonth - m.startAbsMonth) < 12;
    });
    pr.ultimatums = pr.ultimatums.filter(function (ul) {
      return ul.status === 'pending' || ul.status === 'negotiating' || (ctx.settledAbsMonth - ul.createdAbsMonth) < 12;
    });
    if (state.perception.massingWarnings.length > pc.MAX_PERCEIVED_MASSINGS) {
      state.perception.massingWarnings = state.perception.massingWarnings.slice(-pc.MAX_PERCEIVED_MASSINGS);
    }
    ult.syncPerceivedUltimatums(state);

    return { newMassingWarnings: newMassings, newUltimatums: newUltimatums };
  }

  Game.Pressure._engine = {
    setInitDifficultyOnce: setInitDifficultyOnce,
    consumeInitDifficultyOnce: consumeInitDifficultyOnce,
    ensurePressureState: ensurePressureState,
    computeIntelQuality: computeIntelQuality,
    computeDefenseScoreAt: computeDefenseScoreAt,
    buildPerceivedMassingWarning: buildPerceivedMassingWarning,
    startBorderMassing: startBorderMassing,
    stepPressureMonth: stepPressureMonth
  };
})(window.Game);
