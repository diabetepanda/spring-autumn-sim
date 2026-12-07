/**
 * logic/court_rebel.js
 * 第三階段叛變壓力 P、8 項徵兆（S_TROOPS~S_RITUAL）、D-026「有跡可循」強制閘門、
 * 機會事件判定、割據獨立（呼叫 court_rebel_split）與無封地宮廷政變／逼宮。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function compareIds(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  function padSeq(prefix, n) {
    var s = String(n);
    while (s.length < 4) { s = '0' + s; }
    return prefix + s;
  }

  /**
   * 叛變壓力 P = 加權(野心 + 不滿 + 兵權 + 封地大小 + 外國拉攏) - 加權(忠誠)
   */
  function computeRebelPressure(minister, CT) {
    var fiefScore = Math.min(100, (minister.fiefNodeIds ? minister.fiefNodeIds.length : 0) * CT.FIEF_NODE_SCORE);
    var foreignBonus = 0;
    if (minister.foreignTie) {
      foreignBonus = minister.foreignTie.kind === 'spy' ? CT.REBEL_W_FOREIGN_SPY : CT.REBEL_W_FOREIGN_BRIBED;
    }
    var p = minister.ambition * CT.REBEL_W_AMBITION +
      minister.grievance * CT.REBEL_W_GRIEVANCE +
      minister.troopShare * CT.REBEL_W_TROOP +
      fiefScore * CT.REBEL_W_FIEF +
      foreignBonus -
      minister.loyalty * CT.REBEL_W_LOYALTY;
    return Number(Math.max(0, p).toFixed(2));
  }

  function findMinisterInCountry(state, cid, ministerId) {
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc || !Array.isArray(cc.ministers)) { return null; }
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) {
      if (cc.ministers[i].id === ministerId) { return cc.ministers[i]; }
    }
    return null;
  }

  function hasRecentSign(state, cid, ministerId, code, absMonth, CT) {
    var m = findMinisterInCountry(state, cid, ministerId);
    if (m && m.signLedger && m.signLedger[code]) {
      return (absMonth - m.signLedger[code].lastAbs) < CT.SIGN_COOLDOWN_MONTHS;
    }
    var signs = state.court.signs;
    var i;
    for (i = signs.length - 1; i >= 0; i -= 1) {
      var sg = signs[i];
      if (sg.countryId === cid && sg.ministerId === ministerId && sg.code === code) {
        if ((absMonth - sg.absMonth) < CT.SIGN_COOLDOWN_MONTHS) { return true; }
      }
    }
    return false;
  }

  function pushSign(state, world, params, playerCountryId, travelCache, B, T) {
    var Cal = Game.Turn._calendar;
    var delay = Cal.computeIntelDelayMonths(playerCountryId, params.countryId, null, null, travelCache, T);
    var arriveAbs = params.absMonth + delay;
    var arriveYM = Cal.fromAbsMonth(arriveAbs, B);
    var isFalse = Boolean(params.isFalseAccusation);

    var m = findMinisterInCountry(state, params.countryId, params.ministerId);
    if (m && !isFalse) {
      if (!m.signLedger) { m.signLedger = {}; }
      var rec = m.signLedger[params.code];
      if (!rec) {
        m.signLedger[params.code] = { firstArrAbs: arriveAbs, lastAbs: params.absMonth };
      } else {
        if (arriveAbs < rec.firstArrAbs) { rec.firstArrAbs = arriveAbs; }
        if (params.absMonth > rec.lastAbs) { rec.lastAbs = params.absMonth; }
      }
    }

    // 僅玩家國保留完整文字徵兆供介面顯示，AI 國以精簡 signLedger 完整追蹤 D-026 以控制存檔大小
    if (params.countryId !== playerCountryId) {
      return null;
    }

    var sign = {
      signId: padSeq('SG_', state.court.nextSeq.sign),
      code: params.code,
      countryId: params.countryId,
      ministerId: params.ministerId,
      ministerName: params.ministerName,
      relatedMinisterId: params.relatedMinisterId || null,
      relatedCountryId: params.relatedCountryId || null,
      reporterMinisterId: params.reporterMinisterId || null,
      source: params.source || T.INTEL_SOURCES.DISPATCH,
      year: params.year,
      month: params.month,
      absMonth: params.absMonth,
      delayMonths: delay,
      arriveYear: arriveYM.year,
      arriveMonth: arriveYM.month,
      arriveAbsMonth: arriveAbs,
      summary: params.summary,
      isFalseAccusation: isFalse
    };
    state.court.nextSeq.sign += 1;
    state.court.signs.push(sign);
    return sign;
  }

  /**
   * 統計某大臣於 absMonth（含）前已抵達玩家之「不重複有效徵兆」與最早提前月數（D-026）
   */
  function evaluateLeadSignsForMinister(state, cid, ministerId, currentAbsMonth, CT) {
    var distinctCodes = {};
    var earliestArr = null;
    var m = findMinisterInCountry(state, cid, ministerId);
    var k;
    if (m && m.signLedger) {
      var lKeys = Object.keys(m.signLedger);
      for (k = 0; k < lKeys.length; k += 1) {
        var code = lKeys[k];
        var entry = m.signLedger[code];
        if (entry && entry.firstArrAbs <= currentAbsMonth) {
          distinctCodes[code] = true;
          if (earliestArr === null || entry.firstArrAbs < earliestArr) {
            earliestArr = entry.firstArrAbs;
          }
        }
      }
    }
    var codes = Object.keys(distinctCodes).sort(compareIds);
    var leadMonths = earliestArr === null ? 0 : (currentAbsMonth - earliestArr);
    return {
      codes: codes,
      count: codes.length,
      earliestArrAbs: earliestArr,
      leadMonths: leadMonths,
      pass: codes.length >= CT.REBEL_MIN_SIGNS && leadMonths >= CT.SIGN_LEAD_MONTHS
    };
  }

  /**
   * 每月更新全體在職大臣 P 值、產生 8 項徵兆，並回報玩家國剛達 REBEL_MIN_SIGNS 的預警清單
   */
  function updatePressuresAndSigns(state, world, settledYear, settledMonth, settledAbsMonth, playerCountryId, travelCache, rng, B, T, CT, suppressRandom) {
    var cids = Object.keys(state.court.countries).sort(compareIds);
    var playerWarningMinisters = [];
    var i;
    var j;

    for (i = 0; i < cids.length; i += 1) {
      var cid = cids[i];
      if (state.countries[cid] && state.countries[cid].eliminated) { continue; }
      var courtC = state.court.countries[cid];
      var actives = courtC.ministers.filter(function (m) { return m.status === 'active'; });
      var cRng = rng.fork('signs:' + cid);

      for (j = 0; j < actives.length; j += 1) {
        var m = actives[j];
        var beforeCount = cid === playerCountryId
          ? evaluateLeadSignsForMinister(state, cid, m.id, settledAbsMonth, CT).count
          : 0;
        var emit = function (code, summary, extra) {
          var p = extra || {};
          p.code = code; p.countryId = cid; p.ministerId = m.id; p.ministerName = m.name;
          p.year = settledYear; p.month = settledMonth; p.absMonth = settledAbsMonth; p.summary = summary;
          pushSign(state, world, p, playerCountryId, travelCache, B, T);
        };

        m.rebelPressure = computeRebelPressure(m, CT);

        if (m.troopShare >= CT.SIGN_TROOPS_MIN && !hasRecentSign(state, cid, m.id, 'S_TROOPS', settledAbsMonth, CT)) {
          emit('S_TROOPS', m.name + '麾下兵馬日增。');
        }
        if (m.fiefExpandedAtAbsMonth !== null && (settledAbsMonth - m.fiefExpandedAtAbsMonth) <= CT.SIGN_FIEF_WINDOW_MONTHS &&
            !hasRecentSign(state, cid, m.id, 'S_FIEF', settledAbsMonth, CT)) {
          emit('S_FIEF', m.name + '封邑漸廣。');
        }
        var clanPunAt = courtC.clanPunishedAtAbsMonth ? courtC.clanPunishedAtAbsMonth[m.clanId] : null;
        if (clanPunAt !== null && clanPunAt !== undefined && (settledAbsMonth - clanPunAt) <= CT.SIGN_FIEF_WINDOW_MONTHS &&
            !hasRecentSign(state, cid, m.id, 'S_KIN', settledAbsMonth, CT)) {
          emit('S_KIN', m.name + '族人近遭貶斥。');
        }
        if (m.grievance >= CT.SIGN_GRIEV_MIN && !hasRecentSign(state, cid, m.id, 'S_ABSENT', settledAbsMonth, CT)) {
          emit('S_ABSENT', m.name + '屢稱病不朝。');
        }
        if (!hasRecentSign(state, cid, m.id, 'S_FACTION', settledAbsMonth, CT)) {
          var k;
          for (k = 0; k < actives.length; k += 1) {
            var peer = actives[k];
            if (peer.id !== m.id && peer.ambition >= CT.SIGN_FACTION_AMBITION_MIN && (m.ties[peer.id] || 0) >= CT.SIGN_TIE_MIN) {
              emit('S_FACTION', m.name + '與' + peer.name + '往來甚密。', { relatedMinisterId: peer.id });
              break;
            }
          }
        }
        if (m.rebelPressure >= CT.SIGN_P_HIGH && !hasRecentSign(state, cid, m.id, 'S_PRIVATE', settledAbsMonth, CT)) {
          emit('S_PRIVATE', '聞' + m.name + '封邑大興土木。');
        }
        if (m.ambition >= CT.SIGN_RITUAL_AMBITION_MIN && m.rebelPressure >= CT.SIGN_P_HIGH &&
            !hasRecentSign(state, cid, m.id, 'S_RITUAL', settledAbsMonth, CT)) {
          emit('S_RITUAL', m.name + '車服逾制。');
        }

        if (!suppressRandom && actives.length >= 2 && !hasRecentSign(state, cid, m.id, 'S_ENVOY', settledAbsMonth, CT)) {
          var others = actives.filter(function (x) { return x.id !== m.id; });
          if (m.foreignTie && cRng.bool(CT.SIGN_ENVOY_REPORT_PROB)) {
            var repM = cRng.pick(others);
            var fcPub = world.public.countries[m.foreignTie.countryId] || state.dynamicCountries[m.foreignTie.countryId];
            var fcName = fcPub ? fcPub.name : m.foreignTie.countryId;
            emit('S_ENVOY', '有人奏' + m.name + '私會' + fcName + '國使者。', {
              relatedCountryId: m.foreignTie.countryId, reporterMinisterId: repM.id,
              source: T.INTEL_SOURCES.MINISTER_REPORT, isFalseAccusation: false
            });
          } else if (cid === playerCountryId && !m.foreignTie && cRng.bool(CT.SIGN_ENVOY_FALSE_ACCUSATION_PROB)) {
            var accuser = others.filter(function (x) { return x.integrity < CT.LIE_INTEGRITY_THRESHOLD; })[0];
            var fPool = Object.keys(world.public.countries).filter(function (x) { return x !== cid; });
            if (accuser && fPool.length > 0) {
              var fakeFc = cRng.pick(fPool);
              var fakeName = world.public.countries[fakeFc].name;
              emit('S_ENVOY', '有人奏' + m.name + '私會' + fakeName + '國使者。', {
                relatedCountryId: fakeFc, reporterMinisterId: accuser.id,
                source: T.INTEL_SOURCES.MINISTER_REPORT, isFalseAccusation: true
              });
            }
          }
        }

        if (cid === playerCountryId) {
          var afterCount = evaluateLeadSignsForMinister(state, cid, m.id, settledAbsMonth, CT).count;
          if (beforeCount < CT.REBEL_MIN_SIGNS && afterCount >= CT.REBEL_MIN_SIGNS) {
            playerWarningMinisters.push({ ministerId: m.id, ministerName: m.name });
          }
        }
      }
    }

    return playerWarningMinisters;
  }

  function collectOpportunitiesByCountry(monthEvents, succOpps, state, settledAbsMonth, T) {
    var opps = {};
    var k;
    for (k in succOpps) {
      if (Object.prototype.hasOwnProperty.call(succOpps, k)) { opps[k] = succOpps[k]; }
    }
    var ET = T.EVENT_TYPES;
    var i;
    for (i = 0; i < monthEvents.length; i += 1) {
      var ev = monthEvents[i];
      if (ev.type === ET.FAMINE) {
        opps[ev.countryId] = opps[ev.countryId] || 'FAMINE';
      } else if ((ev.type === ET.FLOOD || ev.type === ET.DROUGHT || ev.type === ET.PLAGUE || ev.type === ET.HARVEST_POOR) &&
          ev.severity >= T.SEVERE_DISASTER_SEVERITY) {
        opps[ev.countryId] = opps[ev.countryId] || 'SEVERE_DISASTER';
      } else if (ev.type === ET.ALLIANCE_EXPIRED) {
        opps[ev.countryId] = opps[ev.countryId] || 'ALLIANCE_EXPIRED';
        if (ev.secondaryCountryId) {
          opps[ev.secondaryCountryId] = opps[ev.secondaryCountryId] || 'ALLIANCE_EXPIRED';
        }
      }
    }
    return opps;
  }

  /**
   * 執行單月叛變判定（支援有封地割據獨立與無封地宮廷政變／玩家逼宮）
   */
  function evaluateRebellionsMonth(state, world, monthEvents, succOpps, settledYear, settledMonth, settledAbsMonth, playerCountryId, travelCache, seqRef, rng, B, T, CT, suppressRandom) {
    if (suppressRandom) {
      return [];
    }
    var oppsByCountry = collectOpportunitiesByCountry(monthEvents, succOpps, state, settledAbsMonth, T);
    var cids = Object.keys(state.court.countries).sort(compareIds);
    var Ev = Game.Turn._events;
    var Split = Game.Court._rebelSplit;
    var rebelEvents = [];
    var i;
    var j;

    for (i = 0; i < cids.length; i += 1) {
      var cid = cids[i];
      if (state.countries[cid] && state.countries[cid].eliminated) { continue; }
      var courtC = state.court.countries[cid];
      if (courtC.lastRebelAbsMonth !== null && courtC.lastRebelAbsMonth !== undefined &&
          (settledAbsMonth - courtC.lastRebelAbsMonth) < CT.REBEL_COUNTRY_COOLDOWN_MONTHS) {
        continue;
      }
      var actives = courtC.ministers.filter(function (m) { return m.status === 'active'; });
      var cRng = rng.fork('rebel:' + cid);
      var countryOpp = oppsByCountry[cid] || null;

      for (j = 0; j < actives.length; j += 1) {
        var m = actives[j];
        if (m.rebelPressure < CT.REBEL_THRESHOLD) { continue; }
        var clanPun = courtC.clanPunishedAtAbsMonth && courtC.clanPunishedAtAbsMonth[m.clanId] === settledAbsMonth;
        var selfPun = m.punishedAtAbsMonth === settledAbsMonth;
        var opp = countryOpp || (selfPun ? 'SELF_PUNISHED' : (clanPun ? 'CLAN_PUNISHED' : null));
        if (!opp) { continue; }

        // D-026 硬性閘門（全天下皆採同一規則，玩家國尤須保證）
        var leadInfo = evaluateLeadSignsForMinister(state, cid, m.id, settledAbsMonth, CT);
        if (!leadInfo.pass) { continue; }

        if (!cRng.bool(CT.REBEL_OPPORTUNITY_PROB)) { continue; }

        var splitRes = Split.executeSecessionSplit(
          state, world, cid, m, settledYear, settledMonth, settledAbsMonth, travelCache, cRng, B, T, CT
        );

        var isSecession = Boolean(splitRes);
        var rebelMode = isSecession ? 'secession' : (cid === playerCountryId ? 'player_coup' : 'ai_coup');
        if (isSecession) {
          state.court.rebelStats.secessions += 1;
        } else {
          state.court.rebelStats.coups += 1;
          if (cid === playerCountryId) {
            // 裁定 1：玩家國無封地改走「逼宮」，不廢黜玩家
            Split.grantCoupTroopsBounded(courtC, m, CT.COUP_TROOPS_GAIN);
            m.coupLockUntilAbsMonth = settledAbsMonth + CT.COUP_LOCK_MONTHS;
            m.grievance = Math.max(0, m.grievance - 20);
          } else if (m.isRoyalBrother) {
            // AI 國野心兄弟政變：廢君自立
            courtC.ruler.name = m.name;
            courtC.ruler.age = m.age;
            courtC.ruler.isMinor = false;
            courtC.ruler.isPuppet = false;
            courtC.ruler.regentMinisterId = null;
            m.status = 'rebelled';
            m.endedAtAbsMonth = settledAbsMonth;
            m.troopShare = 0;
            m.ties = {};
          } else {
            // AI 國權臣政變：成為攝政，國君標記為傀儡
            courtC.ruler.isPuppet = true;
            courtC.ruler.regentMinisterId = m.id;
            Split.grantCoupTroopsBounded(courtC, m, CT.COUP_TROOPS_GAIN);
            m.grievance = Math.max(0, m.grievance - 20);
          }
        }
        courtC.lastRebelAbsMonth = settledAbsMonth;
        state.court.rebelStats.byCountry[cid] = (state.court.rebelStats.byCountry[cid] || 0) + 1;

        var ev = Ev.createTruthEvent({
          type: T.EVENT_TYPES.REBELLION,
          year: settledYear,
          month: settledMonth,
          absMonth: settledAbsMonth,
          countryId: cid,
          secondaryCountryId: isSecession ? splitRes.newCountryId : null,
          nodeId: isSecession ? splitRes.capitalNodeId : null,
          severity: 3,
          cause: [
            '叛變壓力達門檻（機會：' + opp + '）',
            '前置徵兆已達標（' + leadInfo.count + ' 項，最早早於叛變 ' + leadInfo.leadMonths + ' 月）'
          ],
          truthData: {
            rebelMode: rebelMode,
            rebelMinisterId: m.id,
            rebelName: m.name,
            isSuccessionDispute: Boolean(m.isRoyalBrother),
            rebelPressureP: m.rebelPressure,
            opportunityType: opp,
            arrivedSignCodes: leadInfo.codes,
            earliestSignLeadMonths: leadInfo.leadMonths,
            splitNodeIds: isSecession ? splitRes.splitNodeIds : []
          },
          extraPublicData: {
            rebelMode: rebelMode,
            rebelName: m.name
          }
        }, world, state, playerCountryId, travelCache, seqRef, B, T);

        rebelEvents.push(ev);
        break; // 單國單月最多爆發一次叛變，避免同月連環崩解
      }
    }

    return rebelEvents;
  }

  Game.Court._rebel = {
    computeRebelPressure: computeRebelPressure,
    evaluateLeadSignsForMinister: evaluateLeadSignsForMinister,
    updatePressuresAndSigns: updatePressuresAndSigns,
    evaluateRebellionsMonth: evaluateRebellionsMonth
  };
})(window.Game);
