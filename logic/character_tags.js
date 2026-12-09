/**
 * logic/character_tags.js
 * D-036 人物卡純邏輯：四公開派系指派、朝堂 Top 6 排序、姓氏印章、純認知一行標籤與首屏 ≤ 80 字簡介。
 * 嚴禁讀取任何 truth-only 欄位（trueArchetype / trueIdentity / loyalty / ambition / integrity / foreignTie / grievance / rebelPressure / ties）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  /**
   * 僅依公開宗族與官職指派四個公開政治派系（royal / military / clan / scholar），零真相讀取。
   */
  function assignPublicFactionId(minister, royalClanId) {
    if (!minister) { return 'clan'; }
    if (minister.isRoyalBrother || (royalClanId && minister.clanId === royalClanId)) {
      return 'royal';
    }
    if (minister.title === '大司馬' || minister.title === '將軍') {
      return 'military';
    }
    if (minister.title === '客卿' || minister.title === '司空' || minister.title === '太宰' || minister.title === '中大夫') {
      return 'scholar';
    }
    return 'clan';
  }

  function ensureMinisterPublicMeta(state) {
    if (!state || !state.court || !state.court.countries) { return; }
    var cids = Object.keys(state.court.countries).sort(compareIds);
    var i;
    var j;
    for (i = 0; i < cids.length; i += 1) {
      var cc = state.court.countries[cids[i]];
      if (!cc || !Array.isArray(cc.ministers)) { continue; }
      for (j = 0; j < cc.ministers.length; j += 1) {
        var m = cc.ministers[j];
        if (!m.factionId) {
          m.factionId = assignPublicFactionId(m, cc.royalClanId);
        }
        if (!Array.isArray(m.recentActions)) {
          m.recentActions = [];
        }
      }
    }
  }

  function computePowerRank(mPub, EC) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var tW = (c.TITLE_WEIGHTS && c.TITLE_WEIGHTS[mPub.title]) || 15;
    var troop = typeof mPub.assignedTroopPct === 'number' ? mPub.assignedTroopPct : 0;
    var fiefCnt = Array.isArray(mPub.fiefNodes) ? mPub.fiefNodes.length : 0;
    return Number((
      tW +
      troop * c.RANK_TROOP_MULT +
      fiefCnt * c.RANK_FIEF_BONUS +
      (mPub.isRegent ? c.RANK_REGENT_BONUS : 0) +
      (mPub.isCommanding ? c.RANK_COMMANDING_BONUS : 0)
    ).toFixed(2));
  }

  /**
   * 純可觀察資訊計算可疑分數（零 truth-only 讀取：僅讀 arrivedSigns、isCoupLocked、已核實 reportStats）
   */
  function computeSuspicionScore(mPub, currentAbsMonth, EC2, EC) {
    var c2 = EC2 || (Game.Exp4app && Game.Exp4app.DEFAULT_CONST) || null;
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    if (!mPub || !c2) { return { score: 0, distinctCount: 0 }; }
    var B = Game.Balance.DEFAULT_CONST;
    var Cal = Game.Turn._calendar;
    var bestByCode = {};
    (mPub.arrivedSigns || []).forEach(function (sg) {
      var w = (c2.SUSPICION_SIGN_WEIGHTS && c2.SUSPICION_SIGN_WEIGHTS[sg.code]) || 12;
      var sgAbs = sg.asOf ? Cal.toAbsMonth(sg.asOf.year, sg.asOf.month, B) : currentAbsMonth;
      var age = Math.max(0, (currentAbsMonth || 0) - sgAbs);
      var effW = age > c2.SUSPICION_RECENT_WINDOW_MONTHS ? (w * c2.SUSPICION_STALE_FACTOR) : w;
      if (!bestByCode[sg.code] || effW > bestByCode[sg.code]) {
        bestByCode[sg.code] = effW;
      }
    });
    var codes = Object.keys(bestByCode);
    var score = 0;
    var i;
    for (i = 0; i < codes.length; i += 1) { score += bestByCode[codes[i]]; }
    if (codes.length >= 2) { score += c2.SUSPICION_MULTI_SIGN_BONUS; }
    if (mPub.isCoupLocked) { score += c2.SUSPICION_COUP_LOCK_BONUS; }
    var rs = mPub.reportStats || { correct: 0, wrong: 0 };
    var verTotal = (rs.correct || 0) + (rs.wrong || 0);
    if (verTotal >= c.TAG_REPORT_BAD_MIN_VERIFIED && (rs.correct / verTotal) < c.TAG_REPORT_BAD_ACC) {
      score += c2.SUSPICION_BAD_REPORT_BONUS;
    }
    return { score: Number(score.toFixed(1)), distinctCount: codes.length };
  }

  /**
   * 純認知一行標籤產生器（最多 3 段，以「・」串接；零 truth-only 洩漏）
   */
  function buildMinisterTagLine(mPub, perceivedEdges, EC, showSuspicionTag) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var tags = [];

    // 段 1：資歷或公開身分
    if (mPub.isRegent) { tags.push('攝政'); }
    else if (mPub.isRoyalBrother) { tags.push('公室公子'); }
    else if (mPub.age >= c.TAG_VETERAN_AGE) { tags.push('老臣'); }
    else if (mPub.title === '客卿') { tags.push('客卿'); }
    else if (mPub.age <= c.TAG_YOUNG_AGE) { tags.push('少壯'); }
    else { tags.push(mPub.title); }

    // 段 2：公開權柄或已核實奏報戰績
    var rs = mPub.reportStats || { correct: 0, wrong: 0 };
    var verTotal = (rs.correct || 0) + (rs.wrong || 0);
    var acc = verTotal > 0 ? (rs.correct / verTotal) : -1;
    if (mPub.isCommanding) { tags.push('領兵出征'); }
    else if ((mPub.assignedTroopPct || 0) >= c.TAG_HEAVY_TROOP_PCT) { tags.push('重兵在握'); }
    else if ((mPub.assignedTroopPct || 0) >= c.TAG_TROOP_PCT) { tags.push('掌兵'); }
    else if (mPub.fiefNodes && mPub.fiefNodes.length > 0) { tags.push('擁封邑'); }
    else if (verTotal >= c.TAG_REPORT_GOOD_MIN_VERIFIED && acc >= c.TAG_REPORT_GOOD_ACC) { tags.push('奏報頗準'); }
    else if (verTotal >= c.TAG_REPORT_BAD_MIN_VERIFIED && acc < c.TAG_REPORT_BAD_ACC) { tags.push('奏報多誤'); }
    else { tags.push(mPub.clanName); }

    // 段 3：僅最可疑 1–2 人且達門檻才標「有異動徵兆」，其餘顯示已知／傳聞關係
    if (showSuspicionTag) {
      tags.push('有異動徵兆');
    } else if (Array.isArray(perceivedEdges) && perceivedEdges.length > 0) {
      var rival = perceivedEdges.filter(function (e) { return e.kind === 'rival'; })[0];
      var ally = perceivedEdges.filter(function (e) { return e.kind === 'ally'; })[0];
      var pick = rival || ally;
      if (pick) {
        var prefix = pick.confidence === 'confirmed' ? '' : '傳';
        var verb = pick.kind === 'rival' ? '不和' : '親近';
        tags.push(prefix + '與' + pick.peerName + verb);
      }
    }

    return tags.slice(0, 3).join('・');
  }

  /**
   * 人物卡點開／滑過第一屏簡介（硬上限 ≤ 80 字，裁定 9）
   */
  function buildFirstScreenBio(mPub, factionObj, EC) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var fiefTxt = (mPub.fiefNodes && mPub.fiefNodes.length > 0)
      ? mPub.fiefNodes.map(function (f) { return f.nodeName; }).join('、')
      : '無封邑';
    var raw = mPub.title + ' ' + mPub.name + '（' + mPub.age + '歲・' + factionObj.name + '），' +
      mPub.publicImage + '，帳面兵權' + (mPub.assignedTroopPct || 0) + '%、封地：' + fiefTxt + '。' +
      (mPub.publicResume || '');
    var limit = c.MINISTER_DETAIL_FIRST_SCREEN_MAX_CHARS || 80;
    if (raw.length <= limit) { return raw; }
    return raw.slice(0, limit - 1) + '…';
  }

  /**
   * 共用純函式：依純可觀察資訊計算本國在職大臣的「有異動徵兆」標記表（門檻 40、最多標 2 人）。
   * 朝堂人物卡與出兵推薦武將共用此函式，保證名單嚴格一致（純重構，不改朝堂結果）。
   */
  function computeSuspicionFlagMapFromViews(activeViews, currentAbsMonth, EC2, EC) {
    var c2 = EC2 || (Game.Exp4app && Game.Exp4app.DEFAULT_CONST) || null;
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var suspFlagById = {};
    if (!c2 || !Array.isArray(activeViews)) { return suspFlagById; }
    var suspList = activeViews.map(function (m) {
      var s = computeSuspicionScore(m, currentAbsMonth, c2, c);
      return { id: m.id, score: s.score, distinctCount: s.distinctCount, powerRank: computePowerRank(m, c) };
    }).filter(function (x) {
      return x.score >= c2.SUSPICION_TAG_THRESHOLD;
    });
    suspList.sort(function (a, b) {
      if (b.score !== a.score) { return b.score - a.score; }
      if (b.distinctCount !== a.distinctCount) { return b.distinctCount - a.distinctCount; }
      if (b.powerRank !== a.powerRank) { return b.powerRank - a.powerRank; }
      return compareIds(a.id, b.id);
    });
    suspList.slice(0, c2.SUSPICION_TAG_MAX_COUNT).forEach(function (x) { suspFlagById[x.id] = true; });
    return suspFlagById;
  }

  function computeSuspicionFlagMap(world, state, playerCountryId, CT, EC, EC2) {
    var cv = Game.Court._view.buildCourtView(world, state, playerCountryId, CT || Game.Court.DEFAULT_CONST);
    if (!cv) { return {}; }
    var activeViews = cv.ministers.filter(function (m) { return m.status === 'active'; });
    return computeSuspicionFlagMapFromViews(activeViews, state.absMonth || 0, EC2, EC);
  }

  function buildCourtCardsView(world, state, playerCountryId, CT, EC) {
    var c = EC || Game.Exp4ap.DEFAULT_CONST;
    var cv = Game.Court._view.buildCourtView(world, state, playerCountryId, CT);
    if (!cv) { return null; }
    var relMod = Game.Exp4ap._rel;
    var activeViews = cv.ministers.filter(function (m) { return m.status === 'active'; });
    var c2 = (Game.Exp4app && Game.Exp4app.DEFAULT_CONST) || null;
    var curAbs = state.absMonth || 0;
    var suspFlagById = computeSuspicionFlagMapFromViews(activeViews, curAbs, c2, c);
    var cards = activeViews.map(function (m) {
      var fId = m.factionId || 'clan';
      var fObj = c.FACTIONS[fId] || c.FACTIONS.clan;
      var surname = Game.Court._initHelpers.extractSurname(m.name);
      var edges = relMod ? relMod.getPerceivedCourtEdgesForMinister(state, playerCountryId, m.id) : [];
      var rank = computePowerRank(m, c);
      var showSusp = Boolean(suspFlagById[m.id]);
      return {
        id: m.id,
        name: m.name,
        surname: surname,
        title: m.title,
        age: m.age,
        clanName: m.clanName,
        factionId: fObj.id,
        factionName: fObj.name,
        factionColor: fObj.color,
        isRegent: m.isRegent,
        isRoyalBrother: m.isRoyalBrother,
        isCommanding: m.isCommanding,
        isCoupLocked: m.isCoupLocked,
        publicImage: m.publicImage,
        assignedTroopPct: m.assignedTroopPct,
        troopShareGrade: m.troopShareGrade,
        fiefNodes: m.fiefNodes,
        reportStats: m.reportStats,
        arrivedSigns: m.arrivedSigns,
        closeTies: m.closeTies,
        recentActions: m.recentActions || [],
        rebelRiskEst: m.rebelRiskEst || null,
        abilityRating: m.abilityRating || null,
        hasSuspicionTag: showSusp,
        tagLine: buildMinisterTagLine(m, edges, c, showSusp),
        firstScreenBio: buildFirstScreenBio(m, fObj, c),
        powerRank: rank
      };
    });

    cards.sort(function (a, b) {
      if (b.powerRank !== a.powerRank) { return b.powerRank - a.powerRank; }
      return compareIds(a.id, b.id);
    });

    var topN = c.TOP_COURT_MINISTERS_COUNT || 6;
    return {
      ruler: cv.ruler,
      heirs: cv.heirs,
      top6: cards.slice(0, topN),
      others: cards.slice(topN),
      totalActive: cards.length,
      availableFiefNodes: cv.availableFiefNodes,
      pendingCandidatesCount: cv.pendingCandidatesCount,
      activeInvestigationsCount: cv.activeInvestigationsCount,
      factions: c.FACTIONS
    };
  }

  Game.Exp4ap._cards = {
    assignPublicFactionId: assignPublicFactionId,
    ensureMinisterPublicMeta: ensureMinisterPublicMeta,
    computePowerRank: computePowerRank,
    computeSuspicionScore: computeSuspicionScore,
    computeSuspicionFlagMapFromViews: computeSuspicionFlagMapFromViews,
    computeSuspicionFlagMap: computeSuspicionFlagMap,
    buildMinisterTagLine: buildMinisterTagLine,
    buildFirstScreenBio: buildFirstScreenBio,
    buildCourtCardsView: buildCourtCardsView
  };
})(window.Game);
