/**
 * logic/session_helpers.js
 * Game.Session 專用之純輔助函式（存檔組裝、玩家認知檢視表建構與讀檔驗證還原）。
 * 不持有任何閉包狀態，不接觸 DOM，嚴禁使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function clone(val) {
    return Game.Serialize.deepClone(val);
  }

  function buildSavePayload(world, worldHash, countryId, dynState) {
    return {
      inputSeed: world.meta.inputSeed,
      actualSeed: world.meta.actualSeed,
      attempt: world.meta.attempt,
      generatorVersion: Game.WorldGen.GENERATOR_VERSION,
      worldHash: worldHash,
      playerCountryId: countryId,
      year: dynState.year,
      month: dynState.month,
      dynamicState: dynState
    };
  }

  function buildTurnStateView(world, countryId, dynState, saveInfo) {
    if (!world || !countryId || !dynState) {
      return null;
    }
    var pubCountry = world.public.countries[countryId];
    var pSnap = dynState.perception.countrySnapshots[countryId] || null;
    var courtC = dynState.court && dynState.court.countries ? dynState.court.countries[countryId] : null;
    var curRulerName = courtC && courtC.ruler ? courtC.ruler.name : (pubCountry ? pubCountry.rulerName : '');
    var regentObj = courtC && courtC.ruler && courtC.ruler.regentMinisterId
      ? courtC.ministers.filter(function (m) { return m.id === courtC.ruler.regentMinisterId; })[0]
      : null;
    var dynCount = dynState.dynamicCountries ? Object.keys(dynState.dynamicCountries).length : 0;
    var pConst = Game.Pressure && Game.Pressure.DEFAULT_CONST ? Game.Pressure.DEFAULT_CONST : null;
    var diff = (dynState.difficulty && pConst && pConst.DIFFICULTY_LABELS[dynState.difficulty])
      ? dynState.difficulty : (pConst ? pConst.DEFAULT_DIFFICULTY : 'standard');
    return clone({
      playerCountryId: countryId,
      playerCountryName: pubCountry ? pubCountry.name : countryId,
      difficulty: diff,
      difficultyLabel: pConst ? pConst.DIFFICULTY_LABELS[diff] : '標準',
      rulerName: curRulerName,
      rulerAge: courtC && courtC.ruler ? courtC.ruler.age : null,
      isMinorRuler: Boolean(courtC && courtC.ruler && courtC.ruler.isMinor),
      regentName: regentObj ? regentObj.name : null,
      dynamicCountryCount: dynCount,
      year: dynState.year,
      month: dynState.month,
      turnIndex: dynState.turnIndex,
      lastSettled: dynState.lastSettled,
      monthFlags: dynState.monthFlags,
      playerFoodStatus: {
        code: pSnap ? pSnap.foodStatusCode : 'STABLE',
        text: pSnap ? pSnap.foodStatusText : '',
        asOf: pSnap ? pSnap.asOf : { year: dynState.year, month: dynState.month }
      },
      knownAlliances: pSnap && Array.isArray(pSnap.knownAlliances) ? pSnap.knownAlliances : [],
      intelCount: dynState.perception.intel.length,
      lastStopReasons: dynState.lastStopReasons || [],
      saveInfo: saveInfo
    });
  }

  function queryPlayerIntel(dynState, options) {
    if (!dynState) {
      return [];
    }
    var opts = options || {};
    var list = dynState.perception.intel.slice();
    if (opts.countryId) {
      list = list.filter(function (item) {
        return item.countryId === opts.countryId || item.secondaryCountryId === opts.countryId;
      });
    }
    list.reverse();
    if (typeof opts.limit === 'number' && opts.limit > 0) {
      list = list.slice(0, opts.limit);
    }
    return clone(list);
  }

  /**
   * 驗證存檔載入結果、重建開局世界、比對 worldHash 並驗證 dynamicState
   */
  function verifyLoadedPayload(loaded, B, T) {
    var p = loaded.data;
    if (p.generatorVersion !== Game.WorldGen.GENERATOR_VERSION) {
      return {
        ok: false,
        code: 'GENERATOR_MISMATCH',
        message: '存檔生成器版本不符（存檔：' + p.generatorVersion + '，目前：' + Game.WorldGen.GENERATOR_VERSION + '），舊存檔已無法精確還原。'
      };
    }

    var gen = Game.WorldGen.generatePlayableWorld(p.inputSeed, B);
    if (!gen.ok || !gen.world) {
      return {
        ok: false,
        code: 'GENERATOR_MISMATCH',
        message: '依存檔種子重新生成世界失敗，無法驗證初始狀態。'
      };
    }

    var recomputedHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(gen.world));
    if (gen.world.meta.actualSeed !== p.actualSeed ||
        gen.world.meta.attempt !== p.attempt ||
        recomputedHash !== p.worldHash) {
      return {
        ok: false,
        code: 'GENERATOR_MISMATCH',
        message: '世界雜湊檢查不符（存檔：' + p.worldHash + '，重算：' + recomputedHash + '），生成器或常數可能已變更。'
      };
    }

    var pubCountry = gen.world.public.countries[p.playerCountryId];
    if (!pubCountry) {
      return {
        ok: false,
        code: 'INVALID_STRUCTURE',
        message: '存檔中的玩家國家編號不存在於生成世界。'
      };
    }

    var vRes = Game.Turn.validateDynamicState(p.dynamicState, gen.world, B, T);
    if (!vRes.ok) {
      return {
        ok: false,
        code: 'INVALID_STRUCTURE',
        message: '存檔動態回合狀態驗證失敗：' + vRes.errors.join('；')
      };
    }

    return {
      ok: true,
      world: gen.world,
      pubCountry: pubCountry,
      recomputedHash: recomputedHash,
      payload: p
    };
  }

  function buildPublicCountryList(world, dynState) {
    if (!world) { return []; }
    var countries = world.public.countries;
    var ids = Object.keys(countries).sort();
    var list = [];
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var c = countries[ids[i]];
      var cc = dynState && dynState.court && dynState.court.countries ? dynState.court.countries[c.id] : null;
      list.push(clone({
        id: c.id, name: c.name, rulerName: (cc && cc.ruler) ? cc.ruler.name : c.rulerName,
        tier: c.tier, tierTitle: c.tierTitle, color: c.color, oneLiner: c.oneLiner
      }));
    }
    if (dynState && dynState.dynamicCountries) {
      var dIds = Object.keys(dynState.dynamicCountries).sort();
      for (i = 0; i < dIds.length; i += 1) {
        var dc = dynState.dynamicCountries[dIds[i]];
        var dcc = dynState.court && dynState.court.countries ? dynState.court.countries[dc.id] : null;
        list.push(clone({
          id: dc.id, name: dc.name, rulerName: (dcc && dcc.ruler) ? dcc.ruler.name : dc.rulerName,
          tier: dc.tier, tierTitle: dc.tierTitle, color: dc.color, oneLiner: dc.oneLiner
        }));
      }
    }
    return list;
  }

  Game.Turn._sessionHelpers = {
    buildSavePayload: buildSavePayload,
    buildTurnStateView: buildTurnStateView,
    buildPublicCountryList: buildPublicCountryList,
    queryPlayerIntel: queryPlayerIntel,
    verifyLoadedPayload: verifyLoadedPayload
  };
})(window.Game);
