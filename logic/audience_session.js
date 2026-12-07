/**
 * logic/audience_session.js
 * D-038 上朝原子執行包裝（供 session_court.js 委派）與 4A++ 狀態驗證（零 DOM、全深拷貝、零真相外洩）。
 */
(function (Game) {
  'use strict';

  function clone(v) { return Game.Serialize.deepClone(v); }

  function validate4appState(state, world, errors) {
    if (!state || !state.audience) { return; }
    var aud = state.audience;
    if (aud.current && Array.isArray(aud.current.items)) {
      if (aud.current.approvedCount > aud.current.maxApprove) {
        errors.push('朝會准奏數超過上限');
      }
    }
  }

  function runAtomic(ctx, cmd) {
    if (!ctx.world || !ctx.playerCountryId || !ctx.dynState) {
      return { ok: false, code: 'NOT_STARTED', message: '尚未開局，無法上朝。', nextState: null, saveInfo: null, receipt: null };
    }
    if (ctx.dynState.war && ctx.dynState.war.playerFallen) {
      return { ok: false, code: 'PLAYER_FALLEN', message: '社稷傾覆，無法上朝。', nextState: null, saveInfo: null, receipt: null };
    }
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var candidate = clone(ctx.dynState);
    var Aud = Game.Exp4app._audience;
    var res;

    if (cmd.type === 'AUDIENCE_OPEN') {
      res = Aud.openAudience(ctx.world, candidate, ctx.playerCountryId, B, T, W, CT, EC);
    } else if (cmd.type === 'AUDIENCE_DECIDE') {
      res = Aud.decideAudienceItem(ctx.world, candidate, ctx.playerCountryId, cmd.itemId, cmd.decision, B, T, W, CT, EC);
    } else if (cmd.type === 'AUDIENCE_CLOSE') {
      res = Aud.closeAudience(candidate, ctx.playerCountryId, CT);
    } else {
      return { ok: false, code: 'UNKNOWN_AUDIENCE_CMD', message: '不支援的朝會命令。', nextState: null, saveInfo: null, receipt: null };
    }

    if (!res.ok) {
      return { ok: false, code: res.code, message: res.message, nextState: null, saveInfo: null, receipt: null };
    }
    if (typeof ctx.faultHook === 'function') { ctx.faultHook(candidate); }
    var vRes = Game.Turn.validateDynamicState(candidate, ctx.world, B, T);
    if (!vRes.ok) {
      return { ok: false, code: 'AUD_VALIDATION_FAILED', message: '朝會後狀態驗證失敗：' + vRes.errors.join('；'), nextState: null, saveInfo: null, receipt: null };
    }
    var payload = Game.Turn._sessionHelpers.buildSavePayload(ctx.world, ctx.worldHash, ctx.playerCountryId, candidate);
    var saveRes = Game.Storage.saveState(payload);
    if (!saveRes.ok) {
      return { ok: false, code: saveRes.code, message: saveRes.message, nextState: null, saveInfo: null, receipt: null };
    }
    return {
      ok: true, code: res.code || 'OK', message: res.message, nextState: candidate,
      receipt: res.receipt ? clone(res.receipt) : null,
      saveInfo: { checksum: saveRes.checksum, schemaVersion: saveRes.schemaVersion, sizeBytes: saveRes.sizeBytes, sizeWarning: saveRes.sizeWarning }
    };
  }

  Game.Exp4app._audienceSession = {
    runAtomic: runAtomic,
    validate4appState: validate4appState
  };
})(window.Game);
