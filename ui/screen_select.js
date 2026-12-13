/**
 * ui/screen_select.js
 * 選國畫面（含世界種子、亂世程度選項、地圖與國家清單；公開檔案已拆至 screen_select_profile.js）。
 * 僅透過 Game.Session 讀取公開資料與操作選國確認。
 */
(function (Game) {
  'use strict';

  var _selectedCountryId = null;
  var _pendingConfirm = false;
  var _selectedDifficulty = 'standard';

  function renderGameStartPlaceholder(root, startedData, saveInfo, onResetToSelect) {
    Game.UI._selectProfile.renderGameStartPlaceholder(root, startedData, saveInfo, function () {
      _pendingConfirm = false;
      _selectedCountryId = null;
      if (typeof onResetToSelect === 'function') { onResetToSelect(); }
    });
  }

  function renderDifficultyPicker(parent, onChanged) {
    var pc = Game.Pressure && Game.Pressure.DEFAULT_CONST ? Game.Pressure.DEFAULT_CONST : null;
    if (!pc) { return; }
    var row = document.createElement('div');
    row.className = 'difficulty-picker';
    var lbl = document.createElement('span');
    lbl.className = 'profile-label';
    lbl.textContent = '亂世程度：';
    row.appendChild(lbl);

    pc.DIFFICULTY_LEVELS.forEach(function (lvl) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'exp-mode-btn' + (_selectedDifficulty === lvl ? ' active' : '');
      btn.setAttribute('data-difficulty', lvl);
      btn.textContent = pc.DIFFICULTY_LABELS[lvl] + (lvl === 'standard' ? '（預設）' : '');
      btn.title = pc.DIFFICULTY_DESCS[lvl];
      btn.addEventListener('click', function () {
        _selectedDifficulty = lvl;
        if (Game.Session.setNewGameDifficulty) { Game.Session.setNewGameDifficulty(lvl); }
        onChanged();
      });
      row.appendChild(btn);
    });

    var desc = document.createElement('span');
    desc.className = 'seed-meta';
    desc.style.marginLeft = '8px';
    desc.textContent = pc.DIFFICULTY_DESCS[_selectedDifficulty] || '';
    row.appendChild(desc);
    parent.appendChild(row);
  }

  function renderSelectScreen(root, onStarted) {
    root.innerHTML = '';

    var meta = Game.Session.getWorldMeta();
    var mapView = Game.Session.getPublicMap();
    var countries = Game.Session.getPublicCountryList();

    if (!_selectedCountryId && countries.length > 0) {
      _selectedCountryId = countries[0].id;
    }
    if (Game.Session.setNewGameDifficulty) {
      Game.Session.setNewGameDifficulty(_selectedDifficulty);
    }

    var topPanel = document.createElement('div');
    topPanel.className = 'panel toolbar';

    var seedForm = document.createElement('div');
    seedForm.className = 'seed-controls';

    var seedLbl = document.createElement('label');
    seedLbl.setAttribute('for', 'input-seed-field');
    seedLbl.textContent = '世界種子：';
    seedForm.appendChild(seedLbl);

    var seedInput = document.createElement('input');
    seedInput.type = 'text';
    seedInput.id = 'input-seed-field';
    seedInput.value = meta ? meta.inputSeed : 'CHUNQIU_001';
    seedForm.appendChild(seedInput);

    var regenBtn = document.createElement('button');
    regenBtn.type = 'button';
    regenBtn.className = 'btn';
    regenBtn.textContent = '依種子生成世界';
    seedForm.appendChild(regenBtn);

    var randomSeedBtn = document.createElement('button');
    randomSeedBtn.type = 'button';
    randomSeedBtn.className = 'btn btn-secondary';
    randomSeedBtn.textContent = '換一組新種子重抽';
    seedForm.appendChild(randomSeedBtn);

    topPanel.appendChild(seedForm);
    renderDifficultyPicker(topPanel, function () { renderSelectScreen(root, onStarted); });

    var metaDiv = document.createElement('div');
    metaDiv.className = 'seed-meta';
    if (meta) {
      metaDiv.textContent = '輸入種子：「' + meta.inputSeed + '」 ｜ 第 ' + meta.attempt + ' 次重生' +
        ' ｜ 實際種子：' + meta.actualSeed + ' ｜ 主要國家：' + meta.countryCount + ' 國';
    }
    topPanel.appendChild(metaDiv);
    root.appendChild(topPanel);

    var statusDiv = document.createElement('div');
    root.appendChild(statusDiv);

    if (!meta) {
      var errNotice = document.createElement('div');
      errNotice.className = 'notice notice-error';
      errNotice.textContent = Game.Session.getLastError() || '世界尚未生成成功，請更換種子再試。';
      statusDiv.appendChild(errNotice);
    }

    regenBtn.addEventListener('click', function () {
      _selectedCountryId = null;
      _pendingConfirm = false;
      Game.Session.generateWorld(seedInput.value);
      renderSelectScreen(root, onStarted);
    });

    randomSeedBtn.addEventListener('click', function () {
      var nextSeed = Game.RNG.hashSeed((meta ? meta.actualSeed : 'SEED') + ':next');
      _selectedCountryId = null;
      _pendingConfirm = false;
      Game.Session.generateWorld(nextSeed.slice(0, 10));
      renderSelectScreen(root, onStarted);
    });

    if (!meta) { return; }

    var layout = document.createElement('div');
    layout.className = 'select-layout';

    var leftCol = document.createElement('div');
    var mapPanel = document.createElement('div');
    mapPanel.className = 'panel';
    var mapTitle = document.createElement('div');
    mapTitle.className = 'profile-label';
    mapTitle.textContent = '天下疆域簡圖（點選國都或城邑可高亮並切換國家）';
    mapPanel.appendChild(mapTitle);

    var svgWrap = document.createElement('div');
    svgWrap.className = 'map-container';
    mapPanel.appendChild(svgWrap);
    leftCol.appendChild(mapPanel);

    var profilePanel = document.createElement('div');
    profilePanel.className = 'panel profile-section';
    leftCol.appendChild(profilePanel);

    var rightCol = document.createElement('div');
    rightCol.className = 'panel';
    var listTitle = document.createElement('div');
    listTitle.className = 'profile-label';
    listTitle.style.marginBottom = '8px';
    listTitle.textContent = '可選諸侯列表（' + countries.length + ' 國；請自讀檔案判斷局勢）';
    rightCol.appendChild(listTitle);

    var cardsWrap = document.createElement('div');
    cardsWrap.className = 'country-cards';
    rightCol.appendChild(cardsWrap);

    layout.appendChild(leftCol);
    layout.appendChild(rightCol);
    root.appendChild(layout);

    function selectCountry(cid) {
      _selectedCountryId = cid;
      _pendingConfirm = false;
      refreshSelectionViews();
    }

    function refreshSelectionViews() {
      Game.UI.renderMapSvg(svgWrap, mapView, _selectedCountryId, selectCountry, {
        seed: meta.actualSeed, showLegend: true
      });

      cardsWrap.innerHTML = '';
      var i;
      for (i = 0; i < countries.length; i += 1) {
        var c = countries[i];
        var card = document.createElement('div');
        card.className = 'country-card' + (c.id === _selectedCountryId ? ' selected' : '');
        card.style.borderLeftColor = c.color;

        var head = document.createElement('div');
        head.className = 'country-card-head';

        var nameSpan = document.createElement('span');
        nameSpan.className = 'country-card-name';
        nameSpan.textContent = c.name + '國';
        head.appendChild(nameSpan);

        var rulerSpan = document.createElement('span');
        rulerSpan.className = 'country-card-ruler';
        rulerSpan.textContent = c.rulerName + ' · ' + c.tierTitle;
        head.appendChild(rulerSpan);

        var desc = document.createElement('p');
        desc.className = 'country-card-oneliner';
        desc.textContent = c.oneLiner;

        card.appendChild(head);
        card.appendChild(desc);

        (function bindCardClick(cid) {
          card.addEventListener('click', function () { selectCountry(cid); });
        })(c.id);

        cardsWrap.appendChild(card);
      }

      var profile = _selectedCountryId ? Game.Session.getPublicCountryProfile(_selectedCountryId) : null;
      Game.UI._selectProfile.renderProfilePanel(
        profilePanel,
        profile,
        _pendingConfirm,
        function onReq() { _pendingConfirm = true; refreshSelectionViews(); },
        function onCancel() { _pendingConfirm = false; refreshSelectionViews(); },
        function onConfirm() {
          var res = Game.Session.confirmSelectCountry(_selectedCountryId, { difficulty: _selectedDifficulty });
          if (!res.ok) {
            statusDiv.innerHTML = '';
            var errBox = document.createElement('div');
            errBox.className = 'notice notice-error';
            errBox.textContent = '確立君位失敗：' + res.message;
            statusDiv.appendChild(errBox);
            return;
          }
          _pendingConfirm = false;
          if (typeof onStarted === 'function') { onStarted(res.startedGame, res.saveInfo); }
        }
      );
    }

    refreshSelectionViews();
  }

  Game.UI.renderSelectScreen = renderSelectScreen;
  Game.UI.renderGameStartPlaceholder = renderGameStartPlaceholder;
})(window.Game);
