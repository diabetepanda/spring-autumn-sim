/**
 * logic/ai_errors.js
 * 由 logic/ai_client.js 拆出之純輔助模組：
 * 負責 API 金鑰去敏、錯誤內容解析（物件與陣列格式）、HTTP 狀態分類與 CORS／網路探測。
 * 本檔不存取瀏覽器儲存空間、不使用日期物件、不存取 DOM。
 */
(function (Game) {
  'use strict';

  function scrubSecret(text, apiKey) {
    var out = String(text || '');
    if (apiKey && apiKey.length > 0) {
      out = out.split(apiKey).join('[已遮蔽金鑰]');
    }
    out = out.replace(/Bearer\s+[^\s"']+/gi, 'Bearer [已遮蔽金鑰]');
    out = out.replace(/(AIza[0-9A-Za-z_-]{12,}|sk-or-[0-9A-Za-z_-]{12,}|sk-[0-9A-Za-z_-]{12,}|gsk_[0-9A-Za-z_-]{12,})/g, '[已遮蔽金鑰]');
    return out;
  }

  function extractErrorMessage(rawBody, apiKey) {
    var extracted = '';
    try {
      var json = JSON.parse(rawBody);
      var item = Array.isArray(json) ? json[0] : json;
      if (item && item.error && item.error.message) {
        extracted = String(item.error.message);
      } else if (item && typeof item.error === 'string') {
        extracted = item.error;
      } else if (item && item.message) {
        extracted = String(item.message);
      }
    } catch (e) {
      extracted = '';
    }
    var source = extracted || String(rawBody || '').trim();
    if (!source) {
      return '';
    }
    return scrubSecret(source, apiKey).slice(0, 200);
  }

  /**
   * 第一次 fetch 拋出 TypeError 時，對同一網址發送一次不帶金鑰的 no-cors 探測（不計入每日次數）
   */
  function probeCorsVsNetwork(url) {
    return fetch(url, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store'
    }).then(
      function (probeRes) {
        if (probeRes && probeRes.type === 'opaque') {
          return {
            ok: false,
            category: 'CORS_BLOCKED',
            statusCode: null,
            title: '被 CORS 擋',
            detail: '網路可連通目標伺服器，但瀏覽器安全策略阻擋直接讀取回應（常見於直接以 file:// 開啟本機網頁，或該 AI 服務未開放瀏覽器跨網域存取）。'
          };
        }
        return {
          ok: false,
          category: 'CORS_OR_NETWORK_UNKNOWN',
          statusCode: null,
          title: 'CORS 或網路問題（無法區分）',
          detail: '探測取得非預期回應型別，無法區分是被 CORS 攔截或網路異常所致。'
        };
      },
      function () {
        return {
          ok: false,
          category: 'NETWORK_ERROR',
          statusCode: null,
          title: '網路失敗',
          detail: '無法連線至所填端點伺服器（探測請求同樣失敗），請檢查網址、網路連線、本機模型服務是否啟動或防火牆設定。'
        };
      }
    );
  }

  function classifyHttpResponse(res, rawBody, apiKey, cleanedUrl, modelName, usageAfter) {
    var safeErrMsg = extractErrorMessage(rawBody, apiKey);
    var msgSuffix = safeErrMsg ? '（伺服器訊息：' + safeErrMsg + '）' : '';

    if (res.ok) {
      return {
        ok: true,
        category: 'SUCCESS',
        statusCode: res.status,
        title: '連線成功',
        detail: '已成功連線至「' + cleanedUrl + '」並以模型「' + modelName + '」取得回應（HTTP ' + res.status + '）。',
        usage: usageAfter
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        category: 'INVALID_KEY',
        statusCode: res.status,
        title: '金鑰無效或權限不足',
        detail: '伺服器回傳 HTTP ' + res.status + '：請檢查 API 金鑰是否複製完整、是否具備該模型權限或額度是否已耗盡' + msgSuffix + '。',
        usage: usageAfter
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        category: 'RATE_LIMIT',
        statusCode: 429,
        title: '請求過於頻繁（限流 429）',
        detail: '伺服器回傳 HTTP 429：已觸及該 AI 服務的每分鐘或每日請求額度上限，請稍候再試' + msgSuffix + '。',
        usage: usageAfter
      };
    }

    if (res.status === 404 || (res.status === 400 && /model/i.test(safeErrMsg))) {
      return {
        ok: false,
        category: 'INVALID_MODEL',
        statusCode: res.status,
        title: '模型名稱錯誤或不存在',
        detail: '伺服器回傳 HTTP ' + res.status + '：請確認模型名稱「' + modelName + '」拼字與該端點是否相符' + msgSuffix + '。',
        usage: usageAfter
      };
    }

    if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) {
      return {
        ok: false,
        category: 'SERVICE_OVERLOAD',
        statusCode: res.status,
        title: '服務暫時過載或故障，請稍後重試',
        detail: '伺服器回傳 HTTP ' + res.status + '：AI 服務端目前暫時過載或故障，請稍後重試' + msgSuffix + '。',
        usage: usageAfter
      };
    }

    return {
      ok: false,
      category: 'OTHER_ERROR',
      statusCode: res.status,
      title: '其他錯誤（HTTP ' + res.status + '）',
      detail: '伺服器回傳錯誤代碼 HTTP ' + res.status + msgSuffix + '。',
      usage: usageAfter
    };
  }

  function classifyFetchError(err, endpointUrl, usageAfter) {
    if (err && err.name === 'AbortError') {
      return {
        ok: false,
        category: 'NETWORK_ERROR',
        statusCode: null,
        title: '網路失敗（連線逾時）',
        detail: '連線請求超過 12 秒未獲回應，請檢查網路連線品質或端點服務是否正常運作。',
        usage: usageAfter
      };
    }
    if (err && err.name === 'TypeError') {
      return probeCorsVsNetwork(endpointUrl).then(function (probeResult) {
        probeResult.usage = usageAfter;
        return probeResult;
      });
    }
    return {
      ok: false,
      category: 'CORS_OR_NETWORK_UNKNOWN',
      statusCode: null,
      title: 'CORS 或網路問題（無法區分）',
      detail: '發生非預期連線異常，無法區分是否遭 CORS 攔截或網路中斷。',
      usage: usageAfter
    };
  }

  Game.AIClient.scrubSecret = scrubSecret;
  Game.AIClient._extractErrorMessage = extractErrorMessage;
  Game.AIClient._classifyHttpResponse = classifyHttpResponse;
  Game.AIClient._classifyFetchError = classifyFetchError;
})(window.Game);
