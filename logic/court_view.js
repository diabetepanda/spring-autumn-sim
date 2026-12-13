/**
 * logic/court_view.js
 * 第三階段真相隔離檢視建構器：
 * - 將內部 state.court 轉為玩家可見之公開檢視（僅描述性分級、戰績、已抵達徵兆，零隱藏數值）。
 * - 提供疊加動態新國與封地歸屬後之地圖與國家列表視圖（供 Session 呼叫）。
 * 嚴禁使用系統內建非決定性亂數或時間來源；不接觸 DOM。
 */
(function (Game) {
  'use strict';

  function gradeFromThresholds(val, thresholds) {
    var i;
    for (i = 0; i < thresholds.length; i += 1) {
      if (val >= thresholds[i].min) {
        return thresholds[i].label;
      }
    }
    return thresholds[thresholds.length - 1].label;
  }

  function buildNodeNameMap(world) {
    var map = {};
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      map[nodes[i].id] = nodes[i];
    }
    return map;
  }

  function getArrivedSignsForCountry(state, cid, settledAbs) {
    var out = [];
    var signs = (state.court && Array.isArray(state.court.signs)) ? state.court.signs : [];
    var i;
    for (i = 0; i < signs.length; i += 1) {
      var sg = signs[i];
      if (sg.countryId === cid && sg.arriveAbsMonth <= settledAbs) {
        out.push({
          signId: sg.signId,
          code: sg.code,
          ministerId: sg.ministerId,
          ministerName: sg.ministerName,
          source: sg.source,
          asOf: { year: sg.year, month: sg.month },
          arrivedAt: { year: sg.arriveYear, month: sg.arriveMonth },
          summary: sg.summary
        });
      }
    }
    return out;
  }

  function buildMinisterPublicView(m, courtC, state, nodeById, settledAbs, CT, world) {
    var fiefs = (m.fiefNodeIds || []).map(function (nid) {
      var nd = nodeById[nid];
      return {
        nodeId: nid,
        nodeName: nd ? nd.name : nid,
        type: (state.nodeTypes && state.nodeTypes[nid]) || (nd ? nd.type : '邑')
      };
    });

    var closeTies = [];
    if (Game.Exp4ap && Game.Exp4ap._rel) {
      var pEdges = Game.Exp4ap._rel.getPerceivedCourtEdgesForMinister(state, m.countryId, m.id);
      closeTies = pEdges.map(function (e) {
        var gTxt = e.kind === 'rival' ? '不和' : (e.kind === 'ally' ? '親近' : '同宗');
        if (e.confidence !== 'confirmed') { gTxt = '傳' + gTxt; }
        return {
          ministerId: e.peerId,
          ministerName: e.peerName,
          relationGrade: gTxt,
          confidence: e.confidence,
          reason: e.reason
        };
      });
    }

    var arrivedSigns = getArrivedSignsForCountry(state, m.countryId, settledAbs).filter(function (s) {
      return s.ministerId === m.id;
    });

    var estMod = Game.Exp4b15c && Game.Exp4b15c._rebelEst;
    var rebelRiskEst = estMod ? estMod.computeRebelRiskEstimate(world, state, m.countryId, m, arrivedSigns, CT) : null;
    var abilityRating = estMod ? estMod.computeAbilityRating(world, state, m.countryId, m, arrivedSigns) : null;

    return {
      id: m.id,
      name: m.name,
      title: m.title,
      age: m.age,
      status: m.status,
      clanName: m.clanName,
      factionId: m.factionId || 'clan',
      recentActions: Array.isArray(m.recentActions) ? m.recentActions.slice() : [],
      isRegent: courtC.ruler.regentMinisterId === m.id,
      isRoyalBrother: Boolean(m.isRoyalBrother),
      isCoupLocked: Boolean(m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth),
      publicImage: m.publicImage,
      publicDesc: (CT.ARCHETYPES[m.trueArchetype] && CT.ARCHETYPES[m.trueArchetype].publicDesc) || '',
      publicResume: m.publicResume || '',
      troopShareGrade: gradeFromThresholds(m.troopShare, CT.TROOP_GRADE_THRESHOLDS),
      assignedTroopPct: m.troopShare,
      isCommanding: Boolean(m.commandingArmyId),
      fiefNodes: fiefs,
      reportStats: {
        correct: m.reportStats.correct,
        wrong: m.reportStats.wrong,
        unverified: m.reportStats.unverified
      },
      closeTies: closeTies,
      arrivedSigns: arrivedSigns,
      rebelRiskEst: rebelRiskEst,
      abilityRating: abilityRating
    };
  }

  function buildCourtView(world, state, playerCountryId, CT) {
    if (!world || !state || !state.court || !state.court.countries[playerCountryId]) {
      return null;
    }
    var courtC = state.court.countries[playerCountryId];
    var nodeById = buildNodeNameMap(world);
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var regentObj = courtC.ruler.regentMinisterId
      ? courtC.ministers.filter(function (m) { return m.id === courtC.ruler.regentMinisterId; })[0]
      : null;

    var ministersView = courtC.ministers.map(function (m) {
      return buildMinisterPublicView(m, courtC, state, nodeById, settledAbs, CT, world);
    });

    var heirsView = courtC.heirs.filter(function (h) { return h.alive; }).map(function (h) {
      return {
        id: h.id,
        name: h.name,
        relation: h.relation,
        age: h.age
      };
    });

    var arrivedSigns = getArrivedSignsForCountry(state, playerCountryId, settledAbs);
    var pendingCands = state.court.candidates.filter(function (c) {
      return c.countryId === playerCountryId && c.status === 'pending';
    }).length;
    var activeInvs = state.court.investigations.filter(function (inv) {
      return inv.countryId === playerCountryId && inv.status === 'active';
    }).length;

    // 列出目前可加封之本國非國都閒置節點（供選單使用）
    var heldMap = {};
    courtC.ministers.forEach(function (m) {
      if (m.status === 'active') {
        m.fiefNodeIds.forEach(function (nid) { heldMap[nid] = true; });
      }
    });
    var availableFiefNodes = Object.keys(state.nodeOwners || {}).filter(function (nid) {
      return state.nodeOwners[nid] === playerCountryId &&
        state.nodeTypes[nid] !== '都' &&
        !heldMap[nid];
    }).map(function (nid) {
      var nd = nodeById[nid];
      return { nodeId: nid, nodeName: nd ? nd.name : nid, type: state.nodeTypes[nid] || '邑' };
    });

    return {
      countryId: playerCountryId,
      ruler: {
        id: courtC.ruler.id,
        name: courtC.ruler.name,
        age: courtC.ruler.age,
        reignStartYear: courtC.ruler.reignStartYear,
        reignStartMonth: courtC.ruler.reignStartMonth,
        isMinor: Boolean(courtC.ruler.isMinor),
        isPuppet: Boolean(courtC.ruler.isPuppet),
        regentMinisterId: courtC.ruler.regentMinisterId || null,
        regentName: regentObj ? regentObj.name : null
      },
      heirs: heirsView,
      ministers: ministersView,
      arrivedSigns: arrivedSigns,
      availableFiefNodes: availableFiefNodes,
      pendingCandidatesCount: pendingCands,
      activeInvestigationsCount: activeInvs
    };
  }

  function buildReportsView(state, playerCountryId, options) {
    if (!state || !state.court) { return []; }
    var opts = options || {};
    var settledAbs = state.lastSettled ? state.lastSettled.absMonth : state.absMonth;
    var courtC = state.court.countries ? state.court.countries[playerCountryId] : null;
    var titleMap = {};
    if (courtC && Array.isArray(courtC.ministers)) {
      courtC.ministers.forEach(function (m) { titleMap[m.id] = m.title || '大夫'; });
    }
    var list = state.court.reports.filter(function (r) {
      if (r.countryId !== playerCountryId) { return false; }
      if (!r.shownToPlayer && r.verifyStatus === 'unverified') { return false; }
      if (r.reportedAbsMonth > settledAbs) { return false; }
      if (opts.ministerId && r.ministerId !== opts.ministerId) { return false; }
      if (opts.verifyStatus && r.verifyStatus !== opts.verifyStatus) { return false; }
      return true;
    }).map(function (r) {
      var mTitle = titleMap[r.ministerId] || '大夫';
      var rawSum = r.shownToPlayer ? r.summary : (r.ministerName + '先前未呈報此案。');
      return {
        reportId: r.reportId,
        ministerId: r.ministerId,
        ministerName: r.ministerName,
        ministerTitle: mTitle,
        source: Game.Turn.DEFAULT_CONST.INTEL_SOURCES.MINISTER_REPORT,
        asOf: { year: r.asOf.year, month: r.asOf.month },
        reportedAt: { year: r.reportedAt.year, month: r.reportedAt.month },
        eventType: r.eventType,
        targetCountryId: r.targetCountryId,
        targetCountryName: r.targetCountryName,
        claimedLevelLabel: r.claimedLevelLabel,
        summary: rawSum,
        dialogueLine: mTitle + r.ministerName + '奏曰：「' + rawSum + '」',
        verifyStatus: r.verifyStatus,
        verifyNote: r.verifyNote
      };
    });
    list.reverse();
    if (typeof opts.limit === 'number' && opts.limit > 0) {
      list = list.slice(0, opts.limit);
    }
    return list;
  }

  function buildAdvicesView(state, playerCountryId, options, CT) {
    if (!state || !state.court) { return []; }
    var opts = options || {};
    var courtC = state.court.countries[playerCountryId];
    var minMap = {};
    if (courtC) {
      courtC.ministers.forEach(function (m) { minMap[m.id] = m; });
    }
    var list = state.court.advices.filter(function (a) {
      if (a.countryId !== playerCountryId) { return false; }
      if (opts.category && a.category !== opts.category) { return false; }
      if (opts.ministerId && a.ministerId !== opts.ministerId) { return false; }
      return true;
    }).map(function (a) {
      var advMin = minMap[a.ministerId];
      var closeContacts = [];
      if (advMin && Game.Exp4ap && Game.Exp4ap._rel) {
        closeContacts = Game.Exp4ap._rel.getPerceivedCourtEdgesForMinister(state, playerCountryId, advMin.id).map(function (e) {
          var gTxt = e.kind === 'rival' ? '不和' : (e.kind === 'ally' ? '親近' : '同宗');
          return {
            ministerId: e.peerId,
            ministerName: e.peerName,
            relationGrade: e.confidence === 'confirmed' ? gTxt : ('傳' + gTxt)
          };
        });
      }
      var mTitle = advMin ? (advMin.title || '大夫') : '大夫';
      return {
        adviceId: a.adviceId,
        ministerId: a.ministerId,
        ministerName: a.ministerName,
        ministerTitle: mTitle,
        ministerRecord: advMin ? {
          correct: advMin.reportStats.correct,
          wrong: advMin.reportStats.wrong,
          unverified: advMin.reportStats.unverified
        } : { correct: 0, wrong: 0, unverified: 0 },
        closeContacts: closeContacts,
        category: a.category,
        asOf: { year: a.year, month: a.month },
        summary: a.summary,
        dialogueLine: mTitle + a.ministerName + '奏曰：「' + a.summary + '」',
        apparentBeneficiaryText: a.apparentBeneficiaryText
      };
    });
    list.reverse();
    if (typeof opts.limit === 'number' && opts.limit > 0) {
      list = list.slice(0, opts.limit);
    }
    return list;
  }

  function buildCandidatesView(state, playerCountryId) {
    if (!state || !state.court) {
      return { talentPool: [], selfRecommended: [] };
    }
    var mapCand = function (c) {
      return {
        candidateId: c.candidateId,
        sourceKind: c.sourceKind,
        name: c.name,
        clanName: c.clanName,
        age: c.age,
        publicResume: c.publicResume
      };
    };
    var pending = state.court.candidates.filter(function (c) {
      return c.countryId === playerCountryId && c.status === 'pending';
    });
    return {
      talentPool: pending.filter(function (c) { return c.sourceKind === 'talent_pool'; }).map(mapCand),
      selfRecommended: pending.filter(function (c) { return c.sourceKind === 'self_recommended'; }).map(mapCand)
    };
  }

  function buildInvestigationsView(state, playerCountryId) {
    if (!state || !state.court) {
      return { active: [], completed: [] };
    }
    var own = state.court.investigations.filter(function (inv) { return inv.countryId === playerCountryId; });
    return {
      active: own.filter(function (x) { return x.status === 'active'; }).map(function (x) {
        return {
          invId: x.invId,
          targetMinisterId: x.targetMinisterId,
          targetName: x.targetName,
          investigatorMinisterId: x.investigatorMinisterId,
          investigatorName: x.investigatorName,
          monthsRemaining: Math.max(0, x.completeAbsMonth - state.absMonth)
        };
      }),
      completed: own.filter(function (x) { return x.status === 'completed'; }).map(function (x) {
        return {
          invId: x.invId,
          targetMinisterId: x.targetMinisterId,
          targetName: x.targetName,
          investigatorMinisterId: x.investigatorMinisterId,
          investigatorName: x.investigatorName,
          completedAt: x.completedAt,
          conclusion: x.conclusion
        };
      }).reverse()
    };
  }

  function buildDynamicMapView(world, state) {
    return Game.Court._mapView.buildDynamicMapView(world, state);
  }

  function buildPerceivedMapView(world, state, playerCountryId) {
    return Game.Court._mapView.buildPerceivedMapView(world, state, playerCountryId);
  }

  Game.Court._view = {
    gradeFromThresholds: gradeFromThresholds,
    buildMinisterPublicView: buildMinisterPublicView,
    buildCourtView: buildCourtView,
    buildReportsView: buildReportsView,
    buildAdvicesView: buildAdvicesView,
    buildCandidatesView: buildCandidatesView,
    buildInvestigationsView: buildInvestigationsView,
    buildDynamicMapView: buildDynamicMapView,
    buildPerceivedMapView: buildPerceivedMapView
  };
})(window.Game);
