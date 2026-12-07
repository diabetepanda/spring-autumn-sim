/**
 * logic/serialize_fast.js
 * 第四階段 4A 加速版 utf8ByteLength 與 crc32（位元組結果與 serialize.js 完全相同）。
 * serialize.js 為第一階段凍結檔，不修改；本檔以逐字元串流運算，不建立位元組陣列。
 */
(function (Game) {
  'use strict';

  var TABLE = (function () {
    var t = new Array(256);
    var i, j, c;
    for (i = 0; i < 256; i += 1) {
      c = i;
      for (j = 0; j < 8; j += 1) { c = (c & 1) !== 0 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function utf8ByteLength(str) {
    var s = String(str);
    var n = 0;
    var i, code, next;
    for (i = 0; i < s.length; i += 1) {
      code = s.charCodeAt(i);
      if (code < 0x80) { n += 1; }
      else if (code < 0x800) { n += 2; }
      else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) {
        next = s.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) { n += 4; i += 1; } else { n += 3; }
      } else { n += 3; }
    }
    return n;
  }

  function crc32(str) {
    var s = String(str);
    var crc = 0xFFFFFFFF;
    var i, code, next;
    for (i = 0; i < s.length; i += 1) {
      code = s.charCodeAt(i);
      if (code < 0x80) {
        crc = (crc >>> 8) ^ TABLE[(crc ^ code) & 0xFF];
      } else if (code < 0x800) {
        crc = (crc >>> 8) ^ TABLE[(crc ^ (0xC0 | (code >> 6))) & 0xFF];
        crc = (crc >>> 8) ^ TABLE[(crc ^ (0x80 | (code & 0x3F))) & 0xFF];
      } else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) {
        next = s.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          code = 0x10000 + ((code - 0xD800) << 10) + (next - 0xDC00);
          i += 1;
          crc = (crc >>> 8) ^ TABLE[(crc ^ (0xF0 | (code >> 18))) & 0xFF];
          crc = (crc >>> 8) ^ TABLE[(crc ^ (0x80 | ((code >> 12) & 0x3F))) & 0xFF];
          crc = (crc >>> 8) ^ TABLE[(crc ^ (0x80 | ((code >> 6) & 0x3F))) & 0xFF];
          crc = (crc >>> 8) ^ TABLE[(crc ^ (0x80 | (code & 0x3F))) & 0xFF];
        } else {
          // 孤立高代理且後接非低代理：與 serialize.js 相同，編成 EF BF BD
          crc = (crc >>> 8) ^ TABLE[(crc ^ 0xEF) & 0xFF];
          crc = (crc >>> 8) ^ TABLE[(crc ^ 0xBF) & 0xFF];
          crc = (crc >>> 8) ^ TABLE[(crc ^ 0xBD) & 0xFF];
        }
      } else {
        crc = (crc >>> 8) ^ TABLE[(crc ^ (0xE0 | (code >> 12))) & 0xFF];
        crc = (crc >>> 8) ^ TABLE[(crc ^ (0x80 | ((code >> 6) & 0x3F))) & 0xFF];
        crc = (crc >>> 8) ^ TABLE[(crc ^ (0x80 | (code & 0x3F))) & 0xFF];
      }
    }
    var hex = ((crc ^ 0xFFFFFFFF) >>> 0).toString(16).toUpperCase();
    while (hex.length < 8) { hex = '0' + hex; }
    return hex;
  }

  Game.SerializeFast = { utf8ByteLength: utf8ByteLength, crc32: crc32 };
})(window.Game);
