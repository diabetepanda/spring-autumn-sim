/**
 * logic/session_turn.js
 * 從 session.js 拆出：單月原子推進與快轉的純輔助函式（不持有閉包狀態、不接觸 DOM）。
 * 原子性（D-011）：stepOneMonth 內部做增量驗證；寫入存檔前一律再做 full 驗證，兩者皆通過才單次寫檔。
 */
(function (Game) {
  'use strict';

  function failResult(code, message) {
    return { ok: false, code: code, message: message, nextState: null, arrivedIntel: [], stopReasons: [], saveInfo: null };
  }

  /**
   * 以 ctx（world, worldHash, playerCountryId, dynState, travelCache, faultHook）推進一個月並寫檔。
   * 成功回傳 nextState 與 saveInfo，由呼叫端（session.js）負責套用到閉包狀態。
   */
  function runMonthAtomic(ctx, isFastForward, consecutiveMonths) {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    if (ctx.dynState.war && ctx.dynState.war.playerFallen) {
      return failResult('PLAYER_FALLEN', '社稷傾覆（流亡與復國轉折將於第六階段實作），只能檢視或重開。');
    }
    var stepRes;
    try {
      stepRes = Game.Turn.stepOneMonth(ctx.world, ctx.dynState, ctx.playerCountryId, B, T, {
        travelCache: ctx.travelCache,
        isFastForward: Boolean(isFastForward),
        consecutiveMonths: consecutiveMonths || 1,
        afterStepMutator: ctx.faultHook
      });
    } catch (err) {
      return failResult('TURN_EXCEPTION', '回合結算發生例外：' + (err && err.message ? err.message : '未知錯誤'));
    }
    if (!stepRes.ok) { return failResult(stepRes.code, stepRes.message); }

    // 寫檔前一律 full 驗證（裁定 11）
    var full = Game.Turn.validateDynamicState(stepRes.nextState, ctx.world, B, T);
    if (!full.ok) {
      return failResult('TURN_VALIDATION_FAILED', '寫檔前完整驗證失敗：' + full.errors.join('；'));
    }
    var payload = Game.Turn._sessionHelpers.buildSavePayload(ctx.world, ctx.worldHash, ctx.playerCountryId, stepRes.nextState);
    var saveResult = Game.Storage.saveState(payload);
    if (!saveResult.ok) { return failResult(saveResult.code, saveResult.message); }

    return {
      ok: true, code: 'OK', message: stepRes.message,
      nextState: stepRes.nextState,
      arrivedIntel: stepRes.arrivedIntel,
      stopReasons: stepRes.stopReasons,
      saveInfo: {
        checksum: saveResult.checksum, schemaVersion: saveResult.schemaVersion,
        sizeBytes: saveResult.sizeBytes, sizeWarning: saveResult.sizeWarning
      }
    };
  }

  function runFastForward(stepFn, getTurnViewFn, getSaveInfoFn) {
    var T = Game.Turn.DEFAULT_CONST;
    var monthsAdvanced = 0;
    var allArrived = [];
    var finalReasons = [];
    while (monthsAdvanced < T.FAST_FORWARD_MAX_MONTHS) {
      var res = stepFn(true, monthsAdvanced + 1);
      if (!res.ok) {
        return {
          ok: false, code: res.code, message: res.message, monthsAdvanced: monthsAdvanced,
          arrivedIntel: Game.Serialize.deepClone(allArrived), stopReasons: Game.Serialize.deepClone(finalReasons),
          turnState: getTurnViewFn(), saveInfo: getSaveInfoFn()
        };
      }
      monthsAdvanced += 1;
      allArrived = allArrived.concat(res.arrivedIntel);
      finalReasons = res.stopReasons;
      if (finalReasons.length > 0) { break; }
    }
    return {
      ok: true, code: 'OK', message: '已快轉推進 ' + monthsAdvanced + ' 個月。', monthsAdvanced: monthsAdvanced,
      arrivedIntel: Game.Serialize.deepClone(allArrived), stopReasons: Game.Serialize.deepClone(finalReasons),
      turnState: getTurnViewFn(), saveInfo: getSaveInfoFn()
    };
  }

  Game.Turn._sessionTurn = { runMonthAtomic: runMonthAtomic, runFastForward: runFastForward };
})(window.Game);
