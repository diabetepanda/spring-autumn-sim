/**
 * ui/screen_select.js
 * 選國畫面與「遊戲開始」佔位畫面（樸素版，無動畫，不標示難度）。
 * 僅透過 Game.Session 讀取公開資料與操作選國確認。
 */
(function (Game) {
  'use strict';

  var _selectedCountryId = null;
  var _pendingConfirm = false;

  function renderGameStartPlaceholder(root, startedData, saveInfo, onResetToSelect) {
    root.innerHTML = '';

    var card = document.createElement('div');
    card.className = 'panel placeholder-screen';

    var h2 = document.createElement('h2');
    h2.textContent = '遊戲開始（第一階段佔位畫面）';
    card.appendChild(h2);

    var pIntro = document.createElement('p');
    pIntro.textContent = '您已正式即位為「' + startedData.playerCountryName + '國」國君（' +
      startedData.rulerName + '），時值第 ' + startedData.year + ' 年 ' + startedData.month + ' 月（開局春季）。';
    card.appendChild(pIntro);

    var infoList = document.createElement('ul');
    infoList.className = 'profile-list';

    var items = [
      '輸入種子：' + startedData.inputSeed,
      '實際採用種子：' + startedData.actualSeed,
      '重生次數：第 ' + startedData.attempt + ' 次',
      '後續回合推進、事件與大臣系統將於第二至第六階段實作。'
    ];
    if (saveInfo && saveInfo.checksum) {
      items.push('初始存檔檢查碼：' + saveInfo.checksum + '（大小 ' + saveInfo.sizeBytes + ' 位元組）');
      if (saveInfo.sizeWarning) {
        items.push('警告：存檔大小超過 4MB 上限。');
      }
    }

    var i;
    for (i = 0; i < items.length; i += 1) {
      var li = document.createElement('li');
      li.textContent = items[i];
      infoList.appendChild(li);
    }
    card.appendChild(infoList);

    var btnRow = document.createElement('div');
    btnRow.style.marginTop = '16px';
    var clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn btn-secondary';
    clearBtn.textContent = '清除本機存檔並重新選國';
    clearBtn.addEventListener('click', function () {
      _pendingConfirm = false;
      _selectedCountryId = null;
      if (typeof onResetToSelect === 'function') {
        onResetToSelect();
      }
    });
    btnRow.appendChild(clearBtn);
    card.appendChild(btnRow);

    root.appendChild(card);
  }

  function renderProfilePanel(container, profile, onRequestConfirm, onCancelConfirm, onExecuteConfirm) {
    container.innerHTML = '';

    if (!profile) {
      var emptyMsg = document.createElement('p');
      emptyMsg.textContent = '請點選左側地圖節點或上方國家卡片，以查閱各國公開背景檔案。';
      container.appendChild(emptyMsg);
      return;
    }

    var title = document.createElement('h3');
    title.textContent = profile.name + '國（君主：' + profile.rulerName + ' · ' + profile.tierTitle + '）';
    container.appendChild(title);

    function addBlock(labelText, bodyTextOrList) {
      var block = document.createElement('div');
      block.className = 'profile-block';
      var lbl = document.createElement('div');
      lbl.className = 'profile-label';
      lbl.textContent = labelText;
      block.appendChild(lbl);

      if (Array.isArray(bodyTextOrList)) {
        var ul = document.createElement('ul');
        ul.className = 'profile-list';
        var i;
        for (i = 0; i < bodyTextOrList.length; i += 1) {
          var li = document.createElement('li');
          li.textContent = bodyTextOrList[i];
          ul.appendChild(li);
        }
        block.appendChild(ul);
      } else {
        var div = document.createElement('div');
        div.style.fontSize = '14px';
        div.textContent = bodyTextOrList;
        block.appendChild(div);
      }
      container.appendChild(block);
    }

    addBlock('一句話處境', profile.oneLiner);
    addBlock('基本盤與地理', profile.basicSummary);
    addBlock('政治地位', profile.politicalStatus);

    var treatyTexts = [];
    var i;
    for (i = 0; i < profile.relations.length; i += 1) {
      var r = profile.relations[i];
      if (r.type === 'alliance' || r.type === 'marriage' || r.type === 'hostage') {
        treatyTexts.push(r.label);
      }
    }
    if (treatyTexts.length === 0) {
      treatyTexts.push('尚無公開記載之盟約、聯姻或質子。');
    }
    addBlock('盟約與交好', treatyTexts);
    addBlock('世仇與外部威脅', profile.threats);
    addBlock('內部表面隱憂', profile.internalConcerns);

    if (!_pendingConfirm) {
      var chooseBtn = document.createElement('button');
      chooseBtn.type = 'button';
      chooseBtn.className = 'btn btn-primary';
      chooseBtn.textContent = '選擇此國（' + profile.name + '國）';
      chooseBtn.addEventListener('click', onRequestConfirm);
      container.appendChild(chooseBtn);
    } else {
      var box = document.createElement('div');
      box.className = 'confirm-box';

      var warn = document.createElement('p');
      warn.style.margin = '0 0 10px';
      warn.textContent = '【不可逆確認】確定執掌「' + profile.name + '國」嗎？選定並寫入存檔後不可悔棋或臨時改選他國。';
      box.appendChild(warn);

      var btnWrap = document.createElement('div');
      btnWrap.style.display = 'flex';
      btnWrap.style.gap = '8px';

      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn btn-primary';
      okBtn.textContent = '確認即位並開始';
      okBtn.addEventListener('click', onExecuteConfirm);

      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary';
      cancelBtn.textContent = '返回再看看';
      cancelBtn.addEventListener('click', onCancelConfirm);

      btnWrap.appendChild(okBtn);
      btnWrap.appendChild(cancelBtn);
      box.appendChild(btnWrap);
      container.appendChild(box);
    }
  }

  /**
   * 繪製選國主畫面
   */
  function renderSelectScreen(root, onStarted) {
    root.innerHTML = '';

    var meta = Game.Session.getWorldMeta();
    var mapView = Game.Session.getPublicMap();
    var countries = Game.Session.getPublicCountryList();

    if (!_selectedCountryId && countries.length > 0) {
      _selectedCountryId = countries[0].id;
    }

    // 1. 頂部種子工具列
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
      var res = Game.Session.generateWorld(seedInput.value);
      if (!res.ok) {
        renderSelectScreen(root, onStarted);
        return;
      }
      renderSelectScreen(root, onStarted);
    });

    randomSeedBtn.addEventListener('click', function () {
      var nextSeed = Game.RNG.hashSeed((meta ? meta.actualSeed : 'SEED') + ':next');
      _selectedCountryId = null;
      _pendingConfirm = false;
      Game.Session.generateWorld(nextSeed.slice(0, 10));
      renderSelectScreen(root, onStarted);
    });

    if (!meta) {
      return;
    }

    // 2. 主版面：左（地圖 + 公開檔案） / 右（國家卡片清單）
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
          card.addEventListener('click', function () {
            selectCountry(cid);
          });
        })(c.id);

        cardsWrap.appendChild(card);
      }

      var profile = _selectedCountryId ? Game.Session.getPublicCountryProfile(_selectedCountryId) : null;
      renderProfilePanel(
        profilePanel,
        profile,
        function onReq() {
          _pendingConfirm = true;
          refreshSelectionViews();
        },
        function onCancel() {
          _pendingConfirm = false;
          refreshSelectionViews();
        },
        function onConfirm() {
          var res = Game.Session.confirmSelectCountry(_selectedCountryId);
          if (!res.ok) {
            statusDiv.innerHTML = '';
            var errBox = document.createElement('div');
            errBox.className = 'notice notice-error';
            errBox.textContent = '確立君位失敗：' + res.message;
            statusDiv.appendChild(errBox);
            return;
          }
          _pendingConfirm = false;
          if (typeof onStarted === 'function') {
            onStarted(res.startedGame, res.saveInfo);
          }
        }
      );
    }

    refreshSelectionViews();
  }

  Game.UI.renderSelectScreen = renderSelectScreen;
  Game.UI.renderGameStartPlaceholder = renderGameStartPlaceholder;
})(window.Game);
