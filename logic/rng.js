/**
 * logic/rng.js
 * 決定性帶種子偽亂數產生器（Mulberry32）與種子雜湊函式（FNV-1a + SplitMix32）。
 * 嚴禁使用系統內建非決定性亂數或時間來源；所有亂數狀態僅存在於實例閉包中。
 */
(function (Game) {
  'use strict';

  function fnv1a32(str, initHash) {
    var h = initHash >>> 0;
    var i;
    for (i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function mix32(x) {
    var z = (x + 0x9E3779B9) >>> 0;
    z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  }

  function toHex8(num) {
    var s = (num >>> 0).toString(16);
    while (s.length < 8) {
      s = '0' + s;
    }
    return s;
  }

  /**
   * 將任意種子字串雜湊為固定 16 碼小寫十六進位字串
   * 用於重生推導：actualSeed = hashSeed(inputSeed + ':' + attempt)
   * @param {string|number} input
   * @returns {string}
   */
  function hashSeed(input) {
    var text = String(input);
    var h1 = mix32(fnv1a32(text, 0x811C9DC5));
    var h2 = mix32(fnv1a32('salt:' + text, 0x9E3779B1) ^ h1);
    return toHex8(h1) + toHex8(h2);
  }

  /**
   * 建立獨立的決定性亂數產生器實例，絕不外洩或依賴全域狀態
   * @param {string|number} seed
   * @returns {Object}
   */
  function createRng(seed) {
    var hashed = hashSeed(seed);
    var state = parseInt(hashed.slice(0, 8), 16) >>> 0;
    if (state === 0) {
      state = 0x6D2B79F5;
    }

    function nextUint32() {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }

    function next() {
      return nextUint32() / 4294967296;
    }

    function int(min, max) {
      if (max < min) {
        return min;
      }
      var span = max - min + 1;
      return min + (nextUint32() % span);
    }

    function float(min, max) {
      return min + next() * (max - min);
    }

    function bool(probability) {
      return next() < probability;
    }

    function pick(list) {
      if (!list || list.length === 0) {
        return undefined;
      }
      return list[nextUint32() % list.length];
    }

    function shuffle(list) {
      var copy = list.slice();
      var i;
      var j;
      var tmp;
      for (i = copy.length - 1; i > 0; i -= 1) {
        j = nextUint32() % (i + 1);
        tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }

    function weightedPick(items, weightFn) {
      if (!items || items.length === 0) {
        return undefined;
      }
      var total = 0;
      var weights = new Array(items.length);
      var i;
      for (i = 0; i < items.length; i += 1) {
        var w = weightFn(items[i], i);
        w = w > 0 ? w : 0;
        weights[i] = w;
        total += w;
      }
      if (total <= 0) {
        return items[0];
      }
      var target = next() * total;
      var acc = 0;
      for (i = 0; i < items.length; i += 1) {
        acc += weights[i];
        if (target <= acc) {
          return items[i];
        }
      }
      return items[items.length - 1];
    }

    function fork(label) {
      return createRng(hashed + '#' + String(label));
    }

    return {
      seedHex: hashed,
      next: next,
      int: int,
      float: float,
      bool: bool,
      pick: pick,
      shuffle: shuffle,
      weightedPick: weightedPick,
      fork: fork
    };
  }

  Game.RNG.hashSeed = hashSeed;
  Game.RNG.createRng = createRng;
})(window.Game);
