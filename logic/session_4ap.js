/**
 * logic/session_4ap.js
 * Game.Session 專用之 4A+ 查詢與奏章原子批閱輔助（零 DOM、全深拷貝、零真相鍵外洩）。
 * 亦提供 4A+ 動態狀態驗證（validate4apState）與舊 4A 存檔決定性補齊（ensure4apState）。
 */
(function (Game) {
  'use strict';

  function clone(v) { return Game.Serialize.deepClone(v); }

  function ensure4apState(world, state, playerCountryId) {
    if (!state) { return; }
    if (Game.Exp4ap._memEngine) { Game.Exp4ap._memEngine.ensureMemorialsState(state); }
    if (Game.Exp4app && Game.Exp4app._audience) { Game.Exp4app._audience.ensureAudienceState(state); }
    if (Game.Exp4ap._cards) { Game.Exp4ap._cards.ensureMinisterPublicMeta(state); }
    if (Game.Exp4ap._rel && world && playerCountryId) {
      Game.Exp4ap._rel.initPerceptionRelations(world, state, playerCountryId);
    }
    if (Game.Exp4app && Game.Exp4app._assaultIntel && world && playerCountryId) {
      Game.Exp4app._assaultIntel.ensureNodeIntel(world, state, playerCountryId);
    }
    if (Game.War && Game.War._armyRecall && world && playerCountryId) {
      Game.War._armyRecall.repairStuckArmiesOnLoad(
        world, state, playerCountryId, Game.Balance.DEFAULT_CONST, Game.Turn.DEFAULT_CONST, Game.War.DEFAULT_CONST
      );
    }
    if (Game.War && Game.War._scoutWarning) {
      Game.War._scoutWarning.ensureScoutState(state);
    }
    if (Game.Exp4b15c && Game.Exp4b15c._peace) {
      Game.Exp4b15c._peace.ensurePeaceState(state);
    }
    if (Game.Exp4b15c && Game.Exp4b15c._warLoot) {
      Game.Exp4b15c._warLoot.ensureWarLootState(state);
    }
    if (Game.Coalition && Game.Coalition._engine) {
      Game.Coalition._engine.ensureCoalitionState(state);
    }
    if (Game.Pressure && Game.Pressure._engine) {
      Game.Pressure._engine.ensurePressureState(state);
    }
    if (Game.Negotiation && Game.Negotiation._engine) {
      Game.Negotiation._engine.ensureNegotiationState(state);
    }
    if (Game.Summit && Game.Summit._engine) {
      Game.Summit._engine.ensureSummitState(state);
    }
    if (Game.CourtDebate && Game.CourtDebate._engine) {
      Game.CourtDebate._engine.ensureDebateState(state);
    }
  }

  function validate4apState(state, world, errors) {
    var EC = Game.Exp4ap && Game.Exp4ap.DEFAULT_CONST ? Game.Exp4ap.DEFAULT_CONST : null;
    if (!EC) { return; }
    if (state.perception && Game.Turn._validate && Game.Turn._validate.scanCourtKeys(state.perception, EC.MEMORIAL_TRUTH_ONLY_KEYS)) {
      errors.push('玩家認知物件含 4A+ 真相專屬鍵');
    }
    if (state.perception && Game.Turn._validate && Game.Pressure && Game.Pressure.DEFAULT_CONST &&
        Game.Turn._validate.scanCourtKeys(state.perception, Game.Pressure.DEFAULT_CONST.PRESSURE_TRUTH_ONLY_KEYS)) {
      errors.push('玩家認知物件含 4B-4 真相專屬鍵');
    }
    if (state.perception && Game.Turn._validate && Game.Summit && Game.Summit.DEFAULT_CONST &&
        Game.Turn._validate.scanCourtKeys(state.perception, Game.Summit.DEFAULT_CONST.SUMMIT_TRUTH_ONLY_KEYS)) {
      errors.push('玩家認知物件含 4B-5 會盟真相專屬鍵');
    }
    if (state.perception && Game.Turn._validate && Game.CourtDebate && Game.CourtDebate.DEFAULT_CONST &&
        Game.Turn._validate.scanCourtKeys(state.perception, Game.CourtDebate.DEFAULT_CONST.DEBATE_TRUTH_ONLY_KEYS)) {
      errors.push('玩家認知物件含 4B-5 廷議真相專屬鍵');
    }
    if (state.memorials && Array.isArray(state.memorials.active)) {
      var i;
      for (i = 0; i < state.memorials.active.length; i += 1) {
        var m = state.memorials.active[i];
        if (!m || !m.id || !m.templateId || !m.title) {
          errors.push('待批奏章 #' + i + ' 結構不完整');
        }
      }
    }
    if (Game.Exp4app && Game.Exp4app._audienceSession) {
      Game.Exp4app._audienceSession.validate4appState(state, world, errors);
    }
  }

  function getMonthlyHighlights(world, cid, dynState) {
    if (!world || !cid || !dynState) { return { top3: [], collapsed: [], totalCount: 0 }; }
    return clone(Game.Exp4ap._events.collectPlayerHighlightsView(world, dynState, cid, Game.Exp4ap.DEFAULT_CONST));
  }

  function getCourtCardsView(world, cid, dynState) {
    if (!world || !cid || !dynState) { return null; }
    var view = Game.Exp4ap._cards.buildCourtCardsView(world, dynState, cid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST);
    if (view && Game.Clarity && Game.Clarity.buildCourtSituation) {
      view.situation = Game.Clarity.buildCourtSituation(world, dynState, cid, view);
    }
    return clone(view);
  }

  function getCourtGraphView(world, cid, dynState) {
    if (!world || !cid || !dynState) { return null; }
    var g = Game.Exp4ap._rel.buildCourtGraphData(world, dynState, cid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST);
    if (g && Game.Exp4app && Game.Exp4app._relCols) {
      g.columnsView = Game.Exp4app._relCols.buildCourtColumnsView(world, dynState, cid, Game.Court.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST, Game.Exp4app.DEFAULT_CONST);
    }
    return clone(g);
  }

  function getDiplomacyGraphView(world, cid, dynState) {
    if (!world || !cid || !dynState) { return null; }
    var g = Game.Exp4ap._rel.buildDiplomacyGraphData(world, dynState, cid);
    if (g && Game.Exp4app && Game.Exp4app._relCols) {
      g.columnsView = Game.Exp4app._relCols.buildDiplomacyColumnsView(world, dynState, cid, Game.Exp4app.DEFAULT_CONST);
    }
    return clone(g);
  }

  function buildMemorialsViewData(world, state, cid, B, W, EC) {
    var mem = Game.Exp4ap._memEngine.ensureMemorialsState(state);
    var active = mem.active.map(function (a) {
      var tpl = Game.Exp4ap._memEngine.findTemplateById(a.templateId);
      var opts = tpl ? tpl.options.map(function (o) {
        var pr = Game.Exp4ap._memResolve.previewMemorialOption(world, state, cid, a.id, o.id, B, W);
        return { id: o.id, label: o.label, ok: pr.ok, reason: pr.ok ? '' : pr.message, preview: pr };
      }) : [];
      return {
        id: a.id, templateId: a.templateId, category: a.category,
        categoryLabel: EC.MEMORIAL_CATEGORY_LABELS[a.category] || a.category,
        title: a.title, summary: a.summary,
        proposerId: a.proposerId, proposerName: a.proposerName, proposerTitle: a.proposerTitle,
        opponentId: a.opponentId, opponentName: a.opponentName, opponentTitle: a.opponentTitle,
        createdYear: a.createdYear, createdMonth: a.createdMonth,
        remainingMonths: Math.max(1, a.deadlineAbsMonth - state.absMonth),
        options: opts
      };
    });
    var history = mem.history.slice(-10).reverse().map(function (h) {
      return { id: h.id, category: h.category, title: h.title, status: h.status, chosenLabel: h.chosenLabel || '逾期未批' };
    });
    var audience = (Game.Exp4app && Game.Exp4app._audience)
      ? Game.Exp4app._audience.buildAudienceView(world, state, cid, B, W, EC)
      : null;
    return { active: active, history: history, audience: audience };
  }

  function getMemorialsView(world, cid, dynState) {
    if (!world || !cid || !dynState) { return { active: [], history: [], audience: null }; }
    return clone(buildMemorialsViewData(
      world, dynState, cid, Game.Balance.DEFAULT_CONST, Game.War.DEFAULT_CONST, Game.Exp4ap.DEFAULT_CONST
    ));
  }

  function previewMemorialOption(world, cid, dynState, memorialId, optionId) {
    if (!world || !cid || !dynState) {
      return { ok: false, code: 'NOT_STARTED', message: '尚未開局。', changes: [], risks: [], effectMonths: 0 };
    }
    if (typeof memorialId === 'string' && memorialId.indexOf('AUD_') === 0 && Game.Exp4app && Game.Exp4app._audience) {
      return clone(Game.Exp4app._audience.previewAudienceItem(
        world, dynState, cid, memorialId, optionId, Game.Balance.DEFAULT_CONST, Game.War.DEFAULT_CONST
      ));
    }
    return clone(Game.Exp4ap._memResolve.previewMemorialOption(
      world, dynState, cid, memorialId, optionId, Game.Balance.DEFAULT_CONST, Game.War.DEFAULT_CONST
    ));
  }

  function resolveMemorialAtomic(ctx, memorialId, optionId) {
    if (!ctx.world || !ctx.playerCountryId || !ctx.dynState) {
      return { ok: false, code: 'NOT_STARTED', message: '尚未開局，無法批閱奏章。', nextState: null, saveInfo: null, receipt: null };
    }
    if (ctx.dynState.war && ctx.dynState.war.playerFallen) {
      return { ok: false, code: 'PLAYER_FALLEN', message: '社稷傾覆，無法批閱奏章。', nextState: null, saveInfo: null, receipt: null };
    }
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var candidate = clone(ctx.dynState);
    var res = Game.Exp4ap._memResolve.resolveMemorial(ctx.world, candidate, ctx.playerCountryId, memorialId, optionId, B, T, W, CT, EC);
    if (!res.ok) {
      return { ok: false, code: res.code, message: res.message, nextState: null, saveInfo: null, receipt: null };
    }
    if (typeof ctx.faultHook === 'function') { ctx.faultHook(candidate); }
    var vRes = Game.Turn.validateDynamicState(candidate, ctx.world, B, T);
    if (!vRes.ok) {
      return { ok: false, code: 'MEM_VALIDATION_FAILED', message: '批閱後狀態驗證失敗：' + vRes.errors.join('；'), nextState: null, saveInfo: null, receipt: null };
    }
    var payload = Game.Turn._sessionHelpers.buildSavePayload(ctx.world, ctx.worldHash, ctx.playerCountryId, candidate);
    var saveRes = Game.Storage.saveState(payload);
    if (!saveRes.ok) {
      return { ok: false, code: saveRes.code, message: saveRes.message, nextState: null, saveInfo: null, receipt: null };
    }
    return {
      ok: true, code: 'OK', message: res.message, nextState: candidate, receipt: clone(res.receipt),
      saveInfo: { checksum: saveRes.checksum, schemaVersion: saveRes.schemaVersion, sizeBytes: saveRes.sizeBytes, sizeWarning: saveRes.sizeWarning }
    };
  }

  Game.Exp4ap._session = {
    ensure4apState: ensure4apState,
    validate4apState: validate4apState,
    buildMemorialsViewData: buildMemorialsViewData,
    getMonthlyHighlights: getMonthlyHighlights,
    getCourtCardsView: getCourtCardsView,
    getCourtGraphView: getCourtGraphView,
    getDiplomacyGraphView: getDiplomacyGraphView,
    getMemorialsView: getMemorialsView,
    previewMemorialOption: previewMemorialOption,
    resolveMemorialAtomic: resolveMemorialAtomic
  };
})(window.Game);
