/**
 * ui/main.js
 * 畫面層進入點：處理啟動存檔檢查、分頁切換（選國／設定）與損壞存檔明確回報。
 */
(function (Game) {
  'use strict';

  var _currentTab = 'game';
  var _startedData = null;
  var _saveInfo = null;
  var _loadError = null;

  function renderApp() {
    var btnGame = document.getElementById('tab-game');
    var btnSettings = document.getElementById('tab-settings');
    var root = document.getElementById('app-root');
    if (!root) {
      return;
    }

    if (btnGame) {
      btnGame.className = _currentTab === 'game' ? 'nav-btn active' : 'nav-btn';
    }
    if (btnSettings) {
      btnSettings.className = _currentTab === 'settings' ? 'nav-btn active' : 'nav-btn';
    }

    if (_currentTab === 'settings') {
      document.body.classList.remove('game-locked');
      Game.UI.renderSettingsScreen(root);
      return;
    }

    if (_loadError) {
      document.body.classList.remove('game-locked');
      root.innerHTML = '';
      var errPanel = document.createElement('div');
      errPanel.className = 'panel';
      var errNotice = document.createElement('div');
      errNotice.className = 'notice notice-error';
      errNotice.textContent = '讀取存檔失敗（' + _loadError.code + '）：' + _loadError.message;
      errPanel.appendChild(errNotice);

      var clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-primary';
      clearBtn.textContent = '清除異常存檔並重新生成世界';
      clearBtn.addEventListener('click', function () {
        Game.Session.clearSave();
        _loadError = null;
        _startedData = null;
        Game.Session.generateWorld('CHUNQIU_001');
        renderApp();
      });
      errPanel.appendChild(clearBtn);
      root.appendChild(errPanel);
      return;
    }

    if (_startedData) {
      document.body.classList.add('game-locked');
      Game.UI.renderGameScreen(
        root,
        function onReset() {
          document.body.classList.remove('game-locked');
          Game.Session.clearSave();
          _startedData = null;
          _saveInfo = null;
          Game.Session.generateWorld('CHUNQIU_001');
          renderApp();
        }
      );
      return;
    }

    document.body.classList.remove('game-locked');
    Game.UI.renderSelectScreen(root, function onStarted(startedData, saveInfo) {
      _startedData = startedData;
      _saveInfo = saveInfo;
      renderApp();
    });
  }

  function init() {
    var btnGame = document.getElementById('tab-game');
    var btnSettings = document.getElementById('tab-settings');

    if (btnGame) {
      btnGame.addEventListener('click', function () {
        _currentTab = 'game';
        renderApp();
      });
    }
    if (btnSettings) {
      btnSettings.addEventListener('click', function () {
        _currentTab = 'settings';
        renderApp();
      });
    }

    var saveCheck = Game.Session.loadExistingSave();
    if (saveCheck.ok) {
      _startedData = saveCheck.data;
      _saveInfo = {
        checksum: saveCheck.meta ? saveCheck.meta.checksum : '',
        schemaVersion: saveCheck.meta ? saveCheck.meta.schemaVersion : 1,
        sizeBytes: 0,
        sizeWarning: false
      };
    } else if (saveCheck.code === 'NOT_FOUND') {
      Game.Session.generateWorld('CHUNQIU_001');
    } else {
      // 版本不符、檢查碼不符或生成器版本不符時，明確回報錯誤，絕不默默載入
      _loadError = saveCheck;
    }

    renderApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window.Game);
