/**
 * logic/turn_validate.js
 * 回合原子性狀態驗證器（D-011）：
 * 確認無 NaN／非有限數、存量不為負、人口為正整數、事件結構完整、
 * 玩家認知無真相欄位外洩且不含尚未抵達之事件。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  function findNonFinitePath(val, path) {
    if (typeof val === 'number') {
      if (!isFinite(val)) {
        return path || 'root';
      }
      return null;
    }
    if (val === null || typeof val !== 'object') {
      return null;
    }
    var i;
    if (Array.isArray(val)) {
      for (i = 0; i < val.length; i += 1) {
        var arrBad = findNonFinitePath(val[i], path + '[' + i + ']');
        if (arrBad) {
          return arrBad;
        }
      }
      return null;
    }
    var keys = Object.keys(val);
    for (i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      var objBad = findNonFinitePath(val[k], path ? (path + '.' + k) : k);
      if (objBad) {
        return objBad;
      }
    }
    return null;
  }

  function collectSecretTokens(world) {
    var tokens = [];
    if (!world || !world.truth || !world.truth.countries) {
      return tokens;
    }
    var ids = Object.keys(world.truth.countries);
    var i;
    var j;
    for (i = 0; i < ids.length; i += 1) {
      var c = world.truth.countries[ids[i]];
      if (c && Array.isArray(c.secretTokens)) {
        for (j = 0; j < c.secretTokens.length; j += 1) {
          tokens.push(c.secretTokens[j]);
        }
      }
    }
    return tokens;
  }

  function isValidEventType(type, T) {
    var vals = Object.keys(T.EVENT_TYPES);
    var i;
    for (i = 0; i < vals.length; i += 1) {
      if (T.EVENT_TYPES[vals[i]] === type) {
        return true;
      }
    }
    return false;
  }

  function isValidTriggerType(type, T) {
    var vals = Object.keys(T.TRIGGER_TYPES);
    var i;
    for (i = 0; i < vals.length; i += 1) {
      if (T.TRIGGER_TYPES[vals[i]] === type) {
        return true;
      }
    }
    return false;
  }

  /**
   * 驗證整個動態狀態是否完整、合理且無真相外洩
   * opts.incremental：若為 true（僅供 stepOneMonth 內部加速），略過已驗證過之舊 truthEvents 與舊 intel 前綴，
   * 寫檔前與讀檔時一律呼叫 full（不傳 incremental，裁定 11）。
   * @returns {{ ok: boolean, errors: string[] }}
   */
  function validateDynamicState(state, world, B, T, opts) {
    var Cal = Game.Turn._calendar;
    var errors = [];
    var inc = opts && opts.incremental ? opts : null;

    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return { ok: false, errors: ['動態狀態必須為物件'] };
    }

    if (inc) {
      // 增量模式：僅對可變子樹與新增尾部檢查 NaN，略過不可變歷史前綴
      var checkKeys = Object.keys(state);
      var ck;
      for (ck = 0; ck < checkKeys.length; ck += 1) {
        var key = checkKeys[ck];
        if (key === 'truthEvents' || key === 'perception') { continue; }
        var subBad = findNonFinitePath(state[key], 'dynamicState.' + key);
        if (subBad) { errors.push('發現 NaN 或非有限數值：' + subBad); break; }
      }
    } else {
      var badNum = findNonFinitePath(state, 'dynamicState');
      if (badNum) {
        errors.push('發現 NaN 或非有限數值：' + badNum);
      }
    }

    if (typeof state.year !== 'number' || Math.floor(state.year) !== state.year || state.year < 1) {
      errors.push('年份無效：' + String(state.year));
    }
    if (typeof state.month !== 'number' || Math.floor(state.month) !== state.month ||
        state.month < 1 || state.month > B.MONTHS_PER_YEAR) {
      errors.push('月份無效：' + String(state.month));
    }
    if (errors.length === 0) {
      var expectedAbs = Cal.toAbsMonth(state.year, state.month, B);
      if (state.absMonth !== expectedAbs) {
        errors.push('absMonth 與年月不一致');
      }
      var expectedFlags = Cal.getMonthFlags(state.month, B, T);
      var mf = state.monthFlags;
      if (!mf || mf.season !== expectedFlags.season || mf.isWinter !== expectedFlags.isWinter ||
          mf.isRainy !== expectedFlags.isRainy || mf.isFarmBusy !== expectedFlags.isFarmBusy ||
          mf.isHarvest !== expectedFlags.isHarvest) {
        errors.push('monthFlags 與當前月份不符');
      }
    }

    if (typeof state.turnIndex !== 'number' || Math.floor(state.turnIndex) !== state.turnIndex || state.turnIndex < 0) {
      errors.push('turnIndex 無效');
    }

    // 驗證各主要國存糧與人口
    var majorIds = (world && world.truth && world.truth.countries) ? Object.keys(world.truth.countries) : [];
    var i;
    if (!state.countries || typeof state.countries !== 'object') {
      errors.push('缺少 countries 動態數值物件');
    } else {
      for (i = 0; i < majorIds.length; i += 1) {
        var cid = majorIds[i];
        var cd = state.countries[cid];
        if (!cd || typeof cd !== 'object') {
          errors.push('缺少國家動態數值：' + cid);
          continue;
        }
        if (cd.eliminated) { continue; }
        if (typeof cd.foodStock !== 'number' || cd.foodStock < 0) {
          errors.push('國家 ' + cid + ' 糧食存量為負或無效：' + String(cd.foodStock));
        }
        if (typeof cd.population !== 'number' || cd.population <= 0 || Math.floor(cd.population) !== cd.population) {
          errors.push('國家 ' + cid + ' 人口必須為正整數：' + String(cd.population));
        }
      }
    }

    // 驗證真相事件結構完整性（增量模式僅驗新加入尾部）
    if (!Array.isArray(state.truthEvents)) {
      errors.push('缺少 truthEvents 陣列');
    } else {
      var evStart = inc && typeof inc.prevTruthLen === 'number' ? Math.max(0, inc.prevTruthLen) : 0;
      for (i = evStart; i < state.truthEvents.length; i += 1) {
        var ev = state.truthEvents[i];
        if (!ev || typeof ev.id !== 'string' || ev.id.length === 0 || !isValidEventType(ev.type, T)) {
          errors.push('事件 #' + i + ' 缺少有效 id 或 type');
          continue;
        }
        if (typeof ev.countryId !== 'string' || ev.countryId.length === 0) {
          errors.push('事件 ' + ev.id + ' 缺少 countryId');
        }
        if (ev.severity !== 1 && ev.severity !== 2 && ev.severity !== 3) {
          errors.push('事件 ' + ev.id + ' severity 必須為 1~3');
        }
        if (!Array.isArray(ev.cause) || ev.cause.length === 0) {
          errors.push('事件 ' + ev.id + ' 缺少因果原因 cause');
        }
        if (!ev.truthData || typeof ev.truthData !== 'object' || !ev.publicSummaryData || typeof ev.publicSummaryData !== 'object') {
          errors.push('事件 ' + ev.id + ' 缺少 truthData 或 publicSummaryData');
        }
        if (typeof ev.delayMonths !== 'number' || ev.delayMonths < 0 || ev.delayMonths > T.INTEL_MAX_DELAY) {
          errors.push('事件 ' + ev.id + ' delayMonths 超出允許範圍');
        }
        if (ev.arriveAbsMonth !== ev.absMonth + ev.delayMonths) {
          errors.push('事件 ' + ev.id + ' arriveAbsMonth 計算不符');
        }
      }
    }

    // 驗證玩家認知結構、抵達時序與真相零外洩
    if (!state.perception || typeof state.perception !== 'object' || !Array.isArray(state.perception.intel)) {
      errors.push('缺少 perception 玩家認知存放區');
    } else {
      var settledAbs = state.lastSettled ? state.lastSettled.absMonth : -1;
      var inStart = inc && typeof inc.prevIntelLen === 'number' ? Math.max(0, inc.prevIntelLen) : 0;
      for (i = inStart; i < state.perception.intel.length; i += 1) {
        var it = state.perception.intel[i];
        if (!it || typeof it.eventId !== 'string' || !it.source || !it.asOf || !it.arrivedAt || typeof it.summary !== 'string') {
          errors.push('情報條目 #' + i + ' 結構不完整');
          continue;
        }
        var arrAbs = Cal.toAbsMonth(it.arrivedAt.year, it.arrivedAt.month, B);
        if (arrAbs > settledAbs) {
          errors.push('情報 ' + it.eventId + ' 尚未抵達卻已進入玩家認知');
        }
      }
      if (!inc) {
        var tokens = collectSecretTokens(world);
        if (Game.Balance._public.scanObjectForTruthLeaks(state.perception, tokens)) {
          errors.push('玩家認知物件含真相專屬欄位或秘鑰標記');
        }
        if (Game.Court && Game.Court.DEFAULT_CONST && scanCourtKeys(state.perception, Game.Court.DEFAULT_CONST.COURT_TRUTH_ONLY_KEYS)) {
          errors.push('玩家認知物件含第三階段朝廷真相專屬鍵');
        }
      }
    }

    // 驗證第三階段朝廷與動態新國完整性
    if (state.court && typeof state.court === 'object') {
      validateCourtState(state, world, errors);
    }

    // 驗證第四階段 A 動態國力、軍隊、滅國與 4A 真相鍵零外洩
    if (Game.Turn._validate4a) {
      Game.Turn._validate4a.validateWarState(state, world, B, T, errors);
    }

    // 驗證待決觸發清單
    if (!Array.isArray(state.pendingTriggers)) {
      errors.push('缺少 pendingTriggers 陣列');
    } else {
      for (i = 0; i < state.pendingTriggers.length; i += 1) {
        var tr = state.pendingTriggers[i];
        if (!tr || typeof tr.countryId !== 'string' || !isValidTriggerType(tr.triggerType, T) || typeof tr.eventId !== 'string') {
          errors.push('待決觸發 #' + i + ' 結構無效');
        }
      }
    }

    return {
      ok: errors.length === 0,
      errors: errors
    };
  }

  function scanCourtKeys(obj, keyList) {
    if (obj === null || typeof obj !== 'object') { return false; }
    var i;
    if (Array.isArray(obj)) {
      for (i = 0; i < obj.length; i += 1) {
        if (scanCourtKeys(obj[i], keyList)) { return true; }
      }
      return false;
    }
    var ks = Object.keys(obj);
    for (i = 0; i < ks.length; i += 1) {
      if (keyList.indexOf(ks[i]) !== -1) { return true; }
      if (scanCourtKeys(obj[ks[i]], keyList)) { return true; }
    }
    return false;
  }

  function validateCourtState(state, world, errors) {
    var countriesCourt = state.court.countries || {};
    var allMajorIds = Game.Turn._eventsHelpers
      ? Game.Turn._eventsHelpers.getAllMajorCountryIds(world, state)
      : Object.keys(world.truth.countries);
    var i;
    var j;
    for (i = 0; i < allMajorIds.length; i += 1) {
      var cid = allMajorIds[i];
      var cc = countriesCourt[cid];
      if (!cc || !cc.ruler || typeof cc.ruler.name !== 'string' || cc.ruler.name.length === 0) {
        errors.push('國家 ' + cid + ' 缺少有效國君（出現無主之國）');
        continue;
      }
      var troopSum = 0;
      for (j = 0; j < (cc.ministers || []).length; j += 1) {
        var m = cc.ministers[j];
        if (m.status !== 'active') { continue; }
        troopSum += m.troopShare;
        if (m.ability < 0 || m.ability > 100 || m.loyalty < 0 || m.loyalty > 100 ||
            m.ambition < 0 || m.ambition > 100 || m.integrity < 0 || m.integrity > 100 ||
            m.troopShare < 0 || m.troopShare > 100 || m.grievance < 0 || m.grievance > 100) {
          errors.push('大臣 ' + m.id + ' 隱藏數值超出 0~100 範圍');
        }
        var fIdx;
        for (fIdx = 0; fIdx < (m.fiefNodeIds || []).length; fIdx += 1) {
          var nid = m.fiefNodeIds[fIdx];
          if (state.nodeTypes && state.nodeTypes[nid] === '都') {
            errors.push('大臣 ' + m.id + ' 封地包含國都節點 ' + nid);
          }
        }
      }
      if (troopSum > 100) {
        errors.push('國家 ' + cid + ' 在職大臣兵權總和超過 100：' + troopSum);
      }
    }
  }

  Game.Turn._validate = {
    validateDynamicState: validateDynamicState,
    scanCourtKeys: scanCourtKeys
  };
})(window.Game);
