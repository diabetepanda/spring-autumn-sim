/**
 * logic/ai_client.js
 * 設定頁專用的通用 OpenAI 相容格式 AI 連線測試、設定存取與本機每日請求計數（D-020）。
 * 安全規範（D-016）：
 * - 端點網址、API 金鑰與模型名稱只存在使用者瀏覽器 localStorage，絕不寫入專案檔案、存檔或輸出到主控台。
 * - 啟動時清除舊版 Gemini 專用鍵，不自動搬移（不碰其他無關鍵）。
 * - 依 PLAYABILITY_CHECK.md S6，此檔為 /logic 中唯二允許存取 localStorage 的檔案之一。
 * - Date 僅用於本機每日計數歸零（屬於本機估算，不等於服務商官方配額重置）。
 */
(function (Game) {
  'use strict';

  var LEGACY_KEYS = [
    'spring_autumn_gemini_api_key',
    'spring_autumn_gemini_model',
    'spring_autumn_gemini_daily_usage_v1'
  ];

  var KEY_ENDPOINT = 'spring_autumn_ai_endpoint';
  var KEY_API = 'spring_autumn_ai_api_key';
  var KEY_MODEL = 'spring_autumn_ai_model';
  var KEY_USAGE = 'spring_autumn_ai_daily_usage_v1';
  var REQUEST_TIMEOUT_MS = 12000;

  function getStorage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  function clearLegacyGeminiKeys() {
    var ls = getStorage();
    if (!ls) {
      return;
    }
    var i;
    for (i = 0; i < LEGACY_KEYS.length; i += 1) {
      try {
        ls.removeItem(LEGACY_KEYS[i]);
      } catch (err) {
        // 忽略瀏覽器儲存限制
      }
    }
  }

  // 載入時即清除舊版 Gemini 專用鍵，不自動搬移
  clearLegacyGeminiKeys();

  function getLocalDateString() {
    var d = new Date();
    var y = String(d.getFullYear());
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (m.length < 2) {
      m = '0' + m;
    }
    if (day.length < 2) {
      day = '0' + day;
    }
    return y + '-' + m + '-' + day;
  }

  function normalizeEndpoint(rawUrl) {
    return String(rawUrl || '').trim().replace(/\/+$/, '');
  }

  /**
   * 驗證端點網址：允許 https://，以及 http://localhost 與 http://127.0.0.1（本機模型用）；
   * 其他 http:// 或無效格式一律拒絕。
   */
  function validateEndpointUrl(rawUrl) {
    var cleaned = normalizeEndpoint(rawUrl);
    if (!cleaned) {
      return {
        ok: false,
        cleanedUrl: '',
        reason: '尚未填入端點網址，請先填入 OpenAI 相容端點（須以 https:// 開頭，或為 http://localhost / http://127.0.0.1 本機模型）。'
      };
    }

    var match = /^(https?):\/\/([^\/:?#]+)(?::\d+)?(?:[\/?#]|$)/i.exec(cleaned);
    if (!match) {
      return {
        ok: false,
        cleanedUrl: cleaned,
        reason: '端點網址格式不正確，須為完整的 https://（或本機 http://localhost / http://127.0.0.1）網址。'
      };
    }

    var protocol = match[1].toLowerCase();
    var host = match[2].toLowerCase();
    if (protocol === 'http' && host !== 'localhost' && host !== '127.0.0.1') {
      return {
        ok: false,
        cleanedUrl: cleaned,
        reason: '安全限制：非本機網址禁止使用未加密的 http://（僅允許 https://，以及本機開發用之 http://localhost 與 http://127.0.0.1）。'
      };
    }

    return {
      ok: true,
      cleanedUrl: cleaned,
      reason: null
    };
  }

  function saveSettings(endpointUrl, apiKey, modelName) {
    clearLegacyGeminiKeys();
    var ls = getStorage();
    if (!ls) {
      return false;
    }
    ls.setItem(KEY_ENDPOINT, normalizeEndpoint(endpointUrl));
    ls.setItem(KEY_API, String(apiKey || '').trim());
    ls.setItem(KEY_MODEL, String(modelName || '').trim());
    return true;
  }

  function loadSettings() {
    clearLegacyGeminiKeys();
    var ls = getStorage();
    if (!ls) {
      return { endpointUrl: '', apiKey: '', modelName: '' };
    }
    return {
      endpointUrl: ls.getItem(KEY_ENDPOINT) || '',
      apiKey: ls.getItem(KEY_API) || '',
      modelName: ls.getItem(KEY_MODEL) || ''
    };
  }

  function getDailyUsage() {
    var today = getLocalDateString();
    var ls = getStorage();
    if (!ls) {
      return { date: today, count: 0 };
    }
    var raw = ls.getItem(KEY_USAGE);
    if (!raw) {
      return { date: today, count: 0 };
    }
    try {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.date === today && typeof parsed.count === 'number') {
        return { date: today, count: parsed.count };
      }
    } catch (err) {
      // 格式異常則重新計數
    }
    var resetObj = { date: today, count: 0 };
    ls.setItem(KEY_USAGE, JSON.stringify(resetObj));
    return resetObj;
  }

  function incrementDailyUsage() {
    var current = getDailyUsage();
    var updated = {
      date: current.date,
      count: current.count + 1
    };
    var ls = getStorage();
    if (ls) {
      ls.setItem(KEY_USAGE, JSON.stringify(updated));
    }
    return updated;
  }

  /**
   * 設定頁通用 OpenAI 相容格式連線測試（POST {endpoint}/chat/completions）
   * @param {string} [overrideEndpoint]
   * @param {string} [overrideApiKey]
   * @param {string} [overrideModel]
   * @returns {Promise<Object>}
   */
  function testConnection(overrideEndpoint, overrideApiKey, overrideModel) {
    var saved = loadSettings();
    var rawEndpoint = overrideEndpoint !== undefined ? overrideEndpoint : saved.endpointUrl;
    var apiKey = String(overrideApiKey !== undefined ? overrideApiKey : saved.apiKey).trim();
    var modelName = String(overrideModel !== undefined ? overrideModel : saved.modelName).trim();

    var urlCheck = validateEndpointUrl(rawEndpoint);
    if (!urlCheck.ok) {
      return Promise.resolve({
        ok: false,
        category: 'INVALID_ENDPOINT',
        statusCode: null,
        title: '端點網址未通過驗證',
        detail: urlCheck.reason,
        usage: getDailyUsage()
      });
    }

    if (!apiKey) {
      return Promise.resolve({
        ok: false,
        category: 'VALIDATION_ERROR',
        statusCode: null,
        title: '尚未填入 API 金鑰',
        detail: '請先輸入您的 AI 服務 API 金鑰再測試連線（本次未發送請求）。',
        usage: getDailyUsage()
      });
    }

    if (!modelName) {
      return Promise.resolve({
        ok: false,
        category: 'VALIDATION_ERROR',
        statusCode: null,
        title: '尚未填入模型名稱',
        detail: '請先自行填入該 AI 服務支援的模型名稱再測試連線（本次未發送請求）。',
        usage: getDailyUsage()
      });
    }

    if (typeof fetch !== 'function') {
      return Promise.resolve({
        ok: false,
        category: 'OTHER_ERROR',
        statusCode: null,
        title: '瀏覽器不支援 fetch',
        detail: '目前瀏覽器環境缺少 fetch API，無法發起連線測試。',
        usage: getDailyUsage()
      });
    }

    // 正式送出請求前計入本機每日計數（D-010）
    var usageAfter = incrementDailyUsage();
    var endpointUrl = urlCheck.cleanedUrl + '/chat/completions';
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timerId = controller
      ? setTimeout(function () {
          controller.abort();
        }, REQUEST_TIMEOUT_MS)
      : null;

    var fetchOptions = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model: modelName,
        messages: [
          { role: 'user', content: '請僅回覆一個字：可' }
        ],
        max_tokens: 8
      })
    };
    if (controller) {
      fetchOptions.signal = controller.signal;
    }

    return fetch(endpointUrl, fetchOptions).then(
      function (res) {
        if (timerId !== null) {
          clearTimeout(timerId);
        }
        return res.text().then(function (rawBody) {
          return Game.AIClient._classifyHttpResponse(
            res, rawBody, apiKey, urlCheck.cleanedUrl, modelName, usageAfter
          );
        });
      },
      function (err) {
        if (timerId !== null) {
          clearTimeout(timerId);
        }
        return Game.AIClient._classifyFetchError(err, endpointUrl, usageAfter);
      }
    );
  }

  Game.AIClient.saveSettings = saveSettings;
  Game.AIClient.loadSettings = loadSettings;
  Game.AIClient.getDailyUsage = getDailyUsage;
  Game.AIClient.validateEndpointUrl = validateEndpointUrl;
  Game.AIClient.testConnection = testConnection;
})(window.Game);
