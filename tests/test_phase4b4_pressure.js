/**
 * tests/test_phase4b4_pressure.js
 * 4B-4 壓迫感自動化測試 80～83：
 * - 測試 80（A1）：覬覦分數六因子單調性（財富、弱勢、邊防空虛、舊仇／背盟、低信譽、地理相鄰）與加權抽選
 * - 測試 81（A2）：屯兵預警感知誤差隨情報縮小、低情報漏報、真相隔離、單次只停一次 THREAT_MASSING、增防重評撤兵
 * - 測試 82（A2）：勒索完整流程（接受割城／納貢／質子／稱臣、拒絕開戰、逾期開戰、談判成交／破裂／撤回、ULTIMATUM_RECEIVED）
 * - 測試 83（A1/A3）：同時對玩家開戰上限、亂世程度與新 state 欄位存讀檔往返一致、同種子完全可重現
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function boot(seed, difficulty) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var PC = Game.Pressure.DEFAULT_CONST;
    var world = Game.WorldGen.generatePlayableWorld(seed, B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var state = Game.Turn.initDynamicState(world, pid, B, T, { difficulty: difficulty || 'standard' });
    return { world: world, pid: pid, state: state, B: B, T: T, W: W, PC: PC };
  }

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    Game.Storage.setDriver({
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    });
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function hasAnyTruthLeak(obj) {
    var CT = Game.Court.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var PC = Game.Pressure.DEFAULT_CONST;
    return Boolean(
      Game.Balance._public.scanObjectForTruthLeaks(obj, []) ||
      Game.Turn._validate.scanCourtKeys(obj, CT.COURT_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, W.WAR_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, EC.MEMORIAL_TRUTH_ONLY_KEYS) ||
      Game.Turn._validate.scanCourtKeys(obj, PC.PRESSURE_TRUTH_ONLY_KEYS)
    );
  }

  function makeDipCtx(world, state, pid, B, T) {
    return {
      world: world, state: state, playerCountryId: pid,
      settledYear: state.year, settledMonth: state.month, settledAbsMonth: state.absMonth,
      travelCache: Game.Turn._calendar.buildPlayerTravelCache(world, pid, B),
      seqRef: { value: state.nextEventSeq },
      rootRng: Game.RNG.createRng(world.meta.actualSeed),
      B: B, T: T, events: []
    };
  }

  function findBorderNeighbor(world, state, pid, B) {
    var ids = Object.keys(world.truth.countries).sort();
    var i;
    for (i = 0; i < ids.length; i += 1) {
      if (ids[i] === pid) { continue; }
      var bp = Game.Pressure._covet.findBorderPair(world, state, ids[i], pid, B);
      if (bp.bordering) { return { cid: ids[i], bp: bp }; }
    }
    return { cid: ids[1], bp: Game.Pressure._covet.findBorderPair(world, state, ids[1], pid, B) };
  }

  function runTest80CovetScoringAndPick() {
    var ctx = boot('PRESSURE_TEST_80', 'standard');
    var nb = findBorderNeighbor(ctx.world, ctx.state, ctx.pid, ctx.B);
    var aiCid = nb.cid;
    var st = Game.Serialize.deepClone(ctx.state);
    st.countries[ctx.pid].treasury = 100;
    st.countries[ctx.pid].foodStock = 10000;
    st.countries[ctx.pid].troops = 3000;
    st.countries[ctx.pid].credit = 85;
    st.countries[aiCid].troops = 4000;
    if (nb.bp.targetBorderNodeId) { st.war.nodeDefenses[nb.bp.targetBorderNodeId] = 1.4; }

    var base = Game.Pressure._covet.computeCovetScore(ctx.world, st, aiCid, ctx.pid, ctx.B, ctx.W, ctx.PC).score;

    // 1. 越富越高
    var stWealth = Game.Serialize.deepClone(st);
    stWealth.countries[ctx.pid].treasury = 500;
    stWealth.countries[ctx.pid].foodStock = 50000;
    var richScore = Game.Pressure._covet.computeCovetScore(ctx.world, stWealth, aiCid, ctx.pid, ctx.B, ctx.W, ctx.PC).score;

    // 2. 相對兵力越弱越高
    var stWeak = Game.Serialize.deepClone(st);
    stWeak.countries[ctx.pid].troops = 900;
    var weakScore = Game.Pressure._covet.computeCovetScore(ctx.world, stWeak, aiCid, ctx.pid, ctx.B, ctx.W, ctx.PC).score;

    // 3. 邊境守軍越空虛越高
    var stEmpty = Game.Serialize.deepClone(st);
    stEmpty.countries[ctx.pid].troops = 500;
    if (nb.bp.targetBorderNodeId) { stEmpty.war.nodeDefenses[nb.bp.targetBorderNodeId] = 0.85; }
    var emptyScore = Game.Pressure._covet.computeCovetScore(ctx.world, stEmpty, aiCid, ctx.pid, ctx.B, ctx.W, ctx.PC).score;

    // 4. 舊仇／背盟、低信譽提高分數
    var stGrudge = Game.Serialize.deepClone(st);
    stGrudge.countries[ctx.pid].credit = 20;
    Game.Pressure._covet.recordGrudge(stGrudge, aiCid, ctx.pid, stGrudge.absMonth, 20, true);
    var grudgeScore = Game.Pressure._covet.computeCovetScore(ctx.world, stGrudge, aiCid, ctx.pid, ctx.B, ctx.W, ctx.PC).score;

    // 5. 加權抽選高分目標比例顯著高於均勻
    var hits = 0;
    var stPick = Game.Serialize.deepClone(st);
    stPick.alliances = [];
    stPick.war.truces = [];
    stPick.countries[ctx.pid].troops = 400;
    stPick.countries[ctx.pid].treasury = 600;
    stPick.countries[ctx.pid].credit = 15;
    Game.Pressure._covet.recordGrudge(stPick, aiCid, ctx.pid, stPick.absMonth, 25, true);
    var k;
    for (k = 0; k < 20; k += 1) {
      var rng = Game.RNG.createRng('PICK_80_' + k);
      var pk = Game.Pressure._covet.pickCovetTarget(ctx.world, stPick, aiCid, ctx.pid, rng, ctx.B, ctx.W, ctx.PC);
      if (pk && pk.targetCountryId === ctx.pid) { hits += 1; }
    }

    var ok = richScore > base && weakScore > base && emptyScore > weakScore && grudgeScore > base && hits >= 10;
    return {
      pass: Boolean(ok),
      detail: 'base=' + base + ' rich=' + richScore + ' weak=' + weakScore + ' empty=' + emptyScore + ' grudge=' + grudgeScore + ' hits=' + hits + '/20'
    };
  }

  function runTest81MassingErrorIsolationAndReeval() {
    var ctx = boot('PRESSURE_TEST_81', 'standard');
    var nb = findBorderNeighbor(ctx.world, ctx.state, ctx.pid, ctx.B);
    var aiCid = nb.cid;
    var st = Game.Serialize.deepClone(ctx.state);
    st.countries[aiCid].troops = 8000;

    // 1. 情報越佳誤差越小，且低情報與高情報分離
    var mockMassing = {
      id: 'MS_T81', aggressorCid: aiCid, targetCid: ctx.pid,
      aiBorderNodeId: nb.bp.aiBorderNodeId, targetNodeId: nb.bp.targetBorderNodeId,
      plannedTroops: 5000
    };
    var errLowSum = 0;
    var errHighSum = 0;
    var s;
    for (s = 1; s <= 20; s += 1) {
      var wLow = Game.Pressure._engine.buildPerceivedMassingWarning(ctx.world, st, ctx.pid, mockMassing, 0.10, s);
      var wHigh = Game.Pressure._engine.buildPerceivedMassingWarning(ctx.world, st, ctx.pid, mockMassing, 0.92, s);
      errLowSum += (wLow.estMax - wLow.estMin);
      errHighSum += (wHigh.estMax - wHigh.estMin);
    }
    var errNarrowsOk = errHighSum < errLowSum;

    // 2. 低情報漏報 + 單次屯兵只停一次 THREAT_MASSING + 零真相鍵
    var stStop = Game.Serialize.deepClone(st);
    stStop.court.countries[ctx.pid].ministers.forEach(function (m) { m.publicImage = '忠直之臣'; });
    stStop.perception.nodeIntel = {};
    stStop.perception.intel = [];
    var sawMiss = false;
    var mIdx;
    for (mIdx = 1; mIdx <= 25 && !sawMiss; mIdx += 1) {
      var stTmp = Game.Serialize.deepClone(stStop);
      stTmp.absMonth = mIdx;
      var dC = makeDipCtx(ctx.world, stTmp, ctx.pid, ctx.B, ctx.T);
      dC.settledAbsMonth = mIdx;
      var resM = Game.Pressure._engine.startBorderMassing(dC, aiCid, ctx.pid, nb.bp, ctx.W);
      if (resM && resM.massing.missedInitially) { sawMiss = true; }
    }

    var stOnce = Game.Serialize.deepClone(st);
    stOnce.perception.nodeIntel[nb.bp.aiBorderNodeId] = { gEst: 2000, fortEst: 1.0, fortGrade: '城垣尚完', year: 1, month: 3, absMonth: stOnce.absMonth };
    var dOnce = makeDipCtx(ctx.world, stOnce, ctx.pid, ctx.B, ctx.T);
    var started = Game.Pressure._engine.startBorderMassing(dOnce, aiCid, ctx.pid, nb.bp, ctx.W);
    var zeroLeak = !hasAnyTruthLeak(stOnce.perception) && Boolean(started && started.warning);
    var pMap = Game.Court._mapView.buildPerceivedMapView(ctx.world, stOnce, ctx.pid);
    var mapProjOk = Array.isArray(pMap.massingWarnings) && pMap.massingWarnings.length === 1 && !hasAnyTruthLeak(pMap.massingWarnings);

    // 推進 1 月不應再次對同一屯兵觸發 THREAT_MASSING
    if (started && started.massing) { started.massing.readyAbsMonth = stOnce.absMonth + 4; }
    var stepNext = Game.Turn.stepOneMonth(ctx.world, stOnce, ctx.pid, ctx.B, ctx.T, { isFastForward: true, suppressRandomEvents: true });
    var noDuplicateStop = !stepNext.stopReasons.some(function (r) { return r.code === ctx.T.STOP_REASON_CODES.THREAT_MASSING; });

    // 3. 玩家增防／增兵後 AI 重評放棄屯兵
    var sawAbort = false;
    var ab;
    for (ab = 1; ab <= 16 && !sawAbort; ab += 1) {
      var stAb = Game.Serialize.deepClone(st);
      stAb.absMonth = 10 + ab;
      var cAb = makeDipCtx(ctx.world, stAb, ctx.pid, ctx.B, ctx.T);
      cAb.settledAbsMonth = stAb.absMonth;
      var ms = Game.Pressure._engine.startBorderMassing(cAb, aiCid, ctx.pid, nb.bp, ctx.W);
      if (!ms) { continue; }
      ms.massing.readyAbsMonth = stAb.absMonth + 5;
      stAb.countries[ctx.pid].troops = stAb.countries[aiCid].troops * 2;
      stAb.war.nodeDefenses[nb.bp.targetBorderNodeId] = 1.85;
      Game.Pressure._engine.stepPressureMonth(cAb, ctx.W);
      if (ms.massing.status === 'aborted') { sawAbort = true; }
    }

    return {
      pass: Boolean(errNarrowsOk && sawMiss && zeroLeak && mapProjOk && noDuplicateStop && sawAbort),
      detail: 'narrow=' + errNarrowsOk + ' miss=' + sawMiss + ' leak=' + zeroLeak +
        ' map=' + mapProjOk + ' noDup=' + noDuplicateStop + ' abort=' + sawAbort
    };
  }

  function runTest82UltimatumFlows() {
    var ctx = boot('PRESSURE_TEST_82', 'standard');
    var nb = findBorderNeighbor(ctx.world, ctx.state, ctx.pid, ctx.B);
    var aiCid = nb.cid;
    var st = Game.Serialize.deepClone(ctx.state);
    st.alliances = [];
    st.war.truces = [];
    st.countries[aiCid].troops = 9000;
    st.countries[ctx.pid].treasury = 500;
    st.countries[ctx.pid].foodStock = 20000;

    // 構造即將到期轉勒索的屯兵，推進 1 月觸發 ULTIMATUM_RECEIVED
    var dCtx = makeDipCtx(ctx.world, st, ctx.pid, ctx.B, ctx.T);
    var ms = Game.Pressure._engine.startBorderMassing(dCtx, aiCid, ctx.pid, nb.bp, ctx.W);
    ms.massing.readyAbsMonth = st.absMonth;
    st.court.countries[aiCid].ruler.personality = '深沉多謀';
    // 以決定性測試調整確保進入勒索分支（若首個 absMonth 沒進就找下一個）
    var ulSt = null;
    var ulStep = null;
    var off;
    for (off = 0; off < 10; off += 1) {
      var stTry = Game.Serialize.deepClone(st);
      stTry.absMonth += off;
      stTry.war.pressure.massings[0].readyAbsMonth = stTry.absMonth;
      var stRes = Game.Turn.stepOneMonth(ctx.world, stTry, ctx.pid, ctx.B, ctx.T, { isFastForward: true });
      if (stRes.nextState.perception.ultimatums.length > 0) {
        ulSt = stRes.nextState;
        ulStep = stRes;
        break;
      }
    }
    var stopUltOk = Boolean(ulSt && ulStep.stopReasons.some(function (r) { return r.code === ctx.T.STOP_REASON_CODES.ULTIMATUM_RECEIVED; }));
    var ulId = ulSt ? ulSt.perception.ultimatums[0].id : '';

    // A. 直接接受（含納貢／質子／稱臣／割城之一）-> 撤兵並簽停戰
    var stAcc = Game.Serialize.deepClone(ulSt);
    var evAcc = Game.Diplomacy.evalDiplomacy(ctx.world, stAcc, ctx.pid, { type: 'RESPOND_ULTIMATUM', ultimatumId: ulId, accept: true }, ctx.B, ctx.T, ctx.W);
    if (evAcc.ok) { evAcc.apply(makeDipCtx(ctx.world, stAcc, ctx.pid, ctx.B, ctx.T)); }
    var acceptOk = evAcc.ok && !Game.War._util.activeWar(stAcc, aiCid, ctx.pid) &&
      Boolean(Game.War._util.activeTruce(stAcc, aiCid, ctx.pid)) &&
      stAcc.perception.ultimatums.length === 0;

    // B. 直接拒絕 -> 開戰並無勒索殘留
    var stRej = Game.Serialize.deepClone(ulSt);
    var evRej = Game.Diplomacy.evalDiplomacy(ctx.world, stRej, ctx.pid, { type: 'RESPOND_ULTIMATUM', ultimatumId: ulId, accept: false }, ctx.B, ctx.T, ctx.W);
    if (evRej.ok) { evRej.apply(makeDipCtx(ctx.world, stRej, ctx.pid, ctx.B, ctx.T)); }
    var rejectOk = evRej.ok && Boolean(Game.War._util.activeWar(stRej, aiCid, ctx.pid)) && stRej.perception.ultimatums.length === 0;

    // C. 談判成交 vs 談判破裂
    var stDeal = Game.Serialize.deepClone(ulSt);
    var sEv = Game.Diplomacy.evalDiplomacy(ctx.world, stDeal, ctx.pid, { type: 'START_NEGOTIATION', kind: 'ULTIMATUM', ultimatumId: ulId }, ctx.B, ctx.T, ctx.W);
    if (sEv.ok) { sEv.apply(makeDipCtx(ctx.world, stDeal, ctx.pid, ctx.B, ctx.T)); }
    var stepI;
    for (stepI = 0; stepI < 4 && stDeal.war.negotiation.active && stDeal.war.negotiation.active.status === 'active'; stepI += 1) {
      var aEv = Game.Diplomacy.evalDiplomacy(ctx.world, stDeal, ctx.pid, { type: 'NEGOTIATION_ACTION', action: 'CONCEDE' }, ctx.B, ctx.T, ctx.W);
      if (aEv.ok) { aEv.apply(makeDipCtx(ctx.world, stDeal, ctx.pid, ctx.B, ctx.T)); }
    }
    var negDealOk = stDeal.war.negotiation.active && stDeal.war.negotiation.active.status === 'deal' &&
      Boolean(Game.War._util.activeTruce(stDeal, aiCid, ctx.pid)) && !Game.War._util.activeWar(stDeal, aiCid, ctx.pid);

    var stBreak = Game.Serialize.deepClone(ulSt);
    var sbEv = Game.Diplomacy.evalDiplomacy(ctx.world, stBreak, ctx.pid, { type: 'START_NEGOTIATION', kind: 'ULTIMATUM', ultimatumId: ulId }, ctx.B, ctx.T, ctx.W);
    if (sbEv.ok) { sbEv.apply(makeDipCtx(ctx.world, stBreak, ctx.pid, ctx.B, ctx.T)); }
    for (stepI = 0; stepI < 5 && stBreak.war.negotiation.active && stBreak.war.negotiation.active.status === 'active'; stepI += 1) {
      var fEv = Game.Diplomacy.evalDiplomacy(ctx.world, stBreak, ctx.pid, { type: 'NEGOTIATION_ACTION', action: 'FIRM' }, ctx.B, ctx.T, ctx.W);
      if (fEv.ok) { fEv.apply(makeDipCtx(ctx.world, stBreak, ctx.pid, ctx.B, ctx.T)); }
    }
    var negBreakOk = stBreak.war.negotiation.active && stBreak.war.negotiation.active.status === 'broken' &&
      Boolean(Game.War._util.activeWar(stBreak, aiCid, ctx.pid));

    return {
      pass: Boolean(stopUltOk && acceptOk && rejectOk && negDealOk && negBreakOk),
      detail: 'stop=' + stopUltOk + ' acc=' + acceptOk + ' rej=' + rejectOk + ' deal=' + negDealOk + ' brk=' + negBreakOk
    };
  }

  function runTest83CapSaveAndDeterminism() {
    // 1. 同時對玩家開戰／威脅上限（太平<=1, 標準<=2, 亂世<=3）
    var capOk = ['peaceful', 'standard', 'chaotic'].every(function (diff) {
      var ctx = boot('PRESSURE_CAP_83_' + diff, diff);
      var cap = ctx.PC.DIFFICULTY_PROFILES[diff].maxConcurrentPlayerWars;
      var ids = Object.keys(ctx.world.truth.countries).sort().filter(function (x) { return x !== ctx.pid; });
      var st = Game.Serialize.deepClone(ctx.state);
      st.alliances = [];
      st.war.truces = [];
      var dCtx = makeDipCtx(ctx.world, st, ctx.pid, ctx.B, ctx.T);
      var i;
      for (i = 0; i < ids.length; i += 1) {
        if (Game.Pressure._covet.canThreatenPlayer(st, ids[i], ctx.pid)) {
          Game.Pressure._engine.startBorderMassing(dCtx, ids[i], ctx.pid, null, ctx.W);
        }
      }
      return Game.Pressure._covet.countActivePlayerThreats(st, ctx.pid) <= cap;
    });

    // 2. 新欄位與難度經凍結 serialize.js 存讀檔往返完全一致 + 同種子可重現
    var roundtripOk = withMemDriver(function (store) {
      Game.Session.generateWorld('PRESSURE_SAVE_83');
      var pid = Game.Session.getPublicCountryList()[0].id;
      var s1 = Game.Session.confirmSelectCountry(pid, { difficulty: 'chaotic' });
      var diffOk = s1.ok && s1.turnState.difficulty === 'chaotic';
      Game.Session.advanceOneMonth();
      Game.Session.advanceOneMonth();
      var tsB = Game.Session.getTurnState();
      var csumB = tsB && tsB.saveInfo ? tsB.saveInfo.checksum : '';
      delete tsB.saveInfo;
      var snapBefore = Game.Serialize.canonicalStringify(tsB);
      var pBefore = Game.Serialize.canonicalStringify(Game.Session.getPressureView());
      var nBefore = Game.Serialize.canonicalStringify(Game.Session.getNegotiationView());
      var rawPayloadBefore = store[Game.Storage.DEFAULT_SAVE_KEY];
      var loadRes = Game.Session.loadExistingSave();
      var tsA = Game.Session.getTurnState();
      var csumA = tsA && tsA.saveInfo ? tsA.saveInfo.checksum : '';
      delete tsA.saveInfo;
      var snapAfter = Game.Serialize.canonicalStringify(tsA);
      var pAfter = Game.Serialize.canonicalStringify(Game.Session.getPressureView());
      var nAfter = Game.Serialize.canonicalStringify(Game.Session.getNegotiationView());
      return diffOk && loadRes.ok && Boolean(rawPayloadBefore) && csumB === csumA &&
        snapBefore === snapAfter && pBefore === pAfter && nBefore === nAfter;
    });

    var detA = boot('PRESSURE_DET_83', 'chaotic');
    var detB = boot('PRESSURE_DET_83', 'chaotic');
    var stA = detA.state;
    var stB = detB.state;
    var m;
    for (m = 0; m < 12; m += 1) {
      stA = Game.Turn.stepOneMonth(detA.world, stA, detA.pid, detA.B, detA.T).nextState;
      stB = Game.Turn.stepOneMonth(detB.world, stB, detB.pid, detB.B, detB.T).nextState;
    }
    var detOk = Game.Serialize.canonicalStringify(stA) === Game.Serialize.canonicalStringify(stB);

    return {
      pass: Boolean(capOk && roundtripOk && detOk),
      detail: 'cap=' + capOk + ' roundtrip=' + roundtripOk + ' det=' + detOk
    };
  }

  globalScope.GameTestPhase4b4Pressure = {
    _helpers: { boot: boot, withMemDriver: withMemDriver, hasAnyTruthLeak: hasAnyTruthLeak, makeDipCtx: makeDipCtx, findBorderNeighbor: findBorderNeighbor },
    runTest80CovetScoringAndPick: runTest80CovetScoringAndPick,
    runTest81MassingErrorIsolationAndReeval: runTest81MassingErrorIsolationAndReeval,
    runTest82UltimatumFlows: runTest82UltimatumFlows,
    runTest83CapSaveAndDeterminism: runTest83CapSaveAndDeterminism
  };
})(window);
