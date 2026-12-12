// Runs before Aurora AI starts. Two jobs:
// 1. Fill in a few newer browser features the app and its libraries use, for phones whose Android System WebView is
//    old (Aurora AI's Android app shows pages in the phone's WebView). Without them the app stopped on a dark screen.
// 2. If the app still can't start, show what went wrong and a Reload button, instead of an empty dark screen.
(function () {
  var define = function (obj, name, fn) {
    if (obj && !obj[name]) { try { Object.defineProperty(obj, name, { value: fn, writable: true, configurable: true }); } catch (e) { obj[name] = fn; } }
  };
  if (window.crypto && window.crypto.getRandomValues) {
    define(window.crypto, 'randomUUID', function () {
      var b = window.crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      var h = []; for (var i = 0; i < 16; i++) h.push((b[i] + 256).toString(16).slice(1));
      return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
    });
  }
  define(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  define(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (e) { o[e[0]] = e[1]; }); return o; });
  var at = function (i) { var n = this.length; i = Math.trunc(i) || 0; if (i < 0) i += n; return i < 0 || i >= n ? undefined : this[i]; };
  define(Array.prototype, 'at', at); define(String.prototype, 'at', at);
  define(Array.prototype, 'findLast', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i]; return undefined; });
  define(Array.prototype, 'findLastIndex', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i; return -1; });
  define(Array.prototype, 'flat', function (d) { d = d === undefined ? 1 : d; return d < 1 ? this.slice() : this.reduce(function (a, v) { return a.concat(Array.isArray(v) ? v.flat(d - 1) : v); }, []); });
  define(Array.prototype, 'flatMap', function (f, t) { return this.map(f, t).flat(); });
  define(String.prototype, 'replaceAll', function (s, r) {
    if (s instanceof RegExp) { if (!s.global) throw new TypeError('replaceAll needs a global RegExp'); return this.replace(s, r); }
    return this.split(String(s)).join(typeof r === 'function' ? r(String(s)) : r);
  });
  define(String.prototype, 'trimStart', String.prototype.trimLeft); define(String.prototype, 'trimEnd', String.prototype.trimRight);
  define(Promise, 'allSettled', function (ps) {
    return Promise.all(Array.from(ps).map(function (p) { return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; }, function (e) { return { status: 'rejected', reason: e }; }); }));
  });
  define(window, 'structuredClone', function (v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); });
  define(window, 'queueMicrotask', function (f) { Promise.resolve().then(f); });
  define(window, 'globalThis', window);

  // ---- if the app doesn't start, say so
  var first = '';
  var note = function (m) { if (!first && m) first = String(m).slice(0, 300); };
  window.addEventListener('error', function (e) {
    var t = e.target, failedFile = t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK');
    note(e.message || (failedFile ? 'Couldn\'t load ' + (t.src || t.href) : ''));
    if (failedFile) setTimeout(show, 0); // a file of the app didn't arrive: it can't start
  }, true);
  window.addEventListener('unhandledrejection', function (e) { note(e.reason && (e.reason.message || e.reason)); });
  window.__auroraFail = function (m) { note(m); show(); };
  var show = function () {
    if (window.__auroraStarted || window.__auroraHub || document.getElementById('boot-fail')) return;
    var box = document.createElement('div');
    box.id = 'boot-fail';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;background:#07061a;color:#fff;font:15px/1.5 system-ui,sans-serif';
    box.innerHTML = '<p style="font-size:18px;font-weight:700;margin:0 0 8px">Aurora couldn’t start</p>' +
      '<p style="margin:0 0 16px;color:rgba(255,255,255,.7);max-width:340px">Check your internet connection and try again. On Android, updating “Android System WebView” and Chrome in the Play Store usually fixes this.</p>' +
      '<button id="boot-reload" style="border:0;border-radius:999px;padding:10px 22px;font-weight:700;color:#000;background:linear-gradient(90deg,#22d3ee,#d946ef)">Reload</button>' +
      '<p id="boot-why" style="margin:16px 0 0;font-size:11px;color:rgba(255,255,255,.4);max-width:340px;word-break:break-word"></p>';
    document.body.appendChild(box);
    document.getElementById('boot-why').textContent = first ? 'Details: ' + first : '';
    document.getElementById('boot-reload').onclick = function () { location.reload(); };
  };
  // the app sets window.__auroraStarted once it has drawn its first screen. A slow connection only shows the loading
  // screen's own "still loading" note; this screen is for errors, or for an app that still hasn't started after 2 minutes.
  setTimeout(function () { if (first) show(); }, 12000);
  setTimeout(show, 120000);
})();
