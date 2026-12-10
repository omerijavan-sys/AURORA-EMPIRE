import type { Template } from "./types.ts";

export const apiTester: Template = {
  id: "api-tester",
  name: "Vanilla JS API Tester",
  blurb: "A mini Postman: send GET/POST requests to any CORS-enabled API and inspect the JSON.",
  runtime: "web",
  accent: "from-crimson to-rose-300",
  open: "app.js",
  files: [
    {
      path: "index.html",
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API Tester</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <main>
      <h1>API Tester</h1>
      <form id="req">
        <div class="row">
          <select id="method">
            <option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option>
          </select>
          <input id="url" value="https://jsonplaceholder.typicode.com/todos/1" spellcheck="false" />
          <button type="submit">Send</button>
        </div>
        <details>
          <summary>Headers &amp; body</summary>
          <label>Headers (JSON)<textarea id="headers" rows="3">{ "Accept": "application/json" }</textarea></label>
          <label>Body<textarea id="body" rows="5" placeholder='{ "title": "hello" }'></textarea></label>
        </details>
      </form>
      <div class="presets" id="presets"></div>
      <section id="result" hidden>
        <div class="meta"><span id="status"></span><span id="time"></span><span id="size"></span></div>
        <pre id="output"></pre>
      </section>
    </main>
    <script src="app.js"></script>
  </body>
</html>
`,
    },
    {
      path: "style.css",
      content: `* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: #050505; color: #f4f4f5; font: 14px/1.5 system-ui, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px; }
h1 { margin: 0 0 16px; font-size: 22px; background: linear-gradient(90deg, #ef4444, #f59e0b); -webkit-background-clip: text; color: transparent; }
form, #result { padding: 14px; border-radius: 16px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.1); }
.row { display: flex; gap: 8px; }
select, input, textarea { background: #0d0d10; color: inherit; border: 1px solid rgba(255,255,255,.12); border-radius: 10px; padding: 9px 10px; font: 13px ui-monospace, Menlo, monospace; }
input { flex: 1; min-width: 0; }
textarea { width: 100%; resize: vertical; margin-top: 4px; }
label { display: block; margin-top: 10px; color: #a1a1aa; font-size: 12px; }
summary { margin-top: 10px; color: #a1a1aa; cursor: pointer; }
button { border: 0; border-radius: 10px; padding: 0 18px; font-weight: 600; color: white; cursor: pointer; background: linear-gradient(135deg, #ef4444, #f59e0b); }
.presets { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
.presets button { padding: 6px 10px; font-weight: 500; font-size: 12px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); }
.meta { display: flex; gap: 14px; font-size: 12px; color: #a1a1aa; margin-bottom: 8px; }
.ok { color: #34d399; } .bad { color: #f87171; }
pre { margin: 0; max-height: 60vh; overflow: auto; white-space: pre-wrap; word-break: break-word; font: 12px/1.55 ui-monospace, Menlo, monospace; color: #fde68a; }
`,
    },
    {
      path: "app.js",
      content: `// A tiny API client. Requests come from a sandboxed page, so the API must allow CORS from any origin.
const $ = (id) => document.getElementById(id);

const presets = [
  ["Todo", "GET", "https://jsonplaceholder.typicode.com/todos/1"],
  ["Create post", "POST", "https://jsonplaceholder.typicode.com/posts", '{ "title": "Hello", "body": "From CodeForge", "userId": 1 }'],
  ["Random user", "GET", "https://randomuser.me/api/"],
  ["Cat fact", "GET", "https://catfact.ninja/fact"],
  ["Kenya info", "GET", "https://restcountries.com/v3.1/name/kenya?fields=name,capital,population,currencies"],
];

for (const [label, method, url, body = ""] of presets) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = () => { $("method").value = method; $("url").value = url; $("body").value = body; send(); };
  $("presets").append(b);
}

$("req").addEventListener("submit", (e) => { e.preventDefault(); send(); });

async function send() {
  const method = $("method").value;
  const url = $("url").value.trim();
  let headers = {};
  try { headers = JSON.parse($("headers").value || "{}"); } catch { return show("Headers must be valid JSON", "bad"); }
  const body = $("body").value.trim();
  if (body && method !== "GET") headers["Content-Type"] ??= "application/json";

  console.log(method, url);
  const t0 = performance.now();
  try {
    const res = await fetch(url, { method, headers, body: method === "GET" || !body ? undefined : body });
    const text = await res.text();
    const ms = Math.round(performance.now() - t0);
    let pretty = text;
    try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch {}
    show(pretty, res.ok ? "ok" : "bad", \`\${res.status} \${res.statusText}\`, \`\${ms} ms\`, \`\${new Blob([text]).size} B\`);
    console.log("Status", res.status, "in", ms, "ms");
  } catch (err) {
    show(String(err) + "\\n\\nThe API may not allow requests from other sites (CORS).", "bad", "Network error");
    console.error(err);
  }
}

function show(text, cls, status = "", time = "", size = "") {
  $("result").hidden = false;
  $("status").textContent = status;
  $("status").className = cls;
  $("time").textContent = time;
  $("size").textContent = size;
  $("output").textContent = text;
}

send();
`,
    },
  ],
};
