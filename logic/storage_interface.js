/**
 * logic/storage_interface.js
 * 可替換的存檔介面層（save / load / exists / remove），目前可搭配本機瀏覽器儲存驅動，
 * 未來替換成 IndexedDB 等儲存方式時，邏輯層其餘模組完全不需修改（D-012）。
 * 本檔不直接存取瀏覽器底層儲存物件；系統時間僅用於存檔時間戳記（savedAt）。
 */
(function (Game) {
  'use strict';

  var SCHEMA_VERSION = 4;
  var DEFAULT_SAVE_KEY = 'spring_autumn_sim_save_v1';
  var SIZE_WARN_BYTES = 4 * 1024 * 1024;
  var _driver = null;

  function validateDriver(driver) {
    if (!driver || typeof driver !== 'object') {
      throw new Error('存檔驅動必須為物件');
    }
    var methods = ['save', 'load', 'exists', 'remove'];
    var i;
    for (i = 0; i < methods.length; i += 1) {
      if (typeof driver[methods[i]] !== 'function') {
        throw new Error('存檔驅動缺少必要方法：' + methods[i]);
      }
    }
  }

  /**
   * 抽換底層存檔驅動（須實作 save / load / exists / remove）
   * @param {Object} driver
   */
  function setDriver(driver) {
    validateDriver(driver);
    _driver = driver;
  }

  function getDriver() {
    if (!_driver) {
      throw new Error('尚未註冊存檔驅動');
    }
    return _driver;
  }

  function isValidPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return false;
    }
    if (typeof payload.inputSeed !== 'string' || payload.inputSeed.length === 0) {
      return false;
    }
    if (typeof payload.actualSeed !== 'string' || payload.actualSeed.length === 0) {
      return false;
    }
    if (typeof payload.attempt !== 'number' || payload.attempt < 0) {
      return false;
    }
    if (typeof payload.generatorVersion !== 'string' || payload.generatorVersion.length === 0) {
      return false;
    }
    if (typeof payload.worldHash !== 'string' || payload.worldHash.length === 0) {
      return false;
    }
    if (typeof payload.playerCountryId !== 'string' || payload.playerCountryId.length === 0) {
      return false;
    }
    if (typeof payload.year !== 'number' || typeof payload.month !== 'number') {
      return false;
    }
    if (!payload.dynamicState || typeof payload.dynamicState !== 'object' || Array.isArray(payload.dynamicState)) {
      return false;
    }
    return true;
  }

  /**
   * 於記憶體完成組裝與驗證後，再一次寫入存檔（D-011）
   * @param {Object} payload
   * @param {string} [saveKey]
   * @returns {Object}
   */
  function saveState(payload, saveKey) {
    var key = saveKey || DEFAULT_SAVE_KEY;
    var driver = getDriver();

    if (!isValidPayload(payload)) {
      return {
        ok: false,
        code: 'INVALID_PAYLOAD',
        message: '存檔資料結構不完整，已拒絕寫入。',
        sizeBytes: 0,
        sizeWarning: false
      };
    }

    // 4A 加速：payload 只讀不改，不再深拷貝；封套以鍵序（checksum, payload, savedAt, schemaVersion）
    // 直接拼接，位元組結果與 canonicalStringify(envelope) 完全相同（測試 32 驗證）。
    var Fast = Game.SerializeFast;
    var canonicalPayload = Game.Serialize.canonicalStringify(payload);
    var checksum = Fast.crc32(canonicalPayload);
    var raw = '{"checksum":' + JSON.stringify(checksum) + ',"payload":' + canonicalPayload +
      ',"savedAt":' + JSON.stringify(new Date().toISOString()) + ',"schemaVersion":' + SCHEMA_VERSION + '}';
    var sizeBytes = Fast.utf8ByteLength(raw);
    var sizeWarning = sizeBytes > SIZE_WARN_BYTES;

    try {
      driver.save(key, raw);
      return {
        ok: true,
        code: 'OK',
        message: sizeWarning ? '存檔已寫入，但容量超過 4MB 警告門檻。' : '存檔成功。',
        checksum: checksum,
        schemaVersion: SCHEMA_VERSION,
        sizeBytes: sizeBytes,
        sizeWarning: sizeWarning
      };
    } catch (err) {
      return {
        ok: false,
        code: 'WRITE_ERROR',
        message: '寫入存檔失敗：' + (err && err.message ? err.message : '未知錯誤'),
        sizeBytes: sizeBytes,
        sizeWarning: sizeWarning
      };
    }
  }

  /**
   * 讀取並嚴格驗證存檔：檢查 JSON 格式、結構、schemaVersion 與 CRC32 檢查碼
   * @param {string} [saveKey]
   * @returns {Object}
   */
  function loadState(saveKey) {
    var key = saveKey || DEFAULT_SAVE_KEY;
    var driver = getDriver();

    if (!driver.exists(key)) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        message: '目前沒有存檔。',
        data: null,
        meta: null
      };
    }

    var raw = driver.load(key);
    if (typeof raw !== 'string' || raw.length === 0) {
      return {
        ok: false,
        code: 'PARSE_ERROR',
        message: '存檔內容為空或格式無法讀取。',
        data: null,
        meta: null
      };
    }

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return {
        ok: false,
        code: 'PARSE_ERROR',
        message: '存檔 JSON 解析失敗，資料可能已損毀。',
        data: null,
        meta: null
      };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
        typeof parsed.schemaVersion !== 'number' || typeof parsed.checksum !== 'string' ||
        !parsed.payload || typeof parsed.payload !== 'object') {
      return {
        ok: false,
        code: 'INVALID_STRUCTURE',
        message: '存檔缺少必要欄位（schemaVersion / checksum / payload）。',
        data: null,
        meta: null
      };
    }

    if (parsed.schemaVersion !== SCHEMA_VERSION) {
      return {
        ok: false,
        code: 'VERSION_MISMATCH',
        message: '存檔版本不符（存檔版本：' + parsed.schemaVersion + '，目前支援版本：' + SCHEMA_VERSION + '），拒絕載入。',
        data: null,
        meta: {
          foundVersion: parsed.schemaVersion,
          expectedVersion: SCHEMA_VERSION
        }
      };
    }

    var recomputed = Game.SerializeFast.crc32(Game.Serialize.canonicalStringify(parsed.payload));
    if (recomputed !== parsed.checksum) {
      return {
        ok: false,
        code: 'CHECKSUM_MISMATCH',
        message: '存檔完整性檢查碼不符（記錄：' + parsed.checksum + '，重算：' + recomputed + '），資料已損壞或遭修改。',
        data: null,
        meta: {
          expectedChecksum: parsed.checksum,
          actualChecksum: recomputed
        }
      };
    }

    if (!isValidPayload(parsed.payload)) {
      return {
        ok: false,
        code: 'INVALID_STRUCTURE',
        message: '存檔內部狀態欄位缺失或型別錯誤。',
        data: null,
        meta: null
      };
    }

    return {
      ok: true,
      code: 'OK',
      message: '存檔驗證通過。',
      data: Game.Serialize.deepClone(parsed.payload),
      meta: {
        schemaVersion: parsed.schemaVersion,
        savedAt: parsed.savedAt || '',
        checksum: parsed.checksum
      }
    };
  }

  function exists(saveKey) {
    var key = saveKey || DEFAULT_SAVE_KEY;
    return Boolean(getDriver().exists(key));
  }

  function remove(saveKey) {
    var key = saveKey || DEFAULT_SAVE_KEY;
    getDriver().remove(key);
  }

  Game.Storage.SCHEMA_VERSION = SCHEMA_VERSION;
  Game.Storage.DEFAULT_SAVE_KEY = DEFAULT_SAVE_KEY;
  Game.Storage.SIZE_WARN_BYTES = SIZE_WARN_BYTES;
  Game.Storage.setDriver = setDriver;
  Game.Storage.getDriver = getDriver;
  Game.Storage.saveState = saveState;
  Game.Storage.loadState = loadState;
  Game.Storage.exists = exists;
  Game.Storage.remove = remove;
})(window.Game);
