// HypeCraft start-up guard. Plain old JavaScript on purpose, so it runs on any phone, before the app.
// 1. Fills in a few newer browser features that older Android WebViews lack.
// 2. If the app can't start (an old WebView, a failed download, a crash), it says so and offers a reload,
//    instead of leaving a blank dark screen. The app sets window.__hcReady once it has drawn itself.
(function () {
  var w = window;
  if (typeof w.globalThis === 'undefined') w.globalThis = w;
  if (!Object.fromEntries) Object.fromEntries = function (pairs) { var o = {}; Array.from(pairs, function (p) { o[p[0]] = p[1]; }); return o; };
  if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
  var c = w.crypto;
  if (c && c.getRandomValues && !c.randomUUID) {
    try {
      c.randomUUID = function () {
        var b = c.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
        var h = ''; for (var i = 0; i < 16; i++) { h += (b[i] + 256).toString(16).slice(1); if (i === 3 || i === 5 || i === 7 || i === 9) h += '-'; }
        return h;
      };
    } catch (e) { /* read-only: uploads fall back in the app */ }
  }

  var OLD = 'This phone’s web viewer is too old for HypeCraft.';
  var NET = 'HypeCraft didn’t finish loading. Check your connection and try again.';
  var SLOW = 'HypeCraft is taking longer than usual to open.';
  var shown = false;
  function trouble(text) {
    if (w.__hcReady || shown) return;
    var box = document.getElementById('hc-boot');
    if (!box) { document.addEventListener('DOMContentLoaded', function () { trouble(text); }, { once: true }); return; }
    shown = true;
    box.querySelector('[data-msg]').textContent = text;
    box.querySelector('[data-help]').style.display = 'block';
    var spin = box.querySelector('[data-spin]'); if (spin) spin.style.display = 'none';
  }
  w.__hcTrouble = function (kind) { trouble(kind === 'old' ? OLD : kind === 'net' ? NET : SLOW); };
  // A script that fails to download, or code this browser can't run, before the app has drawn itself.
  w.addEventListener('error', function (e) {
    if (w.__hcReady) return;
    var t = e && e.target;
    trouble(t && t.tagName === 'SCRIPT' ? NET : OLD);
  }, true);
  setTimeout(function () { trouble(SLOW); }, 15000);
})();
