/**
 * logic/court_reports.js
 * 第三階段大臣奏報（D-027）、說謊與四種扭曲（誇大、淡化、隱瞞、捏造）、
 * 傳報抵達後之自動戰績驗證，以及兩類進言（人事建議、情報解讀）。
 * 僅替玩家國生成文字奏報與進言，以控管 120 月存檔大小。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  var LEVEL_ORDER = ['輕微', '顯著', '重大'];

  function padSeq(prefix, n) {
    var s = String(n);
    while (s.length < 4) { s = '0' + s; }
    return prefix + s;
  }

  function shiftLevel(label, delta) {
    var idx = LEVEL_ORDER.indexOf(label);
    if (idx === -1) { idx = 1; }
    var next = idx + delta;
    if (next < 0) { next = 0; }
    if (next >= LEVEL_ORDER.length) { next = LEVEL_ORDER.length - 1; }
    return LEVEL_ORDER[next];
  }

  function getActiveMinisters(courtCountry) {
    if (!courtCountry || !Array.isArray(courtCountry.ministers)) {
      return [];
    }
    return courtCountry.ministers.filter(function (m) { return m.status === 'active'; });
  }

  /**
   * 計算單一奏報的基礎準確率 f(ability) + 模板修正（純函式，亦供測試 24 呼叫）
   */
  function computeAccuracyProb(minister, CT) {
    var ratio = Math.max(0, Math.min(100, minister.ability)) / 100;
    var base = CT.REPORT_BASE_ACC_MIN + ratio * (CT.REPORT_BASE_ACC_MAX - CT.REPORT_BASE_ACC_MIN);
    var spec = CT.ARCHETYPES[minister.trueArchetype];
    var bonus = spec ? (spec.reportBonus || 0) : 0;
    return Math.max(CT.REPORT_BASE_ACC_MIN, Math.min(0.98, base + bonus));
  }

  /**
   * 判定大臣是否基於私利或外國牽連刻意說謊，以及扭曲類型
   */
  function decideReportDistortion(minister, ev, rng, CT) {
    var hasForeign = Boolean(minister.foreignTie && minister.foreignTie.countryId);
    var involvesMaster = hasForeign && ev &&
      (ev.countryId === minister.foreignTie.countryId || ev.secondaryCountryId === minister.foreignTie.countryId);

    var lieProb = 0;
    if (involvesMaster) {
      lieProb = CT.LIE_PROB_FOREIGN_TIE;
    } else if (minister.integrity < CT.LIE_INTEGRITY_THRESHOLD) {
      var lowRatio = (CT.LIE_INTEGRITY_THRESHOLD - minister.integrity) / CT.LIE_INTEGRITY_THRESHOLD;
      lieProb = lowRatio * CT.LIE_PROB_LOW_INTEGRITY_MAX;
    }
    var EC = Game.Exp4ap && Game.Exp4ap.DEFAULT_CONST ? Game.Exp4ap.DEFAULT_CONST : null;
    if (EC && EC.GRIEVANCE_LIE_BONUS > 0 && minister.grievance >= EC.GRIEVANCE_LIE_THRESHOLD) {
      lieProb = Math.min(0.85, lieProb + EC.GRIEVANCE_LIE_BONUS);
    }
    if (lieProb > 0 && rng.bool(lieProb)) {
      var w = CT.DISTORTION_WEIGHTS;
      var total = w.exaggerate + w.downplay + w.conceal;
      var roll = rng.next() * total;
      var dist = roll < w.exaggerate ? 'exaggerate'
        : (roll < w.exaggerate + w.downplay ? 'downplay' : 'conceal');
      return {
        isLie: true,
        distortionType: dist,
        beneficiaryId: involvesMaster ? minister.foreignTie.countryId : minister.id
      };
    }

    var accProb = computeAccuracyProb(minister, CT);
    if (!rng.bool(accProb)) {
      var errDist = rng.bool(0.5) ? 'exaggerate' : 'downplay';
      return { isLie: false, distortionType: errDist, beneficiaryId: null };
    }
    return { isLie: false, distortionType: 'none', beneficiaryId: null };
  }

  function renderMinisterReportSummary(ministerName, pub, claimedLevel) {
    var cname = (pub.countryName || pub.countryId) + '國';
    var when = '第 ' + pub.year + ' 年 ' + pub.month + ' 月';
    return ministerName + '密奏：據私下耳目回報，' + when + cname + '發生異動（所報程度：' + claimedLevel + '），特先稟報。';
  }

  /**
   * 為玩家國產生本月大臣先期奏報（可早於傳報抵達）與偶發捏造奏報
   */
  function generatePlayerReports(state, world, playerCountryId, monthEvents, settledYear, settledMonth, settledAbsMonth, rng, B, T, CT) {
    var courtC = state.court.countries[playerCountryId];
    var actives = getActiveMinisters(courtC);
    if (actives.length === 0) {
      return [];
    }
    var Cal = Game.Turn._calendar;
    var created = [];
    var i;

    for (i = 0; i < monthEvents.length; i += 1) {
      var ev = monthEvents[i];
      if (!ev || !ev.publicSummaryData) { continue; }
      if (!rng.bool(CT.MINISTER_EARLY_REPORT_PROB)) { continue; }

      var reporter = rng.pick(actives);
      var decision = decideReportDistortion(reporter, ev, rng, CT);
      var trueLabel = ev.publicSummaryData.levelLabel || '輕微';
      var claimedLabel = trueLabel;
      if (decision.distortionType === 'exaggerate') {
        claimedLabel = shiftLevel(trueLabel, 1);
      } else if (decision.distortionType === 'downplay') {
        claimedLabel = shiftLevel(trueLabel, -1);
      }

      // 最多早 MINISTER_REPORT_LEAD_MONTHS 個月，且不得早於事件發生月
      var lead = ev.delayMonths > 0 ? Math.min(CT.MINISTER_REPORT_LEAD_MONTHS, ev.delayMonths) : 0;
      var repAbs = Math.max(ev.absMonth, ev.arriveAbsMonth - lead);
      var repYM = Cal.fromAbsMonth(repAbs, B);
      var shown = decision.distortionType !== 'conceal';

      var rep = {
        reportId: padSeq('MR_', state.court.nextSeq.report),
        countryId: playerCountryId,
        ministerId: reporter.id,
        ministerName: reporter.name,
        linkedEventId: ev.id,
        asOf: { year: ev.year, month: ev.month },
        reportedAt: { year: repYM.year, month: repYM.month },
        reportedAbsMonth: repAbs,
        eventType: ev.type,
        targetCountryId: ev.countryId,
        targetCountryName: ev.publicSummaryData.countryName || ev.countryId,
        claimedLevelLabel: claimedLabel,
        summary: renderMinisterReportSummary(reporter.name, ev.publicSummaryData, claimedLabel),
        shownToPlayer: shown,
        verifyStatus: 'unverified',
        verifiedAtAbsMonth: null,
        verifyNote: null,
        isLie: decision.isLie,
        distortionType: decision.distortionType,
        trueLevelLabel: trueLabel,
        beneficiaryId: decision.beneficiaryId
      };
      state.court.nextSeq.report += 1;
      state.court.reports.push(rep);
      if (shown) {
        reporter.reportStats.unverified += 1;
      }
      created.push(rep);
    }

    // 偶發捏造奏報（限低操守或有外國牽連之大臣）
    var schemers = actives.filter(function (m) {
      return m.integrity < CT.LIE_INTEGRITY_THRESHOLD || Boolean(m.foreignTie);
    });
    var majorIds = Object.keys(world.public.countries).filter(function (id) { return id !== playerCountryId; });
    if (schemers.length > 0 && majorIds.length > 0 && rng.bool(CT.FABRICATE_MONTHLY_PROB)) {
      var fabMin = rng.pick(schemers);
      var targetId = rng.pick(majorIds);
      var targetName = world.public.countries[targetId].name;
      var fabRep = {
        reportId: padSeq('MR_', state.court.nextSeq.report),
        countryId: playerCountryId,
        ministerId: fabMin.id,
        ministerName: fabMin.name,
        linkedEventId: null,
        asOf: { year: settledYear, month: settledMonth },
        reportedAt: { year: settledYear, month: settledMonth },
        reportedAbsMonth: settledAbsMonth,
        eventType: T.EVENT_TYPES.DROUGHT,
        targetCountryId: targetId,
        targetCountryName: targetName,
        claimedLevelLabel: '重大',
        summary: fabMin.name + '密奏：據聞第 ' + settledYear + ' 年 ' + settledMonth + ' 月' + targetName + '國境內突生重大災變，民心大亂。',
        shownToPlayer: true,
        verifyStatus: 'unverified',
        verifiedAtAbsMonth: null,
        verifyNote: null,
        isLie: true,
        distortionType: 'fabricate',
        trueLevelLabel: null,
        beneficiaryId: fabMin.foreignTie ? fabMin.foreignTie.countryId : fabMin.id
      };
      state.court.nextSeq.report += 1;
      state.court.reports.push(fabRep);
      fabMin.reportStats.unverified += 1;
      created.push(fabRep);
    }

    return created;
  }

  /**
   * 傳報抵達時驗證先前之大臣奏報，並處理捏造奏報逾期驗證
   */
  function verifyReportsOnDispatch(state, playerCountryId, arrivedTruthEvents, settledAbsMonth, CT) {
    var courtC = state.court.countries[playerCountryId];
    if (!courtC) { return; }
    var minById = {};
    var i;
    for (i = 0; i < courtC.ministers.length; i += 1) {
      minById[courtC.ministers[i].id] = courtC.ministers[i];
    }
    var arrivedMap = {};
    for (i = 0; i < arrivedTruthEvents.length; i += 1) {
      arrivedMap[arrivedTruthEvents[i].id] = arrivedTruthEvents[i];
    }

    for (i = 0; i < state.court.reports.length; i += 1) {
      var rep = state.court.reports[i];
      if (rep.countryId !== playerCountryId || rep.verifyStatus !== 'unverified') {
        continue;
      }
      var m = minById[rep.ministerId];
      if (rep.linkedEventId && arrivedMap[rep.linkedEventId]) {
        var ev = arrivedMap[rep.linkedEventId];
        var trueLvl = ev.publicSummaryData ? ev.publicSummaryData.levelLabel : rep.trueLevelLabel;
        if (rep.distortionType === 'conceal') {
          rep.verifyStatus = 'wrong';
          rep.verifiedAtAbsMonth = settledAbsMonth;
          rep.verifyNote = '事後傳報抵達，方知其曾隱匿未報。';
          if (m) { m.reportStats.wrong += 1; }
        } else {
          var isMatch = rep.distortionType === 'none' && rep.claimedLevelLabel === trueLvl;
          rep.verifyStatus = isMatch ? 'correct' : 'wrong';
          rep.verifiedAtAbsMonth = settledAbsMonth;
          rep.verifyNote = isMatch
            ? '與傳報核實相符。'
            : ('傳報核實程度為「' + trueLvl + '」，與原奏不符。');
          if (m) {
            if (m.reportStats.unverified > 0) { m.reportStats.unverified -= 1; }
            if (isMatch) { m.reportStats.correct += 1; } else { m.reportStats.wrong += 1; }
          }
        }
      } else if (rep.distortionType === 'fabricate' &&
          (settledAbsMonth - rep.reportedAbsMonth) >= CT.FABRICATE_VERIFY_DELAY_MONTHS) {
        rep.verifyStatus = 'wrong';
        rep.verifiedAtAbsMonth = settledAbsMonth;
        rep.verifyNote = '逾期久無傳報佐證，證實為虛報。';
        if (m) {
          if (m.reportStats.unverified > 0) { m.reportStats.unverified -= 1; }
          m.reportStats.wrong += 1;
        }
      }
    }

    if (state.court.reports.length > CT.PLAYER_REPORTS_HISTORY_CAP) {
      state.court.reports = state.court.reports.slice(state.court.reports.length - CT.PLAYER_REPORTS_HISTORY_CAP);
    }
  }

  /**
   * 為玩家國產生當月兩類進言：(a) 人事推薦／警告、(b) 情報解讀
   */
  function generatePlayerAdvices(state, world, playerCountryId, settledYear, settledMonth, settledAbsMonth, rng, CT) {
    var courtC = state.court.countries[playerCountryId];
    var actives = getActiveMinisters(courtC);
    if (actives.length < 2) { return []; }

    var count = rng.int(1, CT.ADVICE_MONTHLY_COUNT_MAX);
    var out = [];
    var i;
    for (i = 0; i < count; i += 1) {
      var advisor = rng.pick(actives);
      var spec = CT.ARCHETYPES[advisor.trueArchetype];
      var aw = spec ? spec.adviceWeights : { recommend: 34, warn: 33, interpret: 33 };
      var roll = rng.next() * (aw.recommend + aw.warn + aw.interpret);
      var cat = roll < aw.recommend ? 'personnel_recommend'
        : (roll < aw.recommend + aw.warn ? 'personnel_warn' : 'intel_interpret');

      var others = actives.filter(function (x) { return x.id !== advisor.id; });
      var adv;
      if (cat === 'personnel_recommend') {
        var friend = others.slice().sort(function (a, b) {
          return (advisor.ties[b.id] || 0) - (advisor.ties[a.id] || 0);
        })[0];
        var tieVal = advisor.ties[friend.id] || 0;
        adv = {
          adviceId: padSeq('AD_', state.court.nextSeq.advice),
          countryId: playerCountryId,
          ministerId: advisor.id,
          ministerName: advisor.name,
          year: settledYear, month: settledMonth, absMonth: settledAbsMonth,
          category: cat,
          subjectMinisterId: friend.id,
          subjectCountryId: null,
          summary: advisor.name + '進言：舉薦' + friend.name + '才堪大用，宜加委任或賞賜。',
          apparentBeneficiaryText: '表面有利於' + friend.name + '（' + friend.clanName + '）',
          beneficiaryId: tieVal >= 30 ? friend.id : 'crown',
          trueMotive: tieVal >= 30 ? 'faction' : 'loyal',
          isAccurate: friend.ability >= 55 && friend.loyalty >= 45
        };
      } else if (cat === 'personnel_warn') {
        var rival = others.slice().sort(function (a, b) {
          return (advisor.ties[a.id] || 0) - (advisor.ties[b.id] || 0);
        })[0];
        var rTie = advisor.ties[rival.id] || 0;
        adv = {
          adviceId: padSeq('AD_', state.court.nextSeq.advice),
          countryId: playerCountryId,
          ministerId: advisor.id,
          ministerName: advisor.name,
          year: settledYear, month: settledMonth, absMonth: settledAbsMonth,
          category: cat,
          subjectMinisterId: rival.id,
          subjectCountryId: null,
          summary: advisor.name + '進言：警告' + rival.name + '權勢漸張，宜早加防範或削其兵權。',
          apparentBeneficiaryText: '表面有利於削弱' + rival.name + '、鞏固公室',
          beneficiaryId: rTie <= -20 ? advisor.id : 'crown',
          trueMotive: rTie <= -20 ? 'self_interest' : 'loyal',
          isAccurate: rival.ambition >= 65 || rival.rebelPressure >= CT.SIGN_P_HIGH
        };
      } else {
        var foreignIds = Object.keys(world.public.countries).filter(function (x) { return x !== playerCountryId; });
        var fId = rng.pick(foreignIds);
        var fName = world.public.countries[fId].name;
        var hasMaster = advisor.foreignTie && advisor.foreignTie.countryId === fId;
        var acc = rng.bool(computeAccuracyProb(advisor, CT)) && !hasMaster;
        adv = {
          adviceId: padSeq('AD_', state.court.nextSeq.advice),
          countryId: playerCountryId,
          ministerId: advisor.id,
          ministerName: advisor.name,
          year: settledYear, month: settledMonth, absMonth: settledAbsMonth,
          category: cat,
          subjectMinisterId: null,
          subjectCountryId: fId,
          summary: hasMaster
            ? (advisor.name + '進言：' + fName + '國素無異志，我邦不必多耗兵糧防備。')
            : (advisor.name + '進言：觀近日情勢，' + fName + '國恐有異動，宜密切留意其邊境。'),
          apparentBeneficiaryText: hasMaster ? ('表面有利於與' + fName + '國維持和緩') : ('表面有利於本國防備' + fName + '國'),
          beneficiaryId: hasMaster ? fId : 'crown',
          trueMotive: hasMaster ? 'foreign_master' : 'loyal',
          isAccurate: acc
        };
      }

      state.court.nextSeq.advice += 1;
      state.court.advices.push(adv);
      out.push(adv);
    }

    if (state.court.advices.length > CT.PLAYER_ADVICES_HISTORY_CAP) {
      state.court.advices = state.court.advices.slice(state.court.advices.length - CT.PLAYER_ADVICES_HISTORY_CAP);
    }
    return out;
  }

  Game.Court._reports = {
    computeAccuracyProb: computeAccuracyProb,
    decideReportDistortion: decideReportDistortion,
    generatePlayerReports: generatePlayerReports,
    verifyReportsOnDispatch: verifyReportsOnDispatch,
    generatePlayerAdvices: generatePlayerAdvices
  };
})(window.Game);
