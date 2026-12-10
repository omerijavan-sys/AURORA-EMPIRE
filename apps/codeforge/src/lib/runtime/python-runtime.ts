// Python mode: Pyodide (CPython on WebAssembly) in a Web Worker started *inside* the sandboxed iframe, so Python
// code gets the same opaque origin as web code and can't reach the app's storage or API. If the browser refuses a
// worker in a sandboxed frame, the same code runs on the frame's own thread instead.
//
// Output: stdout/stderr lines, matplotlib figures (plt.show() or any figure left open at the end, as PNG), and
// HTML via `import codeforge; codeforge.html("<b>hi</b>")`. All of it shows in the page and is mirrored to the
// workbench console. Plain-JS strings for the same reason as bridge.ts.

export const PYTHON_SETUP = String.raw`
import sys, os
os.chdir("/home/pyodide/project")
if "/home/pyodide/project" not in sys.path:
    sys.path.insert(0, "/home/pyodide/project")
os.environ["MPLBACKEND"] = "AGG"

def _cf_flush():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return
    import io, base64, codeforge
    for n in plt.get_fignums():
        fig = plt.figure(n)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=110, bbox_inches="tight")
        codeforge.show_png(base64.b64encode(buf.getvalue()).decode())
    plt.close("all")

def _cf_hook():
    try:
        import matplotlib
    except ImportError:
        return
    matplotlib.use("AGG")
    import matplotlib.pyplot as plt
    plt.show = lambda *a, **k: _cf_flush()

_cf_hook()
`;

export const PYTHON_WORKER_JS = String.raw`function cfPython(post, loadScript) {
  var py = null, ns = null, ROOT = "/home/pyodide/project";
  var SETUP = ${"__SETUP__"};
  function out(stream) { return function (text) { post({ type: "out", stream: stream, text: String(text) }); }; }
  function fail(err) {
    post({ type: "out", stream: "stderr", text: String(err && err.message ? err.message : err) });
  }
  async function start(d) {
    try {
      post({ type: "state", text: "Loading Python…" });
      await loadScript(d.indexURL + "pyodide.js");
      py = await self.loadPyodide({ indexURL: d.indexURL, stdout: out("stdout"), stderr: out("stderr") });
      py.setStdin({ stdin: function () { post({ type: "out", stream: "stderr", text: "input() isn't available here: set the value in your code instead." }); return null; } });
      py.registerJsModule("codeforge", {
        show_png: function (b64) { post({ type: "figure", data: String(b64) }); },
        html: function (h) { post({ type: "html", html: String(h) }); }
      });
      py.FS.mkdirTree(ROOT);
      var sources = [];
      Object.keys(d.files).forEach(function (p) {
        var full = ROOT + "/" + p;
        py.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
        py.FS.writeFile(full, d.files[p]);
        if (/\.py$/.test(p)) sources.push(d.files[p]);
      });
      post({ type: "state", text: "Loading packages…" });
      await py.loadPackagesFromImports(sources.join("\n"), {
        messageCallback: function (m) { post({ type: "state", text: String(m) }); },
        errorCallback: out("stderr")
      });
      ns = py.globals.get("dict")();
      await py.runPythonAsync(SETUP, { globals: ns });
      ns.set("__name__", "__main__");
      ns.set("__file__", ROOT + "/" + d.entry);
      post({ type: "state", text: "Running " + d.entry + "…" });
      var t0 = performance.now();
      await py.runPythonAsync(d.files[d.entry] || "", { globals: ns, filename: d.entry });
      await py.runPythonAsync("_cf_flush()", { globals: ns });
      post({ type: "done", ms: performance.now() - t0 });
    } catch (err) {
      fail(err);
      try { if (ns) await py.runPythonAsync("_cf_flush()", { globals: ns }); } catch (e) {}
      post({ type: "failed" });
    }
  }
  async function evaluate(code) {
    if (!py || !ns) { post({ type: "out", stream: "stderr", text: "Python is still starting." }); return; }
    try {
      await py.loadPackagesFromImports(code);
      var r = await py.runPythonAsync(code, { globals: ns, filename: "<console>" });
      if (r !== undefined) {
        var text = String(r);
        if (r && typeof r.destroy === "function") r.destroy();
        post({ type: "result", text: text });
      }
      await py.runPythonAsync("_cf_flush()", { globals: ns });
    } catch (err) {
      fail(err);
    }
  }
  return function (d) {
    if (!d) return;
    if (d.type === "run") start(d);
    else if (d.type === "eval" && typeof d.code === "string") evaluate(d.code);
  };
}
if (typeof document === "undefined" && typeof importScripts === "function") {
  var cfHandle = cfPython(function (m) { self.postMessage(m); }, function (url) { importScripts(url); return Promise.resolve(); });
  self.onmessage = function (e) { cfHandle(e.data); };
}`.replace("__SETUP__", () => JSON.stringify(PYTHON_SETUP));

