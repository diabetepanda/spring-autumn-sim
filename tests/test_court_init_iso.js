/**
 * tests/test_court_init_iso.js
 * 第三階段自動化測試 19、23、27：
 * - 測試 19：朝廷生成決定性（重複＋交錯）並與第一階段內憂真相（risk_regent/succession/clan/unrest）一致
 * - 測試 23：第三階段真相隔離（所有朝廷對外檢視零隱藏數值、零 foreignTie、零 P 值、防污染）
 * - 測試 27：決定性與存讀一致延伸到朝廷狀態（含中途執行朝廷命令）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runTest19InitAndRisks() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;

    // 1. 決定性（同種子重複 + 交錯）
    var wA1 = Game.WorldGen.generatePlayableWorld('PHASE3_INIT_A', B).world;
    var wB1 = Game.WorldGen.generatePlayableWorld('PHASE3_INIT_B', B).world;
    var pidA = Object.keys(wA1.truth.countries).sort()[0];
    var pidB = Object.keys(wB1.truth.countries).sort()[0];

    var hA1 = Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Turn.initDynamicState(wA1, pidA, B, T).court));
    var hB1 = Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Turn.initDynamicState(wB1, pidB, B, T).court));
    var hA2 = Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Turn.initDynamicState(wA1, pidA, B, T).court));
    var detOk = (hA1 === hA2) && (hA1 !== hB1);

    // 2. 背景小邦不生成朝廷，且 20 顆種子內憂對照 100% 一致
    var minorCleanOk = true;
    var riskMatchOk = true;
    var checkedRisks = { risk_regent: 0, risk_succession: 0, risk_clan: 0, risk_unrest: 0 };
    var mismatches = [];
    var sIdx;
    for (sIdx = 0; sIdx < 20; sIdx += 1) {
      var w = Game.WorldGen.generatePlayableWorld('PHASE3_RISK_SEED_' + sIdx, B).world;
      var pid = Object.keys(w.truth.countries).sort()[0];
      var st = Game.Turn.initDynamicState(w, pid, B, T);
      var minorIds = Object.keys(w.truth.minorStates || {});
      minorIds.forEach(function (mid) {
        if (st.court.countries[mid]) { minorCleanOk = false; }
      });

      Object.keys(w.truth.countries).forEach(function (cid) {
        var tc = w.truth.countries[cid];
        var cc = st.court.countries[cid];
        if (!cc || cc.ministers.length < CT.MINISTER_COUNT_MIN || cc.ministers.length > CT.MINISTER_COUNT_MAX) {
          riskMatchOk = false;
          mismatches.push(cid + ':大臣數量超界');
          return;
        }
        (tc.internalRisks || []).forEach(function (rk) {
          if (rk.clueTag === 'risk_regent') {
            checkedRisks.risk_regent += 1;
            var okReg = cc.ministers.some(function (m) {
              return m.trueArchetype === 'AMBITIOUS_POWER' && m.ambition >= CT.RISK_REGENT_AMBITION_MIN && m.troopShare >= CT.RISK_REGENT_TROOP_MIN;
            });
            if (!okReg) { riskMatchOk = false; mismatches.push(cid + ':risk_regent'); }
          } else if (rk.clueTag === 'risk_succession') {
            checkedRisks.risk_succession += 1;
            var hasMinor = cc.ruler.age < CT.ADULT_AGE || cc.heirs.some(function (h) { return h.age < CT.ADULT_AGE; });
            var hasAmbBro = cc.ministers.some(function (m) {
              return m.isRoyalBrother && m.ambition >= CT.RISK_SUCC_BROTHER_AMBITION_MIN;
            });
            if (!hasMinor && !hasAmbBro) { riskMatchOk = false; mismatches.push(cid + ':risk_succession'); }
          } else if (rk.clueTag === 'risk_clan') {
            checkedRisks.risk_clan += 1;
            var okClan = cc.ministers.some(function (m) {
              return m.clanId === cc.royalClanId && m.grievance >= CT.SIGN_GRIEV_MIN && m.ambition >= CT.RISK_CLAN_AMBITION_MIN;
            });
            if (!okClan) { riskMatchOk = false; mismatches.push(cid + ':risk_clan'); }
          } else if (rk.clueTag === 'risk_unrest') {
            checkedRisks.risk_unrest += 1;
            var okUn = cc.ministers.some(function (m) { return m.trueArchetype === 'GREEDY_VILLAIN'; });
            if (!okUn) { riskMatchOk = false; mismatches.push(cid + ':risk_unrest'); }
          }
        });
      });
    }

    return {
      pass: detOk && minorCleanOk && riskMatchOk,
      detOk: detOk,
      minorCleanOk: minorCleanOk,
      riskMatchOk: riskMatchOk,
      checkedRisks: checkedRisks,
      mismatches: mismatches
    };
  }

  function runTest23CourtTruthIsolation() {
    var CT = Game.Court.DEFAULT_CONST;
    var scanCourt = Game.Turn._validate.scanCourtKeys;

    return globalScope.GameTestTurnPhase2.withMemDriver(function () {
      Game.Session.generateWorld('PHASE3_ISO_SEED');
      var cid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(cid);

      var i;
      for (i = 0; i < 6; i += 1) {
        Game.Session.advanceOneMonth();
      }

      var courtView = Game.Session.getCourtView();
      var m0 = courtView.ministers[0];
      var detail = Game.Session.getMinisterDetail(m0.id);
      var reports = Game.Session.getCourtReports();
      var advices = Game.Session.getCourtAdvices();
      var candidates = Game.Session.getCandidates();
      var investigations = Game.Session.getInvestigations();
      var cmdRes = Game.Session.executeCourtCommand({ type: 'REWARD', ministerId: m0.id, mode: 'gift' });

      var bundle = {
        courtView: courtView,
        detail: detail,
        reports: reports,
        advices: advices,
        candidates: candidates,
        investigations: investigations,
        cmdRes: cmdRes
      };

      var leakedBase = Game.Balance._public.scanObjectForTruthLeaks(bundle, []);
      var leakedCourt = scanCourt(bundle, CT.COURT_TRUTH_ONLY_KEYS);

      // 確認外部改動不會污染 Session 內部
      var origName = m0.name;
      courtView.ministers[0].name = 'POLLUTED_NAME';
      var fresh = Game.Session.getCourtView();
      var unpolluted = fresh.ministers[0].name === origName;

      // 確認外忠內奸的公開形象不出賣真相
      var noTrueArchetypeString = JSON.stringify(bundle).indexOf('TWO_FACED') === -1 &&
        JSON.stringify(bundle).indexOf('外忠內奸') === -1;

      return {
        pass: !leakedBase && !leakedCourt && unpolluted && noTrueArchetypeString,
        leakedBase: leakedBase,
        leakedCourt: leakedCourt,
        unpolluted: unpolluted,
        noTrueArchetypeString: noTrueArchetypeString
      };
    });
  }

  function runTest27CourtDeterminismAndSaveLoad() {
    var seed = 'PHASE3_SAVELOAD_SEED';

    function run24WithCmds(doSplit) {
      return globalScope.GameTestTurnPhase2.withMemDriver(function (store) {
        Game.Session.generateWorld(seed);
        var cid = Game.Session.getPublicCountryList()[0].id;
        Game.Session.confirmSelectCountry(cid);

        var cv0 = Game.Session.getCourtView();
        var m0 = cv0.ministers[0];
        var m1 = cv0.ministers[1];
        Game.Session.executeCourtCommand({ type: 'REWARD', ministerId: m0.id, mode: 'gift' });
        Game.Session.executeCourtCommand({ type: 'INVESTIGATE', targetMinisterId: m1.id, investigatorMinisterId: m0.id });

        var i;
        for (i = 0; i < 12; i += 1) {
          var r1 = Game.Session.advanceOneMonth();
          if (!r1.ok) { return { ok: false, error: r1.message }; }
        }

        if (doSplit) {
          var key = Game.Storage.DEFAULT_SAVE_KEY;
          var savedRaw = store[key];
          Game.Session.generateWorld('TEMP_OTHER_SEED');
          store[key] = savedRaw;
          var loaded = Game.Session.loadExistingSave();
          if (!loaded.ok) { return { ok: false, error: loaded.message }; }
        }

        var cvMid = Game.Session.getCourtView();
        var activeMid = cvMid.ministers.filter(function (x) { return x.status === 'active'; })[0];
        if (activeMid) {
          Game.Session.executeCourtCommand({ type: 'SET_TROOPS', ministerId: activeMid.id, deltaShare: 5 });
        }

        for (i = 0; i < 12; i += 1) {
          var r2 = Game.Session.advanceOneMonth();
          if (!r2.ok) { return { ok: false, error: r2.message }; }
        }

        var finalSaved = Game.Storage.loadState();
        return {
          ok: true,
          payloadHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(finalSaved.data)),
          courtHash: Game.Serialize.crc32(Game.Serialize.canonicalStringify(Game.Session.getCourtView()))
        };
      });
    }

    var straight1 = run24WithCmds(false);
    var straight2 = run24WithCmds(false);
    var split = run24WithCmds(true);

    var pass = straight1.ok && straight2.ok && split.ok &&
      straight1.payloadHash === straight2.payloadHash &&
      straight1.payloadHash === split.payloadHash &&
      straight1.courtHash === split.courtHash;

    return {
      pass: pass,
      straightHash: straight1.payloadHash || 'ERR',
      splitHash: split.payloadHash || 'ERR'
    };
  }

  globalScope.GameTestCourtInitIso = {
    runTest19InitAndRisks: runTest19InitAndRisks,
    runTest23CourtTruthIsolation: runTest23CourtTruthIsolation,
    runTest27CourtDeterminismAndSaveLoad: runTest27CourtDeterminismAndSaveLoad
  };
})(window);
