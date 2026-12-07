/**
 * logic/serialize.js
 * 提供標準化序列化（物件鍵排序後序列化）、純 JavaScript CRC32 檢查碼、
 * UTF-8 位元組長度估算與純資料深拷貝。
 * 注意：檢查碼只用於偵測存檔資料是否損壞，不用於防範蓄意竄改。
 */
(function (Game) {
  'use strict';

  // 預先建立 IEEE 802.3 CRC32 查表（256 項）
  var CRC32_TABLE = (function buildCrcTable() {
    var table = new Array(256);
    var i;
    var j;
    var c;
    for (i = 0; i < 256; i += 1) {
      c = i;
      for (j = 0; j < 8; j += 1) {
        if ((c & 1) !== 0) {
          c = 0xEDB88320 ^ (c >>> 1);
        } else {
          c = c >>> 1;
        }
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  /**
   * 將字串轉為 UTF-8 位元組陣列（不依賴 TextEncoder，確保舊環境亦可用）
   * @param {string} str
   * @returns {number[]}
   */
  function stringToUtf8Bytes(str) {
    var bytes = [];
    var i;
    var code;
    var nextCode;
    for (i = 0; i < str.length; i += 1) {
      code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xC0 | (code >> 6));
        bytes.push(0x80 | (code & 0x3F));
      } else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
        nextCode = str.charCodeAt(i + 1);
        if (nextCode >= 0xDC00 && nextCode <= 0xDFFF) {
          code = 0x10000 + ((code - 0xD800) << 10) + (nextCode - 0xDC00);
          bytes.push(0xF0 | (code >> 18));
          bytes.push(0x80 | ((code >> 12) & 0x3F));
          bytes.push(0x80 | ((code >> 6) & 0x3F));
          bytes.push(0x80 | (code & 0x3F));
          i += 1;
        } else {
          bytes.push(0xEF, 0xBF, 0xBD);
        }
      } else {
        bytes.push(0xE0 | (code >> 12));
        bytes.push(0x80 | ((code >> 6) & 0x3F));
        bytes.push(0x80 | (code & 0x3F));
      }
    }
    return bytes;
  }

  /**
   * 計算字串之 UTF-8 位元組大小
   * @param {string} str
   * @returns {number}
   */
  function utf8ByteLength(str) {
    return stringToUtf8Bytes(String(str)).length;
  }

  /**
   * 計算字串之純 JS CRC32 檢查碼（回傳 8 碼大寫十六進位）
   * @param {string} str
   * @returns {string}
   */
  function crc32(str) {
    var bytes = stringToUtf8Bytes(String(str));
    var crc = 0xFFFFFFFF;
    var i;
    for (i = 0; i < bytes.length; i += 1) {
      crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ bytes[i]) & 0xFF];
    }
    crc = (crc ^ 0xFFFFFFFF) >>> 0;
    var hex = crc.toString(16).toUpperCase();
    while (hex.length < 8) {
      hex = '0' + hex;
    }
    return hex;
  }

  function compareKeys(a, b) {
    if (a < b) {
      return -1;
    }
    if (a > b) {
      return 1;
    }
    return 0;
  }

  function encodeValue(value, stack) {
    var i;
    if (value === null) {
      return 'null';
    }
    var type = typeof value;
    if (type === 'boolean') {
      return value ? 'true' : 'false';
    }
    if (type === 'number') {
      if (!isFinite(value)) {
        return 'null';
      }
      return Object.is(value, -0) ? '0' : JSON.stringify(value);
    }
    if (type === 'string') {
      return JSON.stringify(value);
    }
    if (type === 'function' || type === 'symbol') {
      throw new Error('標準化序列化不允許函式或符號型別');
    }
    if (type === 'undefined') {
      return 'null';
    }

    for (i = 0; i < stack.length; i += 1) {
      if (stack[i] === value) {
        throw new Error('標準化序列化偵測到循環參考');
      }
    }
    stack.push(value);

    var result;
    if (Array.isArray(value)) {
      var arrParts = [];
      for (i = 0; i < value.length; i += 1) {
        if (typeof value[i] === 'undefined' || typeof value[i] === 'function' || typeof value[i] === 'symbol') {
          if (typeof value[i] === 'function' || typeof value[i] === 'symbol') {
            throw new Error('標準化序列化陣列內不允許函式或符號');
          }
          arrParts.push('null');
        } else {
          arrParts.push(encodeValue(value[i], stack));
        }
      }
      result = '[' + arrParts.join(',') + ']';
    } else {
      var keys = Object.keys(value).sort(compareKeys);
      var objParts = [];
      for (i = 0; i < keys.length; i += 1) {
        var k = keys[i];
        var v = value[k];
        if (typeof v === 'undefined') {
          continue;
        }
        objParts.push(JSON.stringify(k) + ':' + encodeValue(v, stack));
      }
      result = '{' + objParts.join(',') + '}';
    }

    stack.pop();
    return result;
  }

  /**
   * 遞迴排序所有物件鍵後的標準化 JSON 序列化
   * @param {*} value
   * @returns {string}
   */
  function canonicalStringify(value) {
    return encodeValue(value, []);
  }

  /**
   * 純資料深拷貝，確保公開資料與真相之間不共用任何物件或陣列參考
   * @param {*} value
   * @returns {*}
   */
  function deepClone(value) {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      var arrCopy = new Array(value.length);
      var i;
      for (i = 0; i < value.length; i += 1) {
        arrCopy[i] = deepClone(value[i]);
      }
      return arrCopy;
    }
    var keys = Object.keys(value);
    var objCopy = {};
    var k;
    for (k = 0; k < keys.length; k += 1) {
      var key = keys[k];
      objCopy[key] = deepClone(value[key]);
    }
    return objCopy;
  }

  Game.Serialize.canonicalStringify = canonicalStringify;
  Game.Serialize.crc32 = crc32;
  Game.Serialize.utf8ByteLength = utf8ByteLength;
  Game.Serialize.deepClone = deepClone;
})(window.Game);