export const PYTHON_PAGE_JS = String.raw`(function () {
  "use strict";
  var CF = window.__CF__, cfg = CF.config;
  var out = document.getElementById("out"), state = document.getElementById("state");
  var send = CF.send || function () {};
  function line(text, cls) {
    var d = document.createElement("div");
    d.className = "line " + (cls || "");
    d.textContent = text;
    out.appendChild(d);
    window.scrollTo(0, document.body.scrollHeight);
  }
  function handle(m) {
    if (!m || typeof m !== "object") return;
    if (m.type === "state") { state.textContent = m.text; send({ type: "status", text: m.text }); }
    else if (m.type === "out") {
      line(m.text, m.stream === "stderr" ? "err" : "");
      send({ type: "console", level: m.stream === "stderr" ? "error" : "log", text: m.text });
    } else if (m.type === "result") { line(m.text, "res"); send({ type: "result", text: m.text }); }
    else if (m.type === "figure") {
      if (!/^[A-Za-z0-9+/=]+$/.test(m.data)) return;
      var f = document.createElement("figure"), img = document.createElement("img");
      img.alt = "Figure";
      img.src = "data:image/png;base64," + m.data;
      f.appendChild(img);
      out.appendChild(f);
      send({ type: "console", level: "info", text: "[figure rendered in the preview]" });
    } else if (m.type === "html") {
      var h = document.createElement("div");
      h.className = "html";
      h.innerHTML = m.html;
      out.appendChild(h);
    } else if (m.type === "done") {
      state.textContent = "Finished in " + (m.ms / 1000).toFixed(2) + " s";
      send({ type: "status", text: "" });
      send({ type: "done" });
    } else if (m.type === "failed") {
      state.textContent = "Stopped with an error";
      send({ type: "status", text: "" });
      send({ type: "done" });
    }
  }
  var target = null, started = false;
  function inPage() {
    line("Running Python on the page thread (this browser blocks workers in sandboxed frames).", "sys");
    var s = document.createElement("script");
    s.textContent = cfg.worker;
    document.head.appendChild(s);
    var h = window.cfPython(handle, function (url) {
      return new Promise(function (ok, fail) {
        var t = document.createElement("script");
        t.src = url;
        t.onload = function () { ok(); };
        t.onerror = function () { fail(new Error("Couldn't load Pyodide from " + url + ". Check your connection.")); };
        document.head.appendChild(t);
      });
    });
    target = { postMessage: h };
    h({ type: "run", files: cfg.files, entry: cfg.entry, indexURL: cfg.indexURL });
  }
  try {
    var w = new Worker(URL.createObjectURL(new Blob([cfg.worker], { type: "text/javascript" })));
    w.onmessage = function (e) { started = true; handle(e.data); };
    w.onerror = function (e) {
      if (!started) { e.preventDefault(); w.terminate(); inPage(); }
      else line("Worker error: " + (e.message || "unknown"), "err");
    };
    target = w;
    w.postMessage({ type: "run", files: cfg.files, entry: cfg.entry, indexURL: cfg.indexURL });
  } catch (e) {
    inPage();
  }
  CF.evaluate = function (code) {
    line(">>> " + code.replace(/\n/g, "\n... "), "sys");
    if (target) target.postMessage({ type: "eval", code: code });
  };
})();`;
