// First-run welcome for Neon. Plain ES5 and inline styles, so it shows at once, before the app has loaded behind it,
// and works on any phone. Shown one time per device ("neon:welcomed"); "Reset Neon" brings it back.
(function () {
  var SEEN = 'neon:welcomed';
  try { if (localStorage.getItem(SEEN)) return; } catch (e) { return; }
  var slides = [
    { icon: '\u2728', title: 'Welcome to Neon', text: 'A liquid-glass web browser that feels fast, looks beautiful and keeps you in control.' },
    { icon: '\uD83E\uDDE0', title: 'Aurora AI beside every page', text: 'Summarise a page, compare your tabs or just talk. Ask anything without leaving what you\u2019re reading.' },
    { icon: '\uD83D\uDD76\uFE0F', title: 'Private, Reader and tabs', text: 'Private tabs leave no trace, Reader strips the clutter, and tabs stay tidy in one tap.' }
  ];
  var i = 0, box, body;
  var el = function (tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  var done = function () {
    try { localStorage.setItem(SEEN, '1'); } catch (e) {}
    if (!box) return;
    box.style.opacity = '0';
    setTimeout(function () { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }, 260);
  };
  var paint = function () {
    var s = slides[i], last = i === slides.length - 1;
    body.replaceChildren();
    body.appendChild(el('div', 'font-size:56px;line-height:1;margin-bottom:18px', s.icon));
    body.appendChild(el('h1', 'margin:0 0 10px;font-size:26px;font-weight:700;letter-spacing:-.01em', s.title));
    body.appendChild(el('p', 'margin:0;max-width:300px;color:rgba(255,255,255,.7);font-size:15px;line-height:1.5', s.text));
    var dots = el('div', 'display:flex;gap:7px;margin:26px 0 22px');
    for (var d = 0; d < slides.length; d++) dots.appendChild(el('i', 'display:block;height:7px;border-radius:7px;transition:all .25s;width:' + (d === i ? '22px' : '7px') + ';background:' + (d === i ? 'linear-gradient(90deg,#22d3ee,#d946ef)' : 'rgba(255,255,255,.25)')));
    body.appendChild(dots);
    var btn = 'border:0;border-radius:999px;padding:13px 26px;font:inherit;font-size:15px;font-weight:700;cursor:pointer;min-width:200px;';
    var main = el('button', btn + 'color:#000;background:linear-gradient(90deg,#22d3ee,#d946ef)', last ? 'Start browsing' : 'Next');
    main.type = 'button';
    main.onclick = function () { if (last) done(); else { i++; paint(); } };
    body.appendChild(main);
    if (last) {
      var si = el('button', btn + 'margin-top:10px;color:#fff;background:rgba(255,255,255,.12)', 'Sign in');
      si.type = 'button';
      si.onclick = function () { done(); if (window.NeonSignIn) window.NeonSignIn(); };
      body.appendChild(si);
    } else {
      var skip = el('button', 'margin-top:10px;background:none;border:0;color:rgba(255,255,255,.5);font:inherit;font-size:13px;cursor:pointer;padding:8px', 'Skip');
      skip.type = 'button'; skip.onclick = done;
      body.appendChild(skip);
    }
    main.focus();
  };
  var start = function () {
    box = el('div', 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:#fff;font:16px/1.5 Inter,system-ui,-apple-system,sans-serif;background:radial-gradient(ellipse at top,rgba(124,58,237,.35),transparent 60%),#05060b;transition:opacity .26s');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Welcome to Neon');
    body = el('div', 'display:flex;flex-direction:column;align-items:center');
    box.appendChild(body);
    document.body.appendChild(box);
    paint();
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
