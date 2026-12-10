// The in-sandbox module loader for web projects, kept as a plain-JS string (see bridge.ts for why).
//
// How a module graph runs, with no bundler server:
//   1. Babel standalone (from the CDN, loaded only when a page uses modules/JSX/TS) compiles each local file to
//      CommonJS with the automatic JSX runtime.
//   2. require() calls in the output give the graph. Local specifiers resolve against the project files
//      (./x, ../x, /x, with .tsx/.ts/.jsx/.js/.mjs/.json/.css and /index.* fallbacks).
//   3. Every bare specifier ("react", "canvas-confetti@1") is fetched once as an ES module from esm.sh, with React
//      pinned so all packages share one copy. Full https:// URLs are imported as-is.
//   4. Modules run in order through a tiny require(). CSS imports become <style> tags, JSON imports become objects.

export const WEB_RUNTIME_JS = String.raw`(function () {
  "use strict";
  var CF = window.__CF__;
  var cfg = CF.config;
  var FILES = cfg.files;
  var EXTS = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json", ".css"];
  var compiled = Object.create(null);
  var externals = Object.create(null);
  var cache = Object.create(null);
  var queue = Promise.resolve();

  function has(p) { return Object.prototype.hasOwnProperty.call(FILES, p); }
  function norm(path) {
    var out = [];
    path.split("/").forEach(function (p) {
      if (!p || p === ".") return;
      if (p === "..") out.pop(); else out.push(p);
    });
    return out.join("/");
  }
  function dir(p) { var i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); }
  function isLocal(s) { return s.charAt(0) === "." || s.charAt(0) === "/"; }
  function resolve(from, spec) {
    var base = spec.charAt(0) === "/" ? norm(spec) : norm(dir(from) + "/" + spec);
    if (has(base)) return base;
    for (var i = 0; i < EXTS.length; i++) if (has(base + EXTS[i])) return base + EXTS[i];
    for (var j = 0; j < EXTS.length; j++) if (has(base + "/index" + EXTS[j])) return base + "/index" + EXTS[j];
    return null;
  }
  CF.resolve = resolve;

  function esmUrl(spec) {
    if (/^https?:\/\//.test(spec)) return spec;
    var m = /^((?:@[^/@]+\/)?[^/@]+)(@[^/]+)?(\/.*)?$/.exec(spec);
    if (!m) return cfg.esm + spec;
    var name = m[1], ver = m[2] || "", sub = m[3] || "";
    if (!ver && cfg.pins[name]) ver = "@" + cfg.pins[name];
    var url = cfg.esm + name + ver + sub;
    if (name === "react") return url;
    return url + "?deps=react@" + cfg.pins.react + (name === "react-dom" ? "" : ",react-dom@" + cfg.pins["react-dom"]);
  }
  CF.esmUrl = esmUrl;

  function status(text) { if (CF.send) CF.send({ type: "status", text: text }); }

  var babelPromise = null;
  function loadBabel() {
    if (window.Babel) return Promise.resolve();
    if (!babelPromise) {
      status("Loading Babel…");
      babelPromise = new Promise(function (ok, fail) {
        var s = document.createElement("script");
        s.src = cfg.babelUrl;
        s.onload = function () { ok(); };
        s.onerror = function () { babelPromise = null; fail(new Error("Couldn't load Babel from " + cfg.babelUrl + ". Check your connection.")); };
        document.head.appendChild(s);
      });
    }
    return babelPromise;
  }

  function transpile(path) {
    if (compiled[path]) return compiled[path];
    var src = FILES[path];
    var code;
    if (/\.json$/.test(path)) {
      code = "module.exports = JSON.parse(" + JSON.stringify(src) + ");";
    } else if (/\.css$/.test(path)) {
      code = "var s = document.createElement('style'); s.setAttribute('data-file', " + JSON.stringify(path) + "); s.textContent = " + JSON.stringify(src) + "; document.head.appendChild(s);";
    } else {
      var presets = [["react", { runtime: "automatic" }]];
      if (/\.tsx?$/.test(path)) presets.push(["typescript", { isTSX: /\.tsx$/.test(path), allExtensions: true }]);
      code = window.Babel.transform(src, {
        filename: path,
        presets: presets,
        plugins: ["transform-modules-commonjs"],
        sourceType: "module",
        retainLines: true,
        compact: false
      }).code;
    }
    var deps = [];
    var re = /\brequire\(\s*("|')([^"']+)\1\s*\)/g, m;
    while ((m = re.exec(code))) if (deps.indexOf(m[2]) < 0) deps.push(m[2]);
    return (compiled[path] = { code: code, deps: deps, map: Object.create(null) });
  }
  CF.transpile = transpile;

  function collect(path, seen, ext) {
    if (seen[path]) return;
    seen[path] = 1;
    var c = transpile(path);
    c.deps.forEach(function (spec) {
      if (isLocal(spec)) {
        var r = resolve(path, spec);
        if (!r) throw new Error('Cannot find "' + spec + '" (imported by ' + path + ")");
        c.map[spec] = r;
        collect(r, seen, ext);
      } else {
        ext[spec] = 1;
      }
    });
  }

  function interop(ns) {
    var m = { __esModule: true };
    for (var k in ns) m[k] = ns[k];
    if (!("default" in ns)) m["default"] = ns;
    return m;
  }

  function run(path) {
    if (cache[path]) return cache[path].exports;
    var c = compiled[path];
    var module = { exports: {} };
    cache[path] = module;
    var req = function (spec) {
      if (isLocal(spec)) return run(c.map[spec]);
      if (spec in externals) return externals[spec];
      throw new Error('Package "' + spec + '" was not loaded');
    };
    var fn = new Function("require", "module", "exports", c.code + "\n//# sourceURL=codeforge:///" + path);
    fn(req, module, module.exports);
    return module.exports;
  }

  function domReady() {
    return new Promise(function (ok) {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { ok(); });
      else ok();
    });
  }

  CF.boot = function (entry) {
    queue = queue.then(domReady).then(function () {
      if (!has(entry)) throw new Error('Entry file "' + entry + '" not found');
      return loadBabel();
    }).then(function () {
      var ext = Object.create(null);
      collect(entry, Object.create(null), ext);
      var specs = Object.keys(ext).filter(function (s) { return !(s in externals); });
      if (specs.length) status("Loading " + specs.join(", ") + "…");
      return Promise.all(specs.map(function (spec) {
        var url = esmUrl(spec);
        return import(url).then(function (ns) { externals[spec] = interop(ns); }, function (e) {
          throw new Error('Couldn\'t load package "' + spec + '" from ' + url + " (" + (e && e.message ? e.message : e) + ")");
        });
      }));
    }).then(function () {
      run(entry);
      status("");
    }).catch(function (err) {
      status("");
      CF.report(err);
    });
    return queue;
  };

  // A visible error card inside the preview, so a blank page never hides a crash.
  CF.showError = function (text) {
    if (!cfg.overlay) return;
    var box = document.getElementById("__cf_error");
    if (!box) {
      box = document.createElement("div");
      box.id = "__cf_error";
      box.setAttribute("style", "position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;max-height:45%;overflow:auto;padding:12px 14px;border-radius:12px;background:rgba(20,6,8,.94);border:1px solid rgba(239,68,68,.55);color:#fecaca;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;box-shadow:0 10px 40px rgba(0,0,0,.6)");
      var close = document.createElement("button");
      close.textContent = "×";
      close.setAttribute("style", "float:right;background:none;border:0;color:#fecaca;font-size:16px;cursor:pointer");
      close.onclick = function () { box.remove(); };
      box.appendChild(close);
      (document.body || document.documentElement).appendChild(box);
    }
    var line = document.createElement("div");
    line.textContent = text;
    box.appendChild(line);
  };
})();`;
