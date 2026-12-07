/**
 * logic/storage_local.js
 * 使用瀏覽器 localStorage 實作的可替換存檔驅動（save / load / exists / remove）。
 * 依 PLAYABILITY_CHECK.md S6，此檔為 /logic 中僅有兩個允許使用 localStorage 的檔案之一。
 */
(function (Game) {
  'use strict';

  function getLocalStorageSafe() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  var localDriver = {
    save: function (key, rawString) {
      var ls = getLocalStorageSafe();
      if (!ls) {
        throw new Error('瀏覽器環境不允許存取 localStorage');
      }
      ls.setItem(key, rawString);
    },

    load: function (key) {
      var ls = getLocalStorageSafe();
      if (!ls) {
        return null;
      }
      return ls.getItem(key);
    },

    exists: function (key) {
      var ls = getLocalStorageSafe();
      if (!ls) {
        return false;
      }
      return ls.getItem(key) !== null;
    },

    remove: function (key) {
      var ls = getLocalStorageSafe();
      if (!ls) {
        return;
      }
      ls.removeItem(key);
    }
  };

  Game.Storage.createLocalDriver = function () {
    return localDriver;
  };

  // 預設掛載 localStorage 驅動
  Game.Storage.setDriver(localDriver);
})(window.Game);
