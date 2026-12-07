/**
 * logic/war_reports.js
 * 1. D-033 領兵大臣戰報：沿用 D-027 準確率與四種扭曲（誇大戰功／隱瞞敗績／淡化／捏造），
 *    於戰役當月先奏報，次月由官方傳報核實並累積大臣 reportStats（裁定 8）。
 * 2. D-034 國情奏報失真：玩家民心／士氣透過負責大臣奏報呈現（標註「據某某奏報」與可信度，不給真值）。
 * 3. 玩家國「群臣建議戰略方針」：由大臣進言系統產生，含私心考量但絕不外洩真相。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function padSeq(prefix, n) {
    var s = String(n);
    while (s.length < 4) { s = '0' + s; }
    return prefix + s;
  }

  /** 為玩家本國軍隊之戰役事件產生領兵大臣戰報（寫入 state.court.reports 走同一套 D-027 驗證流程） */
  function generateBattleReports(state, world, playerCountryId, battleEvents, rng, CT) {
    if (!state.court || !state.court.countries[playerCountryId] || !battleEvents.length) { return []; }
    var Rep = Game.Court._reports;
    var U = Game.War._util;
    var created = [];
    var i;
    for (i = 0; i < battleEvents.length; i += 1) {
      var ev = battleEvents[i];
      var td = ev.truthData || {};
      var gen = td.playerGeneralId ? U.findMinister(state, playerCountryId, td.playerGeneralId) : null;
      if (!gen) {
        var actives = state.court.countries[playerCountryId].ministers.filter(function (m) { return m.status === 'active'; });
        gen = actives[0] || null;
      }
      if (!gen) { continue; }
      var decision = Rep.decideReportDistortion(gen, ev, rng.fork('wrep:' + ev.id), CT);
      var trueLvl = ev.publicSummaryData.levelLabel || '顯著';
      var won = Boolean(td.playerWon);
      var claimedLabel = trueLvl;
      var summary;
      if (decision.distortionType === 'exaggerate') {
        claimedLabel = '重大';
        summary = gen.name + '奏報捷訊：我軍大破敵陣、斬獲頗豐（所報程度：重大）。';
      } else if (decision.distortionType === 'downplay') {
        claimedLabel = '輕微';
        summary = gen.name + '奏報戰況：兩軍小有接戰，勝負未分、損傷輕微（所報程度：輕微）。';
      } else if (decision.distortionType === 'conceal') {
        summary = gen.name + '未即時上報此次戰況。';
      } else {
        summary = gen.name + '奏報戰況：' + (won ? '我軍克敵制勝' : '我軍受挫退卻') + '（所報程度：' + trueLvl + '）。';
      }
      var shown = decision.distortionType !== 'conceal';
      var rep = {
        reportId: padSeq('WR_', state.court.nextSeq.report),
        countryId: playerCountryId,
        ministerId: gen.id, ministerName: gen.name,
        linkedEventId: ev.id,
        asOf: { year: ev.year, month: ev.month },
        reportedAt: { year: ev.year, month: ev.month },
        reportedAbsMonth: ev.absMonth,
        eventType: ev.type,
        targetCountryId: ev.countryId === playerCountryId ? (ev.secondaryCountryId || ev.countryId) : ev.countryId,
        targetCountryName: ev.countryId === playerCountryId ? (ev.publicSummaryData.secondaryCountryName || '') : ev.publicSummaryData.countryName,
        claimedLevelLabel: claimedLabel,
        summary: summary,
        shownToPlayer: shown,
        verifyStatus: 'unverified',
        verifiedAtAbsMonth: null,
        verifyNote: null,
        isLie: decision.isLie,
        distortionType: decision.distortionType,
        trueLevelLabel: trueLvl,
        beneficiaryId: decision.beneficiaryId
      };
      state.court.nextSeq.report += 1;
      state.court.reports.push(rep);
      if (shown) { gen.reportStats.unverified += 1; }
      created.push(rep);
    }
    return created;
  }

  /**
   * D-034 國情奏報失真（民心、士氣）：由負責官員依能力與操守上報，與真值可能有偏差。
   * 回傳安全公開物件（不含 publicOrder / morale 真相鍵）。
   */
  function buildReportedDomesticMetrics(world, state, playerCountryId, CT) {
    var cd = state.countries[playerCountryId];
    var cc = state.court && state.court.countries ? state.court.countries[playerCountryId] : null;
    if (!cd || !cc) { return null; }
    var actives = cc.ministers.filter(function (m) { return m.status === 'active'; });
    if (actives.length === 0) {
      return {
        orderReport: { reportedValue: 65, reporterName: '內史', credibility: '未明', asOf: { year: state.year, month: state.month } },
        moraleReport: { reportedValue: 65, reporterName: '司馬', credibility: '未明', asOf: { year: state.year, month: state.month } }
      };
    }
    // 司徒／文官報民心，大司馬／最高兵權將領報士氣
    var civil = actives.filter(function (m) { return m.title === '司徒' || m.title === '太宰'; })[0] || actives[0];
    var mil = actives.slice().sort(function (a, b) { return b.troopShare - a.troopShare; })[0] || actives[0];
    var rng = Game.RNG.createRng(world.meta.actualSeed).fork('metric_rep:' + state.absMonth + ':' + playerCountryId);

    function distortMetric(trueVal, reporter, tag) {
      var r = rng.fork(tag);
      var acc = Game.Court._reports.computeAccuracyProb(reporter, CT);
      var stats = reporter.reportStats;
      var totalV = stats.correct + stats.wrong;
      var cred = totalV === 0 ? '尚無核實紀錄'
        : (stats.correct / totalV >= 0.75 ? '往績頗信（' + stats.correct + '/' + totalV + '）'
          : (stats.correct / totalV >= 0.45 ? '半信半疑（' + stats.correct + '/' + totalV + '）'
            : '屢有虛報（' + stats.correct + '/' + totalV + '）'));
      var val = trueVal;
      var lowInt = reporter.integrity < CT.LIE_INTEGRITY_THRESHOLD;
      if (lowInt && r.bool(0.55)) {
        // 低操守近臣傾向報喜不報憂（+6 ~ +16）
        val = Math.min(100, Math.round(trueVal + r.int(6, 16)));
      } else if (!r.bool(acc)) {
        var err = r.int(4, 12) * (r.bool(0.5) ? 1 : -1);
        val = Math.max(0, Math.min(100, Math.round(trueVal + err)));
      }
      return {
        reportedValue: val,
        reporterId: reporter.id,
        reporterName: reporter.title + ' ' + reporter.name,
        credibility: cred,
        asOf: { year: state.year, month: state.month }
      };
    }

    return {
      orderReport: distortMetric(cd.publicOrder, civil, 'order'),
      moraleReport: distortMetric(cd.morale, mil, 'morale')
    };
  }

  /** 玩家國「群臣建議戰略方針」（僅建議，含大臣私心，不含真相鍵） */
  function buildCouncilDirectiveAdvice(world, state, playerCountryId) {
    var cc = state.court && state.court.countries ? state.court.countries[playerCountryId] : null;
    if (!cc) { return []; }
    var U = Game.War._util;
    var actives = cc.ministers.filter(function (m) { return m.status === 'active'; }).slice(0, 3);
    var out = [];
    var wars = U.warsOf(state, playerCountryId);
    var i;
    for (i = 0; i < actives.length; i += 1) {
      var m = actives[i];
      var recDir = 'WAIT_OPPORTUNITY';
      var reason = '宜觀天下之變，蓄積國力。';
      var arch = m.trueArchetype;
      if (wars.length > 0) {
        recDir = (arch === 'FIERCE_GENERAL' || arch === 'AMBITIOUS_POWER') ? 'EXPAND' : 'DEFEND';
        reason = recDir === 'EXPAND' ? '敵軍既至，當乘勢進擊以立軍功。' : '戰事方起，宜固守險要、先求不敗。';
      } else if (m.foreignTie && m.foreignTie.countryId) {
        var fName = U.nameOf(world, state, m.foreignTie.countryId);
        recDir = 'SEEK_ALLY';
        reason = '與' + fName + '國交好結盟，可保邊境無虞。';
      } else if (arch === 'FIERCE_GENERAL' || arch === 'AMBITIOUS_POWER') {
        recDir = 'EXPAND';
        reason = '甲兵可用，宜擇弱鄰興師拓土。';
      } else if (arch === 'LOYAL_UPRIGHT' || arch === 'SMOOTH_VETERAN') {
        recDir = 'RECOVER';
        reason = '連年軍政繁重，宜勸農息民、充實倉廩。';
      } else if (arch === 'DEEP_STRATEGIST') {
        recDir = 'SEEK_ALLY';
        reason = '列國縱橫，宜遠交近攻、先結外援。';
      }
      out.push({
        ministerId: m.id,
        ministerName: m.title + ' ' + m.name,
        publicImage: m.publicImage,
        recommendedDirective: recDir,
        summary: reason
      });
    }
    return out;
  }

  Game.War._reports = {
    generateBattleReports: generateBattleReports,
    buildReportedDomesticMetrics: buildReportedDomesticMetrics,
    buildCouncilDirectiveAdvice: buildCouncilDirectiveAdvice
  };
})(window.Game);
