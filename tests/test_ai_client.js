/**
 * tests/test_ai_client.js
 * 通用 OpenAI 相容格式 AI 連線測試與金鑰不外洩驗證（D-020）：
 * 使用假網址與暫時模擬之 fetch / console，絕不連線任何真實外部服務，
 * 亦確保錯誤摘要與主控台輸出皆不含金鑰字串。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function runAiClientTests() {
    var fakeSecret = ['sk', 'mock', 'test', '9876543210'].join('-');
    var fakeEndpoint = 'https://fake-ai.invalid/v1/';
    var origFetch = globalScope.fetch;
    var origConsole = {
      log: globalScope.console && globalScope.console.log,
      warn: globalScope.console && globalScope.console.warn,
      error: globalScope.console && globalScope.console.error,
      info: globalScope.console && globalScope.console.info
    };
    var consoleCaptured = [];

    function capture(level) {
      return function () {
        var parts = [];
        var i;
        for (i = 0; i < arguments.length; i += 1) {
          parts.push(String(arguments[i]));
        }
        consoleCaptured.push(level + ':' + parts.join(' '));
      };
    }

    // 備份並還原 localStorage 中與 ai_client 相關的鍵，避免污染使用者本機設定
    var backupKeys = [
      'spring_autumn_ai_endpoint',
      'spring_autumn_ai_api_key',
      'spring_autumn_ai_model',
      'spring_autumn_ai_daily_usage_v1'
    ];
    var backupVals = {};
    backupKeys.forEach(function (k) {
      try {
        backupVals[k] = globalScope.localStorage ? globalScope.localStorage.getItem(k) : null;
      } catch (e) {
        backupVals[k] = null;
      }
    });

    if (globalScope.console) {
      globalScope.console.log = capture('log');
      globalScope.console.warn = capture('warn');
      globalScope.console.error = capture('error');
      globalScope.console.info = capture('info');
    }

    var scenarioResults = [];
    var fetchCallCount = 0;

    function restoreAll() {
      globalScope.fetch = origFetch;
      if (globalScope.console) {
        globalScope.console.log = origConsole.log;
        globalScope.console.warn = origConsole.warn;
        globalScope.console.error = origConsole.error;
        globalScope.console.info = origConsole.info;
      }
      backupKeys.forEach(function (k) {
        try {
          if (!globalScope.localStorage) {
            return;
          }
          if (backupVals[k] === null) {
            globalScope.localStorage.removeItem(k);
          } else {
            globalScope.localStorage.setItem(k, backupVals[k]);
          }
        } catch (e) {
          // 忽略
        }
      });
    }

    // 1. 非本機 http:// 必須被拒絕且不觸發 fetch
    var p1 = Game.AIClient.testConnection('http://example.com/v1', fakeSecret, 'test-model').then(function (r1) {
      scenarioResults.push({
        name: '拒絕非本機 http:// 網址',
        pass: !r1.ok && r1.category === 'INVALID_ENDPOINT' && fetchCallCount === 0 && r1.detail.indexOf(fakeSecret) === -1
      });

      // 2. 假端點回傳 HTTP 500 含金鑰文字時，摘要必須完全遮蔽金鑰
      globalScope.fetch = function (url, opts) {
        fetchCallCount += 1;
        var hasCorrectUrl = url === 'https://fake-ai.invalid/v1/chat/completions';
        var hasBearer = opts && opts.headers && opts.headers.Authorization === ('Bearer ' + fakeSecret);
        return Promise.resolve({
          ok: false,
          status: 500,
          text: function () {
            return Promise.resolve(JSON.stringify({
              error: { message: 'upstream failed with key ' + fakeSecret + ' and Bearer ' + fakeSecret }
            }));
          }
        }).then(function (res) {
          res._verified = hasCorrectUrl && hasBearer;
          return res;
        });
      };

      return Game.AIClient.testConnection(fakeEndpoint, fakeSecret, 'test-model');
    }).then(function (r2) {
      var noLeak2 = (r2.title + ' ' + r2.detail).indexOf(fakeSecret) === -1;
      scenarioResults.push({
        name: 'HTTP 500 歸類為過載故障且錯誤摘要絕不含金鑰',
        pass: !r2.ok && r2.category === 'SERVICE_OVERLOAD' && r2.title === '服務暫時過載或故障，請稍後重試' &&
          r2.statusCode === 500 && r2.detail.indexOf('upstream failed') !== -1 && noLeak2
      });

      // 3. HTTP 400 且錯誤訊息提到 model -> INVALID_MODEL（且不含金鑰）
      globalScope.fetch = function () {
        return Promise.resolve({
          ok: false,
          status: 400,
          text: function () {
            return Promise.resolve(JSON.stringify({
              error: { message: 'Invalid model id for ' + fakeSecret }
            }));
          }
        });
      };
      return Game.AIClient.testConnection('http://127.0.0.1:11434/v1', fakeSecret, 'bad-model');
    }).then(function (r3) {
      var noLeak3 = (r3.title + ' ' + r3.detail).indexOf(fakeSecret) === -1;
      scenarioResults.push({
        name: '本機 http://127.0.0.1 允許且 400 model 歸類為模型錯誤',
        pass: !r3.ok && r3.category === 'INVALID_MODEL' && r3.title === '模型名稱錯誤或不存在' &&
          r3.detail.indexOf('Invalid model id') !== -1 && noLeak3
      });

      // 4. 陣列格式錯誤 [{"error":{...}}]（模擬 Gemini OpenAI 相容端點 400 模型錯誤）
      globalScope.fetch = function () {
        return Promise.resolve({
          ok: false,
          status: 400,
          text: function () {
            return Promise.resolve(JSON.stringify([
              { error: { code: 400, message: 'models/wrong-name is not found for API key ' + fakeSecret, status: 'INVALID_ARGUMENT' } }
            ]));
          }
        });
      };
      return Game.AIClient.testConnection(fakeEndpoint, fakeSecret, 'wrong-name');
    }).then(function (r4arr) {
      var noLeakArr = (r4arr.title + ' ' + r4arr.detail).indexOf(fakeSecret) === -1;
      scenarioResults.push({
        name: '陣列格式錯誤（400 提及 model）解析摘要並歸類為模型錯誤',
        pass: !r4arr.ok && r4arr.category === 'INVALID_MODEL' && r4arr.title === '模型名稱錯誤或不存在' &&
          r4arr.detail.indexOf('models/wrong-name is not found') !== -1 && noLeakArr
      });

      // 5. HTTP 503 陣列格式過載錯誤 -> SERVICE_OVERLOAD 且附摘要
      globalScope.fetch = function () {
        return Promise.resolve({
          ok: false,
          status: 503,
          text: function () {
            return Promise.resolve(JSON.stringify([
              { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } }
            ]));
          }
        });
      };
      return Game.AIClient.testConnection(fakeEndpoint, fakeSecret, 'test-model');
    }).then(function (r503) {
      scenarioResults.push({
        name: 'HTTP 503 歸類為服務暫時過載或故障並附訊息摘要',
        pass: !r503.ok && r503.category === 'SERVICE_OVERLOAD' && r503.statusCode === 503 &&
          r503.title === '服務暫時過載或故障，請稍後重試' && r503.detail.indexOf('The model is overloaded') !== -1
      });

      // 6. 非 JSON 原文回應（超過 200 字含金鑰）-> 截取前 200 字並遮蔽金鑰
      var longRaw = 'PLAIN_ERR_' + fakeSecret + '_' + new Array(240).join('X');
      globalScope.fetch = function () {
        return Promise.resolve({
          ok: false,
          status: 418,
          text: function () {
            return Promise.resolve(longRaw);
          }
        });
      };
      return Game.AIClient.testConnection(fakeEndpoint, fakeSecret, 'test-model');
    }).then(function (rRaw) {
      var noLeakRaw = (rRaw.title + ' ' + rRaw.detail).indexOf(fakeSecret) === -1;
      var msgMatch = rRaw.detail.match(/（伺服器訊息：([\s\S]*)）/);
      var extractedLen = msgMatch ? msgMatch[1].length : 0;
      scenarioResults.push({
        name: '非 JSON 錯誤回傳原文前 200 字並遮蔽金鑰',
        pass: !rRaw.ok && rRaw.category === 'OTHER_ERROR' && noLeakRaw && extractedLen > 0 && extractedLen <= 200
      });

      // 7. TypeError 觸發 no-cors 探測（不帶金鑰且不計入次數）
      var usageBefore = Game.AIClient.getDailyUsage().count;
      var probeClean = false;
      globalScope.fetch = function (url, opts) {
        if (opts && opts.mode === 'no-cors') {
          probeClean = !opts.headers;
          return Promise.resolve({ type: 'opaque' });
        }
        var err = new TypeError('Failed to fetch');
        return Promise.reject(err);
      };
      return Game.AIClient.testConnection('https://fake-cors.invalid/v1', fakeSecret, 'm1').then(function (r4) {
        var usageAfter = Game.AIClient.getDailyUsage().count;
        scenarioResults.push({
          name: 'TypeError 觸發 no-cors 探測不帶金鑰且不重複計次',
          pass: !r4.ok && r4.category === 'CORS_BLOCKED' && probeClean && (usageAfter - usageBefore === 1)
        });
      });
    });

    return p1.then(
      function () {
        var consoleLeak = consoleCaptured.some(function (line) {
          return line.indexOf(fakeSecret) !== -1;
        });
        restoreAll();
        var allPass = !consoleLeak && scenarioResults.every(function (s) { return s.pass; });
        return {
          pass: allPass,
          consoleLeak: consoleLeak,
          scenarios: scenarioResults
        };
      },
      function (err) {
        restoreAll();
        return {
          pass: false,
          consoleLeak: true,
          scenarios: scenarioResults.concat([{ name: '未預期異常：' + String(err), pass: false }])
        };
      }
    );
  }

  globalScope.GameTestAiClient = {
    runAiClientTests: runAiClientTests
  };
})(window);
