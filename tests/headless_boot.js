/* tests/headless_boot.js：以 JavaScriptCore（jsc）無瀏覽器載入邏輯層，供終端機驗證用 */
var window = this;
var _timers = [];
function setTimeout(fn) { _timers.push(fn); return _timers.length; }
function runTimers() { while (_timers.length) { (_timers.shift())(); } }
var performance = { now: function () { return Date.now(); } };
var HEADLESS_ROOT = (typeof ROOT_DIR !== 'undefined') ? ROOT_DIR : '.';
var HEADLESS_LOGIC_ORDER = [];
(function () {
  var html = readFile(HEADLESS_ROOT + '/index.html');
  var re = /<script src="(logic\/[^"]+)"/g, m;
  while ((m = re.exec(html))) { HEADLESS_LOGIC_ORDER.push(m[1]); }
})();
HEADLESS_LOGIC_ORDER.forEach(function (f) { load(HEADLESS_ROOT + '/' + f); });
