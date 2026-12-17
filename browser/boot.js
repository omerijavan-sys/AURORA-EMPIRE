// Runs before Neon starts. If the app hasn't drawn its screen after a few seconds, or stops later and leaves an
// empty screen, this shows what happened with a Reload button instead of a dark, empty page. "Reset Neon" clears
// saved tabs and settings and the offline copy, for the rare case where something saved stops the app from starting.
// Plain ES5 on purpose, so it runs on any phone.
(function () {
  var first = '';
  var note = function (m) { if (!first && m) first = String(m).slice(0, 300); };
  window.addEventListener('error', function (e) {
    note(e.message || (e.target && (e.target.src || e.target.href) ? 'Couldn\'t load ' + (e.target.src || e.target.href) : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) { note(e.reason && (e.reason.message || e.reason)); });

  var started = Date.now();
  var empty = function () { var root = document.getElementById('root'); return !root || !root.firstElementChild; };
  var reset = function () {
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}
    var done = function () { location.reload(); };
    var jobs = [];
    try { if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); })); } catch (e) {}
    try {
      if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
    } catch (e) {}
    Promise.all(jobs).then(done, done);
    setTimeout(done, 3000);
  };
  var show = function () {
    if (document.getElementById('boot-fail') || !document.body) return;
    var box = document.createElement('div');
    box.id = 'boot-fail';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;background:#05060b;color:#fff;font:15px/1.5 system-ui,sans-serif';
    var btn = 'border:0;border-radius:999px;padding:11px 22px;margin:4px;font:inherit;font-weight:700;';
    box.innerHTML = '<p style="font-size:19px;font-weight:700;margin:0 0 8px">Neon couldn’t start</p>' +
      '<p style="margin:0 0 18px;color:rgba(255,255,255,.7);max-width:340px">Check your internet connection and try again. If it keeps happening, update “Android System WebView” and Chrome in the Play Store, or tap Reset Neon.</p>' +
      '<div><button id="boot-reload" style="' + btn + 'color:#000;background:linear-gradient(90deg,#22d3ee,#d946ef)">Reload</button>' +
      '<button id="boot-reset" style="' + btn + 'color:#fff;background:rgba(255,255,255,.12)">Reset Neon</button></div>' +
      '<p id="boot-why" style="margin:18px 0 0;font-size:11px;color:rgba(255,255,255,.4);max-width:340px;word-break:break-word"></p>';
    document.body.appendChild(box);
    document.getElementById('boot-why').textContent = first ? 'Details: ' + first : '';
    document.getElementById('boot-reload').onclick = function () { location.reload(); };
    document.getElementById('boot-reset').onclick = function () {
      if (confirm('Reset Neon? Your tabs, bookmarks and settings in Neon are cleared.')) reset();
    };
  };
  // Check every second: wait 10 s at the start (a slow connection), then show it as soon as the screen is empty.
  // The loading screen (in index.html) goes as soon as the app has drawn something, or when the failure screen shows.
  var splash = function () {
    var el = document.getElementById('splash');
    if (!el) return;
    el.className = 'out';
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
  };
  var wait = setInterval(function () { if (!empty()) { clearInterval(wait); splash(); } }, 100);
  var timer = setInterval(function () {
    if (!empty()) { started = 0; return; }
    if (started && Date.now() - started < 10000) return;
    clearInterval(timer);
    splash();
    show();
  }, 1000);
})();
