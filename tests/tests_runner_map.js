/**
 * tests/tests_runner_map.js
 * D-029 測試 28 獨立串接器：包覆 GameTestReport.renderReport，
 * 不增加 tests/tests_runner.js 與 tests/tests_report.js 的行數。
 */
(function (globalScope) {
  'use strict';

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function renderTest28Html(t28) {
    if (!t28) { return ''; }
    var p = t28.perception || {};
    var h = [];
    h.push('<section class="card"><h2>測試 28：D-029 策略領土地圖升級驗證</h2><ul>');
    h.push('<li>節點落於自家分區格（200 種子共 ' + t28.totalNodesChecked + ' 節點，格外 ' + t28.nodeOutsideCount + ' 個） → <strong class="' + (t28.allNodesInCellOk ? 'ok' : 'fail') + '">' + (t28.allNodesInCellOk ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>同種子重畫兩次 SVG 字串完全相同 → <strong class="' + (t28.svgDetOk ? 'ok' : 'fail') + '">' + (t28.svgDetOk ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>worldHash 前後不變（<code>' + esc(t28.worldHashBefore) + '</code> === <code>' + esc(t28.worldHashAfter) + '</code>） → <strong class="' + (t28.worldHashUnchanged ? 'ok' : 'fail') + '">' + (t28.worldHashUnchanged ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>地圖輸入資料零真相鍵 → <strong class="' + (t28.zeroTruthKeysOk ? 'ok' : 'fail') + '">' + (t28.zeroTruthKeysOk ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>200 種子渲染不拋錯（錯誤 ' + t28.renderErrors + ' 次；平均耗時 <strong>' + t28.avgMs.toFixed(2) + ' ms</strong>、最大耗時 <strong>' + t28.maxMs.toFixed(2) + ' ms</strong>） → <strong class="' + (t28.batch200Ok ? 'ok' : 'fail') + '">' + (t28.batch200Ok ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>國名與國都名外框零重疊（200 種子重疊數 ' + t28.totalOverlaps + '） → <strong class="' + (t28.zeroOverlapOk ? 'ok' : 'fail') + '">' + (t28.zeroOverlapOk ? '通過' : '失敗') + '</strong></li>');
    h.push('<li>遠方叛變認知延遲（' + esc(p.farCountryId || '-') + ' → 新國 ' + esc(p.newCountryName || '-') + '(' + esc(p.newCountryId || '-') + ')，延遲 ' + (p.delayMonths || 0) + ' 月；抵達前隱藏=' + p.beforeHiddenOk + '、抵達後顯示=' + p.afterVisibleOk + '、新國著色與雙高亮=' + p.renderNewOk + '） → <strong class="' + (p.pass ? 'ok' : 'fail') + '">' + (p.pass ? '通過' : '失敗') + '</strong></li>');
    h.push('</ul></section>');
    return h.join('');
  }

  var origReport = globalScope.GameTestReport;
  if (origReport && typeof origReport.renderReport === 'function') {
    var baseRender = origReport.renderReport;
    origReport.renderReport = function (root, results) {
      if (!globalScope.GameTestMapUpgrade) {
        baseRender(root, results);
        return;
      }
      root.textContent = '正在執行測試 28（D-029 地圖 200 種子渲染與防重疊驗證 0 / 200）...';
      globalScope.GameTestMapUpgrade.runTest28MapUpgradeAsync(
        function (done, total) {
          root.textContent = '正在執行測試 28（D-029 地圖 200 種子渲染與防重疊驗證 ' + done + ' / ' + total + '）...';
        },
        function (t28) {
          var merged = results.testsSummary.concat([
            { id: 28, name: 'D-029：策略領土地圖（Voronoi、決定性、零重疊、認知延遲、200 種子測時）', pass: t28.pass }
          ]);
          var nextRes = Object.assign({}, results, {
            testsSummary: merged,
            passedTotal: merged.filter(function (x) { return x.pass; }).length,
            t28: t28
          });
          baseRender(root, nextRes);
          var wrap = document.createElement('div');
          wrap.innerHTML = renderTest28Html(t28);
          if (wrap.firstChild) {
            root.appendChild(wrap.firstChild);
          }
        }
      );
    };
  }
})(window);
