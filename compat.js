// Fills in newer browser features for older phones. Load it before any other script.
// Prime Store's Android apps show these pages in the phone's Android System WebView, which on many phones is
// years old (Chrome 80 and up are supported). A missing feature stopped whole pages and left a blank screen.
// Plain ES5 on purpose, so it runs everywhere. Aurora AI has its own copy in apps/aurora-ai/public/boot.js.
(function () {
  var define = function (obj, name, fn) {
    if (obj && !obj[name]) { try { Object.defineProperty(obj, name, { value: fn, writable: true, configurable: true }); } catch (e) { obj[name] = fn; } }
  };
  var g = typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : window;
  define(g, 'globalThis', g);

  if (g.crypto && g.crypto.getRandomValues) {
    define(g.crypto, 'randomUUID', function () {
      var b = g.crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      var h = []; for (var i = 0; i < 16; i++) h.push((b[i] + 256).toString(16).slice(1));
      return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
    });
  }
  define(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  define(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (e) { o[e[0]] = e[1]; }); return o; });

  var at = function (i) { var n = this.length; i = Math.trunc(i) || 0; if (i < 0) i += n; return i < 0 || i >= n ? undefined : this[i]; };
  define(Array.prototype, 'at', at); define(String.prototype, 'at', at);
  ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array']
    .forEach(function (t) { if (g[t]) define(g[t].prototype, 'at', at); });
  define(Array.prototype, 'findLast', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i]; return undefined; });
  define(Array.prototype, 'findLastIndex', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i; return -1; });
  define(Array.prototype, 'flat', function (d) { d = d === undefined ? 1 : d; return d < 1 ? this.slice() : this.reduce(function (a, v) { return a.concat(Array.isArray(v) ? v.flat(d - 1) : v); }, []); });
  define(Array.prototype, 'flatMap', function (f, t) { return this.map(f, t).flat(); });
  define(Array.prototype, 'toSorted', function (f) { return this.slice().sort(f); });
  define(Array.prototype, 'toReversed', function () { return this.slice().reverse(); });

  define(String.prototype, 'replaceAll', function (s, r) {
    if (s instanceof RegExp) { if (!s.global) throw new TypeError('replaceAll needs a global RegExp'); return this.replace(s, r); }
    s = String(s);
    var parts = this.split(s);
    if (typeof r !== 'function') return parts.join(String(r).replace(/\$\$/g, '$').replace(/\$&/g, s));
    var out = parts[0], pos = parts[0].length, str = String(this);
    for (var i = 1; i < parts.length; i++) { out += r(s, pos, str) + parts[i]; pos += s.length + parts[i].length; }
    return out;
  });
  define(String.prototype, 'trimStart', String.prototype.trimLeft); define(String.prototype, 'trimEnd', String.prototype.trimRight);

  define(Promise, 'allSettled', function (ps) {
    return Promise.all(Array.from(ps).map(function (p) { return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; }, function (e) { return { status: 'rejected', reason: e }; }); }));
  });
  define(Promise, 'any', function (ps) {
    ps = Array.from(ps);
    return new Promise(function (res, rej) {
      var left = ps.length, errs = [];
      if (!left) rej(new Error('All promises were rejected'));
      ps.forEach(function (p, i) { Promise.resolve(p).then(res, function (e) { errs[i] = e; if (!--left) { var x = new Error('All promises were rejected'); x.errors = errs; rej(x); } }); });
    });
  });
  define(g, 'structuredClone', function (v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); });
  define(g, 'queueMicrotask', function (f) { Promise.resolve().then(f); });

  if (g.AbortSignal && g.AbortController) {
    define(g.AbortSignal, 'timeout', function (ms) { var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; });
  }

  // DOM
  if (typeof document !== 'undefined') {
    var replaceChildren = function () {
      while (this.lastChild) this.removeChild(this.lastChild);
      if (arguments.length) this.append.apply(this, arguments);
    };
    [g.Element, g.Document, g.DocumentFragment].forEach(function (C) { if (C) define(C.prototype, 'replaceChildren', replaceChildren); });
  }

  // Canvas rounded rectangles (Chrome 99)
  var roundRect = function (x, y, w, h, r) {
    if (r === undefined) r = 0;
    if (typeof r === 'object' && r !== null) r = r.length !== undefined ? r[0] || 0 : r.x || 0;
    if (typeof r === 'object' && r !== null) r = r.x || 0;
    r = Math.max(0, Math.min(+r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y); this.arcTo(x + w, y, x + w, y + r, r);
    this.lineTo(x + w, y + h - r); this.arcTo(x + w, y + h, x + w - r, y + h, r);
    this.lineTo(x + r, y + h); this.arcTo(x, y + h, x, y + h - r, r);
    this.lineTo(x, y + r); this.arcTo(x, y, x + r, y, r);
    this.closePath();
  };
  ['CanvasRenderingContext2D', 'OffscreenCanvasRenderingContext2D', 'Path2D'].forEach(function (n) { if (g[n]) define(g[n].prototype, 'roundRect', roundRect); });
})();
