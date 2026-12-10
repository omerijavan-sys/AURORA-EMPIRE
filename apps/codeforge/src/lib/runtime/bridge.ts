// Runs first inside every sandbox document (web and Python). It is plain ES2017 kept as a string so the bundler
// can't rewrite it with helpers that only exist in the app. It:
//   - forwards console output, errors and results to the workbench (only when config.bridge is true),
//   - runs expressions typed in the workbench console,
//   - gives code a working in-memory localStorage/sessionStorage, because a sandbox without allow-same-origin
//     has an opaque origin and real storage throws there.
// The workbench treats every message from here as untrusted text: it never renders it as HTML.

export const BRIDGE_JS = String.raw`(function () {
  "use strict";
  var CF = window.__CF__;
  var cfg = CF.config;
  var MAX = 4000;
  function send(msg) {
    if (!cfg.bridge) return;
    msg.cf = 1;
    try { parent.postMessage(msg, "*"); } catch (e) {}
  }
  CF.send = send;

  function fmt(v, depth, seen) {
    var t = typeof v;
    if (v === null) return "null";
    if (t === "undefined") return "undefined";
    if (t === "string") return depth ? JSON.stringify(v.length > 300 ? v.slice(0, 300) + "…" : v) : v;
    if (t === "number" || t === "boolean" || t === "bigint") return String(v) + (t === "bigint" ? "n" : "");
    if (t === "symbol") return v.toString();
    if (t === "function") return "ƒ " + (v.name || "anonymous") + "()";
    if (v instanceof Error) return (v.name || "Error") + ": " + v.message;
    if (typeof Element !== "undefined" && v instanceof Element) {
      return "<" + v.tagName.toLowerCase() + (v.id ? "#" + v.id : "") + (typeof v.className === "string" && v.className ? "." + v.className.trim().split(/\s+/).join(".") : "") + ">";
    }
    if (seen.indexOf(v) >= 0) return "[Circular]";
    if (depth > 3) return Array.isArray(v) ? "[…]" : "{…}";
    seen.push(v);
    var out;
    try {
      if (Array.isArray(v)) {
        var items = v.slice(0, 50).map(function (x) { return fmt(x, depth + 1, seen); });
        if (v.length > 50) items.push("… " + (v.length - 50) + " more");
        out = "[" + items.join(", ") + "]";
      } else if (v instanceof Map) {
        out = "Map(" + v.size + ") {" + Array.from(v.entries()).slice(0, 30).map(function (e) { return fmt(e[0], depth + 1, seen) + " => " + fmt(e[1], depth + 1, seen); }).join(", ") + "}";
      } else if (v instanceof Set) {
        out = "Set(" + v.size + ") {" + Array.from(v).slice(0, 30).map(function (x) { return fmt(x, depth + 1, seen); }).join(", ") + "}";
      } else if (v instanceof Date) {
        out = isNaN(v.getTime()) ? "Invalid Date" : v.toISOString();
      } else if (v instanceof RegExp) {
        out = String(v);
      } else if (typeof Promise !== "undefined" && v instanceof Promise) {
        out = "Promise {…}";
      } else {
        var keys = Object.keys(v);
        var name = v.constructor && v.constructor !== Object && v.constructor.name ? v.constructor.name + " " : "";
        var parts = keys.slice(0, 40).map(function (k) { return (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)) + ": " + fmt(v[k], depth + 1, seen); });
        if (keys.length > 40) parts.push("… " + (keys.length - 40) + " more");
        out = name + "{" + parts.join(", ") + "}";
      }
    } catch (e) {
      out = "[object]";
    }
    seen.pop();
    return out.length > MAX ? out.slice(0, MAX) + "…" : out;
  }
  CF.fmt = function (v) { return fmt(v, 0, []); };

  var levels = ["log", "info", "warn", "error", "debug"];
  levels.forEach(function (level) {
    var orig = console[level];
    console[level] = function () {
      var args = Array.prototype.slice.call(arguments);
      send({ type: "console", level: level, text: args.map(function (a) { return fmt(a, 0, []); }).join(" ") });
      if (orig) return orig.apply(console, arguments);
    };
  });
  console.table = function (data) { console.log(data); };
  var origClear = console.clear;
  console.clear = function () { send({ type: "clear" }); if (origClear) origClear.call(console); };

  function errText(err) {
    if (err && typeof err === "object" && err.message !== undefined) {
      var stack = typeof err.stack === "string" ? err.stack : "";
      var where = /codeforge:\/\/\/([^\s):]+):(\d+)/.exec(stack);
      return (err.name || "Error") + ": " + err.message + (where ? "  (" + where[1] + ":" + where[2] + ")" : "");
    }
    return String(err);
  }
  CF.report = function (err) {
    var text = errText(err);
    send({ type: "console", level: "error", text: text });
    if (CF.showError) CF.showError(text);
  };
  window.addEventListener("error", function (e) {
    CF.report(e.error || { name: "Error", message: e.message || "Script error" });
  });
  window.addEventListener("unhandledrejection", function (e) {
    CF.report(e.reason || "Unhandled promise rejection");
  });

  function memoryStorage() {
    var m = Object.create(null);
    return {
      getItem: function (k) { k = String(k); return k in m ? m[k] : null; },
      setItem: function (k, v) { m[String(k)] = String(v); },
      removeItem: function (k) { delete m[String(k)]; },
      clear: function () { m = Object.create(null); },
      key: function (i) { return Object.keys(m)[i] || null; },
      get length() { return Object.keys(m).length; }
    };
  }
  ["localStorage", "sessionStorage"].forEach(function (name) {
    try { void window[name].length; } catch (e) {
      try { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }); } catch (e2) {}
    }
  });

  window.addEventListener("message", function (e) {
    if (e.source !== parent) return;
    var d = e.data;
    if (!d || d.cf !== 1 || typeof d.code !== "string") return;
    if (d.type === "eval" && CF.evaluate) CF.evaluate(d.code);
  });
  CF.evaluate = function (code) {
    try {
      var r = (0, eval)(code);
      if (r && typeof r.then === "function") {
        r.then(function (v) { send({ type: "result", text: fmt(v, 0, []) }); }, CF.report);
      } else {
        send({ type: "result", text: fmt(r, 0, []) });
      }
    } catch (err) {
      CF.report(err);
    }
  };
})();`;
