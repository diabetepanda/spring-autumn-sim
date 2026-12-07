/**
 * logic/session_state.js
 * Game.Session 專用之 4A 與 D-034 公開查詢、命令預覽與原子執行輔助（從 session.js 拆出以保單檔 ≤ 400 行）。
 * 所有寫檔前皆經 full validateDynamicState（裁定 11），失敗完全回滾；所有回傳深拷貝、零真相外洩。
 */
(function (Game) {
  'use strict';

  function clone(v) { return Game.Serialize.deepClone(v); }

  function getDashboardView(world, cid, dynState) {
    if (!world || !cid || !dynState || !dynState.war) { return null; }
    return clone(Game.War._view.buildDashboardView(world, dynState, cid, Game.War.DEFAULT_CONST, Game.Court.DEFAULT_CONST));
  }

  function getCityListView(world, cid, dynState) {
    if (!world || !cid || !dynState || !dynState.war) { return []; }
    return clone(Game.War._view.buildCityListView(world, dynState, cid, Game.War.DEFAULT_CONST));
  }

  function getNodeInspectView(world, cid, dynState, nodeId) {
    if (!world || !cid || !dynState || !dynState.war) { return null; }
    var view = Game.War._view.buildNodeInspectView(world, dynState, cid, nodeId, Game.War.DEFAULT_CONST);
    if (view && !view.isOwn) {
      var intel = (dynState.perception && dynState.perception.nodeIntel) ? (dynState.perception.nodeIntel[nodeId] || null) : null;
      if (intel && typeof intel.gEst === 'number') {
        var fmtG = String(Math.round(intel.gEst)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        view.hasNodeIntel = true;
        view.garrisonEst = intel.gEst;
        view.intelYear = intel.year;
        view.intelMonth = intel.month;
        view.fortGrade = intel.fortGrade || '城垣尚完';
        view.garrisonIntelText = '守軍約 ' + fmtG + '（第 ' + intel.year + ' 年 ' + intel.month + ' 月情報，' + view.fortGrade + '）';
      } else {
        view.hasNodeIntel = false;
        view.garrisonEst = null;
        view.intelYear = null;
        view.intelMonth = null;
        view.fortGrade = '不詳';
        view.garrisonIntelText = '不詳';
      }
    }
    return clone(view);
  }

  function getStateOpsView(world, cid, dynState) {
    if (!world || !cid || !dynState || !dynState.war) { return null; }
    var view = Game.War._view.buildStateOpsView(world, dynState, cid, Game.Balance.DEFAULT_CONST, Game.Turn.DEFAULT_CONST, Game.War.DEFAULT_CONST);
    if (view && Game.Exp4app && Game.Exp4app._dipCards) {
      view.diplomacyCards = Game.Exp4app._dipCards.buildDiplomacyCardsView(
        world, dynState, cid, Game.Balance.DEFAULT_CONST, Game.Turn.DEFAULT_CONST, Game.War.DEFAULT_CONST, Game.Exp4app.DEFAULT_CONST
      );
    }
    return clone(view);
  }

  function getMarchRoutes(world, cid, dynState, targetNodeId, originNodeId) {
    if (!world || !cid || !dynState || !targetNodeId) { return []; }
    var origin = (originNodeId && dynState.nodeOwners[originNodeId] === cid) ? originNodeId : Game.War._util.capitalOf(dynState, cid);
    if (!origin) { return []; }
    return clone(Game.War._routes.routeOptions(world, origin, targetNodeId, dynState.month, Game.Balance.DEFAULT_CONST, Game.Turn.DEFAULT_CONST, Game.War.DEFAULT_CONST));
  }

  function previewCommand(world, cid, dynState, scope, cmd) {
    if (!world || !cid || !dynState) { return { ok: false, code: 'NOT_STARTED', message: '尚未開局。', changes: [], risks: [], effectMonths: 0 }; }
    if (scope === 'assault_advice' && Game.Exp4app && Game.Exp4app._assault) {
      var a = cmd || {};
      return clone(Game.Exp4app._assault.buildAssaultAdvice(world, dynState, cid, a.targetNodeId, a.dispatchCount, a.generalMinisterId, a.routeIndex));
    }
    if (scope === 'assault_popup' && Game.Exp4app && Game.Exp4app._assault) {
      return clone(Game.Exp4app._assault.buildNodeAssaultPopup(world, dynState, cid, cmd && cmd.nodeId));
    }
    if (scope === 'assault_estimate' && Game.Exp4app && Game.Exp4app._assault) {
      return clone(Game.Exp4app._assault.estimateAssault(world, dynState, cid, cmd || {}));
    }
    if (dynState.war && dynState.war.playerFallen) {
      return { ok: false, code: 'PLAYER_FALLEN', message: '社稷傾覆，無法下令。', changes: [], risks: [], effectMonths: 0 };
    }
    if (scope === 'court') {
      return clone(Game.War._preview.previewCourtCommand(world, dynState, cid, cmd, Game.Court.DEFAULT_CONST));
    }
    var pr = Game.War._preview.previewStateCommand(world, dynState, cid, cmd, Game.Balance.DEFAULT_CONST, Game.Turn.DEFAULT_CONST, Game.War.DEFAULT_CONST);
    if (cmd && cmd.type === 'RECOGNIZE_REBEL' && Game.Exp4app && Game.Exp4app._dipCards && Game.Exp4app._dipCards.enrichRecognizePreview) {
      pr = Game.Exp4app._dipCards.enrichRecognizePreview(pr, world, dynState, cid, cmd.targetCountryId, Game.Exp4app.DEFAULT_CONST);
    }
    return clone(pr);
  }

  /** 原子執行 4A 內政／軍事／外交命令：於複本套用 → full 驗證 → 單次寫檔 → 回傳 D-034 回執 */
  function runStateCommandAtomic(ctx, cmd) {
    if (!ctx.world || !ctx.playerCountryId || !ctx.dynState || !ctx.dynState.war) {
      return { ok: false, code: 'NOT_STARTED', message: '尚未選國開局，無法下達政令。', nextState: null, saveInfo: null, receipt: null };
    }
    if (ctx.dynState.war.playerFallen) {
      return { ok: false, code: 'PLAYER_FALLEN', message: '社稷傾覆（流亡與復國轉折將於第六階段實作），只能檢視或重開。', nextState: null, saveInfo: null, receipt: null };
    }
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var candidate = clone(ctx.dynState);
    var cid = ctx.playerCountryId;
    var msg;

    try {
      var ev;
      if (['CONSCRIPT', 'DISBAND', 'TAX', 'RELIEF', 'ENCOURAGE_FARM', 'FORTIFY'].indexOf(cmd.type) !== -1) {
        ev = Game.War._domestic.evalDomestic(ctx.world, candidate, cid, cmd, B, T, W);
        if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, nextState: null, saveInfo: null, receipt: null }; }
        msg = ev.apply();
      } else if (['DISPATCH_ARMY', 'RECALL_ARMY', 'GARRISON_ARMY'].indexOf(cmd.type) !== -1) {
        ev = Game.War._armies.evalMilitary(ctx.world, candidate, cid, cmd, B, T, W);
        if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, nextState: null, saveInfo: null, receipt: null }; }
        msg = ev.apply();
      } else {
        ev = Game.Diplomacy.evalDiplomacy(ctx.world, candidate, cid, cmd, B, T, W);
        if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, nextState: null, saveInfo: null, receipt: null }; }
        var seqRef = { value: candidate.nextEventSeq };
        var cmdEvents = [];
        var dipCtx = {
          world: ctx.world, state: candidate, playerCountryId: cid,
          settledYear: candidate.year, settledMonth: candidate.month, settledAbsMonth: candidate.absMonth,
          travelCache: ctx.travelCache || Game.Turn._calendar.buildPlayerTravelCache(ctx.world, cid, B),
          seqRef: seqRef, rootRng: Game.RNG.createRng(ctx.world.meta.actualSeed), B: B, T: T, events: cmdEvents
        };
        msg = ev.apply(dipCtx);
        candidate.nextEventSeq = seqRef.value;
        cmdEvents.forEach(function (e) { candidate.truthEvents.push(e); });
        if (Game.Exp4app && Game.Exp4app._dipCards) {
          Game.Exp4app._dipCards.syncPlayerDiplomacyEdge(candidate, cid, cmd, msg, ctx.world);
        }
      }
    } catch (err) {
      return { ok: false, code: 'CMD_EXCEPTION', message: '執行政令發生例外：' + (err && err.message ? err.message : '未知錯誤'), nextState: null, saveInfo: null, receipt: null };
    }

    if (typeof ctx.faultHook === 'function') { ctx.faultHook(candidate); }

    // 寫檔前 full 驗證（裁定 11）
    var vRes = Game.Turn.validateDynamicState(candidate, ctx.world, B, T);
    if (!vRes.ok) {
      return { ok: false, code: 'CMD_VALIDATION_FAILED', message: '狀態驗證失敗：' + vRes.errors.join('；'), nextState: null, saveInfo: null, receipt: null };
    }
    var payload = Game.Turn._sessionHelpers.buildSavePayload(ctx.world, ctx.worldHash, cid, candidate);
    var saveRes = Game.Storage.saveState(payload);
    if (!saveRes.ok) {
      return { ok: false, code: saveRes.code, message: saveRes.message, nextState: null, saveInfo: null, receipt: null };
    }
    var receipt = Game.War._preview.buildReceipt(ctx.dynState, candidate, cid, cmd, msg);
    return {
      ok: true, code: 'OK', message: msg, nextState: candidate, receipt: clone(receipt),
      saveInfo: { checksum: saveRes.checksum, schemaVersion: saveRes.schemaVersion, sizeBytes: saveRes.sizeBytes, sizeWarning: saveRes.sizeWarning }
    };
  }

  Game.War._sessionState = {
    getDashboardView: getDashboardView,
    getCityListView: getCityListView,
    getNodeInspectView: getNodeInspectView,
    getStateOpsView: getStateOpsView,
    getMarchRoutes: getMarchRoutes,
    previewCommand: previewCommand,
    runStateCommandAtomic: runStateCommandAtomic
  };
})(window.Game);
