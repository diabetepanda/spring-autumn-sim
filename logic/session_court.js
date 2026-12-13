/**
 * logic/session_court.js
 * Game.Session 專用之第三階段朝廷公開檢視與命令原子執行輔助（從 session.js 拆出以保單檔 <= 400 行）。
 * 不持有任何閉包狀態，不接觸 DOM，所有回傳一律深拷貝且絕不外洩真相。
 */
(function (Game) {
  'use strict';

  function clone(val) {
    return Game.Serialize.deepClone(val);
  }

  function getCourtView(world, playerCountryId, dynState) {
    if (!world || !playerCountryId || !dynState) { return null; }
    return clone(Game.Court._view.buildCourtView(world, dynState, playerCountryId, Game.Court.DEFAULT_CONST));
  }

  function getMinisterDetail(world, playerCountryId, dynState, ministerId) {
    var cv = getCourtView(world, playerCountryId, dynState);
    if (!cv) { return null; }
    var m = cv.ministers.filter(function (x) { return x.id === ministerId; })[0];
    if (!m) { return null; }
    return clone({
      minister: m,
      reports: Game.Court._view.buildReportsView(dynState, playerCountryId, { ministerId: ministerId, limit: 20 }),
      advices: Game.Court._view.buildAdvicesView(dynState, playerCountryId, { ministerId: ministerId, limit: 20 }, Game.Court.DEFAULT_CONST)
    });
  }

  function getCourtReports(playerCountryId, dynState, options) {
    if (!playerCountryId || !dynState) { return []; }
    return clone(Game.Court._view.buildReportsView(dynState, playerCountryId, options));
  }

  function getCourtAdvices(playerCountryId, dynState, options) {
    if (!playerCountryId || !dynState) { return []; }
    return clone(Game.Court._view.buildAdvicesView(dynState, playerCountryId, options, Game.Court.DEFAULT_CONST));
  }

  function getCandidates(playerCountryId, dynState) {
    if (!playerCountryId || !dynState) { return { talentPool: [], selfRecommended: [] }; }
    return clone(Game.Court._view.buildCandidatesView(dynState, playerCountryId));
  }

  function getInvestigations(playerCountryId, dynState) {
    if (!playerCountryId || !dynState) { return { active: [], completed: [] }; }
    return clone(Game.Court._view.buildInvestigationsView(dynState, playerCountryId));
  }

  /**
   * 原子執行玩家朝廷命令：於複本上執行 → 通過 validateDynamicState → 單次寫檔；任一失敗完全回滾
   */
  function runCourtCommandAtomic(ctx, cmd) {
    if (cmd && typeof cmd.type === 'string' && cmd.type.indexOf('AUDIENCE_') === 0 &&
        Game.Exp4app && Game.Exp4app._audienceSession) {
      return Game.Exp4app._audienceSession.runAtomic(ctx, cmd);
    }
    if (!ctx.world || !ctx.playerCountryId || !ctx.dynState) {
      return {
        ok: false,
        code: 'NOT_STARTED',
        message: '尚未選國開局，無法下達朝廷命令。',
        nextState: null,
        saveInfo: null,
        receipt: null
      };
    }
    if (ctx.dynState.war && ctx.dynState.war.playerFallen) {
      return {
        ok: false,
        code: 'PLAYER_FALLEN',
        message: '社稷傾覆（流亡與復國轉折將於第六階段實作），只能檢視或重開。',
        nextState: null,
        saveInfo: null,
        receipt: null
      };
    }

    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var candidateState = clone(ctx.dynState);

    var execRes;
    try {
      execRes = Game.Court._commands.executePlayerCommand(candidateState, ctx.world, ctx.playerCountryId, cmd, CT);
    } catch (err) {
      return {
        ok: false,
        code: 'CMD_EXCEPTION',
        message: '執行朝廷命令發生例外：' + (err && err.message ? err.message : '未知錯誤'),
        nextState: null,
        saveInfo: null
      };
    }

    if (!execRes.ok) {
      return {
        ok: false,
        code: execRes.code,
        message: execRes.message,
        nextState: null,
        saveInfo: null
      };
    }

    if (typeof ctx.faultHook === 'function') {
      ctx.faultHook(candidateState);
    }

    var vRes = Game.Turn.validateDynamicState(candidateState, ctx.world, B, T);
    if (!vRes.ok) {
      return {
        ok: false,
        code: 'CMD_VALIDATION_FAILED',
        message: '朝廷狀態驗證失敗：' + vRes.errors.join('；'),
        nextState: null,
        saveInfo: null
      };
    }

    var payload = Game.Turn._sessionHelpers.buildSavePayload(ctx.world, ctx.worldHash, ctx.playerCountryId, candidateState);
    var saveRes = Game.Storage.saveState(payload);
    if (!saveRes.ok) {
      return {
        ok: false,
        code: saveRes.code,
        message: saveRes.message,
        nextState: null,
        saveInfo: null
      };
    }

    var receipt = Game.War && Game.War._preview
      ? clone(Game.War._preview.buildReceipt(ctx.dynState, candidateState, ctx.playerCountryId, cmd, execRes.message, ctx.world))
      : null;
    return {
      ok: true,
      code: 'OK',
      message: execRes.message,
      nextState: candidateState,
      receipt: receipt,
      saveInfo: {
        checksum: saveRes.checksum,
        schemaVersion: saveRes.schemaVersion,
        sizeBytes: saveRes.sizeBytes,
        sizeWarning: saveRes.sizeWarning
      }
    };
  }

  Game.Court._sessionCourt = {
    getCourtView: getCourtView,
    getMinisterDetail: getMinisterDetail,
    getCourtReports: getCourtReports,
    getCourtAdvices: getCourtAdvices,
    getCandidates: getCandidates,
    getInvestigations: getInvestigations,
    runCourtCommandAtomic: runCourtCommandAtomic
  };
})(window.Game);
