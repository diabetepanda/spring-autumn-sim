/**
 * logic/session.js
 * 邏輯層對畫面層的唯一門面（Facade）。
 * 設計重點：
 * - 以閉包私有變數持有完整世界（含 truth）與動態回合狀態，畫面層永遠拿不到 truth 與未抵達事件。
 * - 絕不在 Session 上提供任何回傳 truth 的函式（D-015）。
 * - 所有回傳給畫面層的資料一律經過 deepClone，不共用任何物件參考。
 * - 每回合於記憶體驗證通過後才單次寫入存檔；任一步驟失敗則完全維持上月狀態與存檔（D-011）。
 */
(function (Game) {
  'use strict';

  var _activeWorld = null;
  var _selectedCountryId = null;
  var _dynamicState = null;
  var _worldHash = null;
  var _travelCache = null;
  var _lastSaveInfo = null;
  var _lastError = null;
  var _faultHook = null;

  function clone(val) {
    return Game.Serialize.deepClone(val);
  }

  function helpers() {
    return Game.Turn._sessionHelpers;
  }

  function currentTurnView() {
    return helpers().buildTurnStateView(_activeWorld, _selectedCountryId, _dynamicState, _lastSaveInfo);
  }

  function generateWorld(inputSeed) {
    var result = Game.WorldGen.generatePlayableWorld(inputSeed, Game.Balance.DEFAULT_CONST);
    if (!result.ok) {
      _activeWorld = null;
      _selectedCountryId = null;
      _dynamicState = null;
      _worldHash = null;
      _travelCache = null;
      _lastSaveInfo = null;
      _lastError = result.error || '世界生成失敗';
      return { ok: false, meta: null, error: _lastError };
    }

    _activeWorld = result.world;
    _selectedCountryId = null;
    _dynamicState = null;
    _worldHash = Game.Serialize.crc32(Game.Serialize.canonicalStringify(_activeWorld));
    _travelCache = null;
    _lastSaveInfo = null;
    _lastError = null;

    return { ok: true, meta: getWorldMeta(), error: null };
  }

  function getWorldMeta() {
    if (!_activeWorld) {
      return null;
    }
    return clone({
      inputSeed: _activeWorld.meta.inputSeed,
      actualSeed: _activeWorld.meta.actualSeed,
      attempt: _activeWorld.meta.attempt,
      generatorVersion: _activeWorld.meta.generatorVersion,
      countryCount: Object.keys(_activeWorld.public.countries).length,
      selectedCountryId: _selectedCountryId
    });
  }

  function getPublicMap() {
    if (!_activeWorld) { return null; }
    if (_dynamicState && Game.Court && Game.Court._view) {
      return clone(Game.Court._view.buildDynamicMapView(_activeWorld, _dynamicState));
    }
    return clone(_activeWorld.public.mapView);
  }

  function getPerceivedMap() {
    if (!_activeWorld) { return null; }
    if (_dynamicState && Game.Court && Game.Court._view) {
      return clone(Game.Court._view.buildPerceivedMapView(_activeWorld, _dynamicState, _selectedCountryId));
    }
    return clone(_activeWorld.public.mapView);
  }

  function getPublicCountryList() {
    return helpers().buildPublicCountryList(_activeWorld, _dynamicState);
  }

  function getPublicCountryProfile(countryId) {
    if (!_activeWorld) { return null; }
    if (_activeWorld.public.countries[countryId]) {
      return clone(_activeWorld.public.countries[countryId]);
    }
    if (_dynamicState && _dynamicState.dynamicCountries && _dynamicState.dynamicCountries[countryId]) {
      return clone(_dynamicState.dynamicCountries[countryId]);
    }
    return null;
  }

  function confirmSelectCountry(countryId) {
    if (!_activeWorld) {
      return { ok: false, code: 'NO_WORLD', message: '尚未生成世界，無法選國。' };
    }
    var pubCountry = _activeWorld.public.countries[countryId];
    if (!pubCountry) {
      return { ok: false, code: 'INVALID_COUNTRY', message: '找不到指定的國家。' };
    }

    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var worldHash = _worldHash || Game.Serialize.crc32(Game.Serialize.canonicalStringify(_activeWorld));
    var initDyn = Game.Turn.initDynamicState(_activeWorld, countryId, B, T);
    var vRes = Game.Turn.validateDynamicState(initDyn, _activeWorld, B, T);
    if (!vRes.ok) {
      return { ok: false, code: 'INVALID_INIT_STATE', message: '開局狀態驗證失敗：' + vRes.errors.join('；') };
    }

    var payload = helpers().buildSavePayload(_activeWorld, worldHash, countryId, initDyn);
    var saveResult = Game.Storage.saveState(payload);
    if (!saveResult.ok) {
      return { ok: false, code: saveResult.code, message: saveResult.message };
    }

    _selectedCountryId = countryId;
    _dynamicState = initDyn;
    _worldHash = worldHash;
    _travelCache = Game.Turn._calendar.buildPlayerTravelCache(_activeWorld, countryId, B);
    _lastSaveInfo = {
      checksum: saveResult.checksum,
      schemaVersion: saveResult.schemaVersion,
      sizeBytes: saveResult.sizeBytes,
      sizeWarning: saveResult.sizeWarning
    };

    return {
      ok: true,
      code: 'OK',
      message: '已確立君位並完成初始存檔。',
      saveInfo: clone(_lastSaveInfo),
      startedGame: clone({
        playerCountryId: countryId,
        playerCountryName: pubCountry.name,
        rulerName: pubCountry.rulerName,
        year: initDyn.year,
        month: initDyn.month,
        inputSeed: _activeWorld.meta.inputSeed,
        actualSeed: _activeWorld.meta.actualSeed,
        attempt: _activeWorld.meta.attempt
      }),
      turnState: currentTurnView()
    };
  }

  function loadExistingSave() {
    var loaded = Game.Storage.loadState();
    if (!loaded.ok) {
      return loaded;
    }

    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var verified = helpers().verifyLoadedPayload(loaded, B, T);
    if (!verified.ok) {
      return { ok: false, code: verified.code, message: verified.message, data: null, meta: loaded.meta };
    }

    var p = verified.payload;
    _activeWorld = verified.world;
    _selectedCountryId = p.playerCountryId;
    _dynamicState = clone(p.dynamicState);
    if (Game.Exp4ap && Game.Exp4ap._session) {
      Game.Exp4ap._session.ensure4apState(_activeWorld, _dynamicState, _selectedCountryId);
    }
    _worldHash = verified.recomputedHash;
    _travelCache = Game.Turn._calendar.buildPlayerTravelCache(verified.world, p.playerCountryId, B);
    _lastSaveInfo = {
      checksum: loaded.meta ? loaded.meta.checksum : '',
      schemaVersion: loaded.meta ? loaded.meta.schemaVersion : Game.Storage.SCHEMA_VERSION,
      sizeBytes: 0,
      sizeWarning: false
    };

    return {
      ok: true,
      code: 'OK',
      message: '已成功載入存檔。',
      data: clone({
        playerCountryId: p.playerCountryId,
        playerCountryName: verified.pubCountry.name,
        rulerName: verified.pubCountry.rulerName,
        year: _dynamicState.year,
        month: _dynamicState.month,
        inputSeed: p.inputSeed,
        actualSeed: p.actualSeed,
        attempt: p.attempt,
        generatorVersion: p.generatorVersion,
        worldHash: p.worldHash
      }),
      turnState: currentTurnView(),
      meta: loaded.meta
    };
  }

  function makeStepFail(code, message) {
    _lastError = message;
    return {
      ok: false,
      code: code,
      message: message,
      monthsAdvanced: 0,
      arrivedIntel: [],
      stopReasons: [],
      turnState: currentTurnView(),
      saveInfo: clone(_lastSaveInfo)
    };
  }

  function curCtx() {
    return {
      world: _activeWorld, worldHash: _worldHash, playerCountryId: _selectedCountryId,
      dynState: _dynamicState, travelCache: _travelCache, faultHook: _faultHook
    };
  }

  function runSingleMonthAtomic(isFastForward, consecutiveMonths) {
    if (!_activeWorld || !_selectedCountryId || !_dynamicState) {
      return makeStepFail('NOT_STARTED', '尚未選國開局，無法推進回合。');
    }
    var res = Game.Turn._sessionTurn.runMonthAtomic(curCtx(), isFastForward, consecutiveMonths);
    if (!res.ok) { return makeStepFail(res.code, res.message); }
    _dynamicState = res.nextState;
    _lastSaveInfo = res.saveInfo;
    _lastError = null;
    return {
      ok: true, code: 'OK', message: res.message, monthsAdvanced: 1,
      arrivedIntel: clone(res.arrivedIntel), stopReasons: clone(res.stopReasons),
      turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo)
    };
  }

  function advanceOneMonth() {
    return runSingleMonthAtomic(false, 1);
  }

  function fastForward() {
    if (!_activeWorld || !_selectedCountryId || !_dynamicState) {
      return makeStepFail('NOT_STARTED', '尚未選國開局，無法執行快轉。');
    }
    return Game.Turn._sessionTurn.runFastForward(runSingleMonthAtomic, currentTurnView, function () { return clone(_lastSaveInfo); });
  }

  function getTurnState() {
    return currentTurnView();
  }

  function getPlayerIntel(options) {
    return helpers().queryPlayerIntel(_dynamicState, options);
  }

  function getLastStopReasons() {
    return _dynamicState ? clone(_dynamicState.lastStopReasons || []) : [];
  }

  function clearSave() {
    Game.Storage.remove();
    _selectedCountryId = null;
    _dynamicState = null;
    _travelCache = null;
    _lastSaveInfo = null;
  }

  function getLastError() {
    return _lastError;
  }

  function _setAtomicFaultHook(fn) {
    _faultHook = typeof fn === 'function' ? fn : null;
  }

  function getCourtView() { return Game.Court._sessionCourt.getCourtView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getMinisterDetail(id) { return Game.Court._sessionCourt.getMinisterDetail(_activeWorld, _selectedCountryId, _dynamicState, id); }
  function getCourtReports(opt) { return Game.Court._sessionCourt.getCourtReports(_selectedCountryId, _dynamicState, opt); }
  function getCourtAdvices(opt) { return Game.Court._sessionCourt.getCourtAdvices(_selectedCountryId, _dynamicState, opt); }
  function getCandidates() { return Game.Court._sessionCourt.getCandidates(_selectedCountryId, _dynamicState); }
  function getInvestigations() { return Game.Court._sessionCourt.getInvestigations(_selectedCountryId, _dynamicState); }

  function executeCourtCommand(cmd) {
    var res = Game.Court._sessionCourt.runCourtCommandAtomic({
      world: _activeWorld,
      worldHash: _worldHash,
      playerCountryId: _selectedCountryId,
      dynState: _dynamicState,
      faultHook: _faultHook
    }, cmd);
    if (!res.ok) {
      _lastError = res.message;
      return {
        ok: false, code: res.code, message: res.message,
        courtView: getCourtView(), turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo)
      };
    }
    _dynamicState = res.nextState;
    _lastSaveInfo = res.saveInfo;
    _lastError = null;
    return {
      ok: true, code: 'OK', message: res.message,
      courtView: getCourtView(), turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo),
      receipt: res.receipt || null
    };
  }

  function getDashboardView() { return Game.War._sessionState.getDashboardView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getCityListView() { return Game.War._sessionState.getCityListView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getNodeInspectView(nid) { return Game.War._sessionState.getNodeInspectView(_activeWorld, _selectedCountryId, _dynamicState, nid); }
  function getStateOpsView() { return Game.War._sessionState.getStateOpsView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getMarchRoutes(tid, oid) { return Game.War._sessionState.getMarchRoutes(_activeWorld, _selectedCountryId, _dynamicState, tid, oid); }
  function previewCommand(scope, cmd) { return Game.War._sessionState.previewCommand(_activeWorld, _selectedCountryId, _dynamicState, scope, cmd); }

  function executeStateCommand(cmd) {
    var res = Game.War._sessionState.runStateCommandAtomic(curCtx(), cmd);
    if (!res.ok) {
      _lastError = res.message;
      return { ok: false, code: res.code, message: res.message, dashboard: getDashboardView(), turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo), receipt: null };
    }
    _dynamicState = res.nextState;
    _lastSaveInfo = res.saveInfo;
    _lastError = null;
    return { ok: true, code: 'OK', message: res.message, dashboard: getDashboardView(), turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo), receipt: res.receipt };
  }

  function getMonthlyHighlights() { return Game.Exp4ap._session.getMonthlyHighlights(_activeWorld, _selectedCountryId, _dynamicState); }
  function getCourtCardsView() { return Game.Exp4ap._session.getCourtCardsView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getCourtGraphView() { return Game.Exp4ap._session.getCourtGraphView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getDiplomacyGraphView() { return Game.Exp4ap._session.getDiplomacyGraphView(_activeWorld, _selectedCountryId, _dynamicState); }
  function getMemorialsView() { return Game.Exp4ap._session.getMemorialsView(_activeWorld, _selectedCountryId, _dynamicState); }
  function previewMemorialOption(mid, oid) { return Game.Exp4ap._session.previewMemorialOption(_activeWorld, _selectedCountryId, _dynamicState, mid, oid); }
  function resolveMemorial(mid, oid) {
    var res = Game.Exp4ap._session.resolveMemorialAtomic(curCtx(), mid, oid);
    if (!res.ok) {
      _lastError = res.message;
      return { ok: false, code: res.code, message: res.message, memorials: getMemorialsView(), dashboard: getDashboardView(), turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo), receipt: null };
    }
    _dynamicState = res.nextState;
    _lastSaveInfo = res.saveInfo;
    _lastError = null;
    return { ok: true, code: 'OK', message: res.message, memorials: getMemorialsView(), dashboard: getDashboardView(), turnState: currentTurnView(), saveInfo: clone(_lastSaveInfo), receipt: res.receipt };
  }

  Game.Session.generateWorld = generateWorld;
  Game.Session.getWorldMeta = getWorldMeta;
  Game.Session.getPublicMap = getPublicMap;
  Game.Session.getPerceivedMap = getPerceivedMap;
  Game.Session.getPublicCountryList = getPublicCountryList;
  Game.Session.getPublicCountryProfile = getPublicCountryProfile;
  Game.Session.confirmSelectCountry = confirmSelectCountry;
  Game.Session.loadExistingSave = loadExistingSave;
  Game.Session.advanceOneMonth = advanceOneMonth;
  Game.Session.fastForward = fastForward;
  Game.Session.getTurnState = getTurnState;
  Game.Session.getPlayerIntel = getPlayerIntel;
  Game.Session.getLastStopReasons = getLastStopReasons;
  Game.Session.getCourtView = getCourtView;
  Game.Session.getMinisterDetail = getMinisterDetail;
  Game.Session.getCourtReports = getCourtReports;
  Game.Session.getCourtAdvices = getCourtAdvices;
  Game.Session.getCandidates = getCandidates;
  Game.Session.getInvestigations = getInvestigations;
  Game.Session.executeCourtCommand = executeCourtCommand;
  Game.Session.getDashboardView = getDashboardView;
  Game.Session.getCityListView = getCityListView;
  Game.Session.getNodeInspectView = getNodeInspectView;
  Game.Session.getStateOpsView = getStateOpsView;
  Game.Session.getMarchRoutes = getMarchRoutes;
  Game.Session.previewCommand = previewCommand;
  Game.Session.executeStateCommand = executeStateCommand;
  Game.Session.getMonthlyHighlights = getMonthlyHighlights;
  Game.Session.getCourtCardsView = getCourtCardsView;
  Game.Session.getCourtGraphView = getCourtGraphView;
  Game.Session.getDiplomacyGraphView = getDiplomacyGraphView;
  Game.Session.getMemorialsView = getMemorialsView;
  Game.Session.previewMemorialOption = previewMemorialOption;
  Game.Session.resolveMemorial = resolveMemorial;
  Game.Session.clearSave = clearSave;
  Game.Session.getLastError = getLastError;
  Game.Session._setAtomicFaultHook = _setAtomicFaultHook;
})(window.Game);
