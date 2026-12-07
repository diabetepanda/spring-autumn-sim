/* tests/node_run.js
 * 用 Node 無頭執行 tests/tests.html 的既有腳本順序（不改任何測試判定）。
 * 版面測試 44 在 jsdom 下會真的跑；若未安裝 jsdom 則直接結束。
 * 用法：node tests/node_run.js
 */
var fs = require('fs');
var path = require('path');

var jsdom;
try {
  jsdom = require('jsdom');
} catch (err) {
  console.error('需要 jsdom 才能無頭執行（npm install jsdom）。');
  process.exit(2);
}

var ROOT = path.resolve(__dirname, '..');
var dom = new jsdom.JSDOM('<!DOCTYPE html><html><body><div id="test-report-root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
  runScripts: 'dangerously'
});
var window = dom.window;
window.fetch = function () {
  return Promise.reject(new Error('harness-no-network'));
};

function scriptSrcs(htmlPath) {
  var html = fs.readFileSync(htmlPath, 'utf8');
  var out = [];
  var re = /<script src="([^"]+)"><\/script>/g;
  var m;
  while ((m = re.exec(html))) { out.push(m[1]); }
  return out;
}

function absOf(rel) {
  if (rel.indexOf('../') === 0) { return path.resolve(ROOT, rel.slice(3)); }
  if (rel.indexOf('logic/') === 0 || rel.indexOf('ui/') === 0) { return path.resolve(ROOT, rel); }
  return path.resolve(ROOT, 'tests', rel);
}

function load(rel) {
  var abs = absOf(rel);
  var code = fs.readFileSync(abs, 'utf8');
  window.__loadErr = '';
  var scriptEl = window.document.createElement('script');
  scriptEl.textContent = 'try {\n' + code + '\n} catch (e) { window.__loadErr = (e && e.stack) ? e.stack : String(e); }';
  window.document.body.appendChild(scriptEl);
  if (window.__loadErr) {
    console.error('載入失敗 ' + rel);
    console.error(window.__loadErr);
    process.exit(1);
  }
}

var logic = scriptSrcs(path.join(ROOT, 'index.html')).filter(function (s) { return s.indexOf('logic/') === 0; });
var testList = scriptSrcs(path.join(ROOT, 'tests/tests.html'));

logic.forEach(load);

var captured = { t43: null };
testList.forEach(function (rel) {
  if (rel.indexOf('../logic/') === 0) { return; }
  if (rel.indexOf('tests_runner.js') !== -1 && rel.indexOf('tests_runner_') === -1) { return; }
  if (rel.indexOf('tests_report.js') !== -1) {
    load(rel);
    var orig = window.GameTestReport.renderReport;
    window.GameTestReport.renderReport = function (root, data) {
      var summary = (data && data.testsSummary) ? data.testsSummary : [];
      var failed = summary.filter(function (r) { return !r.pass; });
      var t16 = data && data.p2 ? data.p2.t16 : null;
      var t25 = data && data.p3 ? data.p3.t25 : null;
      var t28 = data ? data.t28 : null;
      var payload = {
        passed: summary.filter(function (r) { return r.pass; }).length,
        total: summary.length,
        failed: failed.map(function (r) { return { id: r.id, name: r.name }; }),
        rows: summary.map(function (r) { return { id: r.id, pass: r.pass, name: r.name }; }),
        t16: t16 ? {
          pass: t16.pass,
          avgEventsPerYear: t16.avgEventsPerYear,
          avgFastForwardMonths: t16.avgFastForwardMonths,
          maxSaveBytes: t16.maxSaveBytes
        } : null,
        t25: t25 ? {
          pass: t25.pass,
          playerPassiveMax: t25.playerPassiveMax,
          maxRebelsSingleCountry: t25.maxRebelsSingleCountry,
          maxSaveBytes: t25.maxSaveBytes
        } : null,
        t28: t28 ? {
          pass: t28.pass,
          totalOverlaps: t28.totalOverlaps
        } : null,
        t43: captured.t43
      };
      fs.writeFileSync('/tmp/suite-results.json', JSON.stringify(payload, null, 2));
      console.log('SUITE ' + payload.passed + '/' + payload.total + ' fail=' + payload.failed.map(function (f) { return f.id; }).join(','));
      if (t16) {
        console.log('T16 events/year=' + t16.avgEventsPerYear + ' ff=' + t16.avgFastForwardMonths + ' save=' + t16.maxSaveBytes);
      }
      if (t25) {
        console.log('T25 playerPassive=' + t25.playerPassiveMax + ' single=' + t25.maxRebelsSingleCountry + ' save=' + t25.maxSaveBytes);
      }
      if (t28) { console.log('T28 overlaps=' + t28.totalOverlaps); }
      if (captured.t43) {
        console.log('T43 playerPassive=' + captured.t43.playerPassiveMax + ' single=' + captured.t43.maxSingleCountryRebels + ' save=' + captured.t43.maxSaveBytes + ' mem/year=' + captured.t43.memPerYear);
      }
      if (typeof orig === 'function') { orig(root, data); }
      process.exit(failed.length ? 1 : 0);
    };
    return;
  }
  load(rel);
});

if (window.GameTestPhase4apHealth && window.GameTestPhase4apHealth.runHealth4ap50Async) {
  var orig43 = window.GameTestPhase4apHealth.runHealth4ap50Async;
  window.GameTestPhase4apHealth.runHealth4ap50Async = function (onProgress, onComplete) {
    orig43(onProgress, function (t43) {
      captured.t43 = {
        pass: t43.pass,
        playerPassiveMax: t43.playerPassiveMax,
        maxSingleCountryRebels: t43.maxSingleCountryRebels,
        maxSaveBytes: t43.maxSaveBytes,
        memPerYear: t43.memPerYear,
        rebelsPerDecade: t43.rebelsPerDecade
      };
      onComplete(t43);
    });
  };
}

console.log('SCRIPTS_LOADED');
load('tests_runner.js');
