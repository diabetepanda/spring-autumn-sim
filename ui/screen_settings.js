/**
 * ui/screen_settings.js
 * 設定頁與通用 OpenAI 相容格式 AI 服務連線測試介面（D-020）。
 * - 端點網址、API 金鑰（密碼樣式）、模型名稱三欄只存在瀏覽器 localStorage。
 * - 不做內建服務清單；提示文字僅標明範例。
 * - 顯示「今日已使用請求次數（本機計數）」。
 */
(function (Game) {
  'use strict';

  function renderSettingsScreen(root) {
    root.innerHTML = '';

    var settings = Game.AIClient.loadSettings();
    var usage = Game.AIClient.getDailyUsage();

    var panel = document.createElement('div');
    panel.className = 'panel settings-form';

    var h2 = document.createElement('h2');
    h2.style.marginTop = '0';
    h2.textContent = 'AI 服務設定與連線測試（OpenAI 相容格式）';
    panel.appendChild(h2);

    var modeBox = document.createElement('div');
    modeBox.className = 'notice';
    modeBox.textContent = '決策模式（D-031）：目前為「規則模式」（無需 AI 即可完整遊玩；AI 決策模式與自由輸入命令將於第四階段 B 開放）。';
    panel.appendChild(modeBox);

    var usageBox = document.createElement('div');
    usageBox.className = 'notice';
    function updateUsageDisplay(u) {
      usageBox.textContent = '今日已使用請求次數（本機計數，依本機日期 ' + u.date + ' 歸零）：' + u.count + ' 次。' +
        '說明：此為本機估算次數，不等於各服務商官方額度重置時間；每次正式連線測試皆計入 1 次。';
    }
    updateUsageDisplay(usage);
    panel.appendChild(usageBox);

    var epRow = document.createElement('div');
    epRow.className = 'form-row';
    var epLbl = document.createElement('label');
    epLbl.setAttribute('for', 'ai-endpoint-url');
    epLbl.textContent = '端點網址（OpenAI 相容基礎網址，將發送 POST {網址}/chat/completions）：';
    var epInput = document.createElement('input');
    epInput.type = 'text';
    epInput.id = 'ai-endpoint-url';
    epInput.placeholder = '範例：Gemini https://generativelanguage.googleapis.com/v1beta/openai 或 OpenRouter https://openrouter.ai/api/v1';
    epInput.value = settings.endpointUrl;
    var epHint = document.createElement('div');
    epHint.className = 'form-hint';
    epHint.textContent = '範例：Gemini 為 https://generativelanguage.googleapis.com/v1beta/openai ；OpenRouter 為 https://openrouter.ai/api/v1 。僅允許 https://，或本機模型之 http://localhost / http://127.0.0.1。';
    epRow.appendChild(epLbl);
    epRow.appendChild(epInput);
    epRow.appendChild(epHint);
    panel.appendChild(epRow);

    var keyRow = document.createElement('div');
    keyRow.className = 'form-row';
    var keyLbl = document.createElement('label');
    keyLbl.setAttribute('for', 'ai-api-key');
    keyLbl.textContent = 'API 金鑰（僅儲存於本機瀏覽器 localStorage）：';
    var keyInput = document.createElement('input');
    keyInput.type = 'password';
    keyInput.id = 'ai-api-key';
    keyInput.autocomplete = 'off';
    keyInput.placeholder = '請貼上所選 AI 服務之 API 金鑰';
    keyInput.value = settings.apiKey;
    var keyHint = document.createElement('div');
    keyHint.className = 'form-hint';
    keyHint.textContent = '金鑰採密碼遮罩顯示，不會寫入遊戲存檔或匯出檔，亦不會輸出至開發者主控台。';
    keyRow.appendChild(keyLbl);
    keyRow.appendChild(keyInput);
    keyRow.appendChild(keyHint);
    panel.appendChild(keyRow);

    var modelRow = document.createElement('div');
    modelRow.className = 'form-row';
    var modelLbl = document.createElement('label');
    modelLbl.setAttribute('for', 'ai-model-name');
    modelLbl.textContent = '模型名稱（由使用者自行填寫，不寫死預設模型）：';
    var modelInput = document.createElement('input');
    modelInput.type = 'text';
    modelInput.id = 'ai-model-name';
    modelInput.placeholder = '請填入所選 AI 服務提供之模型名稱';
    modelInput.value = settings.modelName;
    var modelHint = document.createElement('div');
    modelHint.className = 'form-hint';
    modelHint.textContent = '請依您所選用的 AI 服務目前提供之模型代號自行輸入。';
    modelRow.appendChild(modelLbl);
    modelRow.appendChild(modelInput);
    modelRow.appendChild(modelHint);
    panel.appendChild(modelRow);

    var btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '10px';
    btnRow.style.marginBottom = '14px';

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-secondary';
    saveBtn.textContent = '儲存設定';

    var testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.className = 'btn btn-primary';
    testBtn.textContent = '測試連線';

    btnRow.appendChild(saveBtn);
    btnRow.appendChild(testBtn);
    panel.appendChild(btnRow);

    var resultBox = document.createElement('div');
    panel.appendChild(resultBox);

    saveBtn.addEventListener('click', function () {
      var savedOk = Game.AIClient.saveSettings(epInput.value, keyInput.value, modelInput.value);
      resultBox.innerHTML = '';
      var msg = document.createElement('div');
      msg.className = savedOk ? 'notice notice-success' : 'notice notice-error';
      msg.textContent = savedOk
        ? '已將端點網址、API 金鑰與模型名稱儲存至本機瀏覽器 localStorage。'
        : '無法寫入 localStorage，請檢查瀏覽器隱私或儲存空間設定。';
      resultBox.appendChild(msg);
    });

    testBtn.addEventListener('click', function () {
      Game.AIClient.saveSettings(epInput.value, keyInput.value, modelInput.value);
      testBtn.disabled = true;
      resultBox.innerHTML = '';
      var waiting = document.createElement('div');
      waiting.className = 'notice';
      waiting.textContent = '正在向 AI 服務端點測試連線，請稍候...';
      resultBox.appendChild(waiting);

      Game.AIClient.testConnection(epInput.value, keyInput.value, modelInput.value).then(function (res) {
        testBtn.disabled = false;
        if (res.usage) {
          updateUsageDisplay(res.usage);
        }
        resultBox.innerHTML = '';
        var box = document.createElement('div');
        box.className = res.ok ? 'notice notice-success' : 'notice notice-error';

        var titleEl = document.createElement('div');
        titleEl.style.fontWeight = 'bold';
        titleEl.textContent = '測試結果：' + res.title +
          (res.statusCode !== null ? '（代碼 ' + res.statusCode + '）' : '');

        var detailEl = document.createElement('div');
        detailEl.style.marginTop = '4px';
        detailEl.textContent = res.detail;

        box.appendChild(titleEl);
        box.appendChild(detailEl);
        resultBox.appendChild(box);
      });
    });

    root.appendChild(panel);
  }

  Game.UI.renderSettingsScreen = renderSettingsScreen;
})(window.Game);
