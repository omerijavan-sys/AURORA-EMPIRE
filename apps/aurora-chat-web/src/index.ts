import { loadMe, saveMe, uploadAvatar, type Me } from "./profile";
import { configured, signedIn, loadStatus, sendEmailLink, checkEmail, startWhatsApp, checkWhatsApp, formatPhone, friendly } from "./verify";

const COUNTRIES: [string, string][] = [
  ["+254", "🇰🇪 +254"], ["+255", "🇹🇿 +255"], ["+256", "🇺🇬 +256"], ["+250", "🇷🇼 +250"], ["+251", "🇪🇹 +251"],
  ["+234", "🇳🇬 +234"], ["+27", "🇿🇦 +27"], ["+233", "🇬🇭 +233"], ["+1", "🇺🇸 +1"], ["+44", "🇬🇧 +44"], ["+91", "🇮🇳 +91"], ["+971", "🇦🇪 +971"],
];

const CSS = `
.acpv{font:14px system-ui,sans-serif;color:#fff;border-radius:26px;padding:16px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(18px)}
.acpv h3{margin:0 0 10px;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px}
.acpv .row{display:flex;align-items:center;gap:8px;margin:8px 0}
.acpv .step{border:1px solid rgba(255,255,255,.1);border-radius:18px;padding:12px;margin-top:10px;background:rgba(255,255,255,.03)}
.acpv .step b{display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:8px}
.acpv input,.acpv select{width:100%;box-sizing:border-box;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;padding:10px 12px;font-size:14px;outline:none}
.acpv select{width:112px;flex:none}.acpv option{background:#06070a}
.acpv input:focus,.acpv select:focus{border-color:rgba(255,255,255,.4)}
.acpv button{border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.1);color:#fff;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;width:100%}
.acpv button:disabled{opacity:.5}
.acpv .ok{color:#6ee7b7}.acpv .err{color:#fda4af;font-size:12px;margin-top:8px}.acpv .note{color:#fcd34d;font-size:12px;margin-top:8px}.acpv .mute{color:rgba(255,255,255,.55);font-size:12px}
.acpv .av{position:relative;display:grid;place-items:center;width:84px;height:84px;margin:0 auto;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.1);font-size:30px;font-weight:700;cursor:pointer}.acpv .av img{width:100%;height:100%;object-fit:cover}.acpv .av em{position:absolute;bottom:0;left:0;right:0;background:rgba(0,0,0,.55);font:600 10px system-ui;text-align:center;padding:3px 0}.acpv .wa-open{display:block;box-sizing:border-box;width:100%;text-align:center;text-decoration:none;color:#fff;background:#25d366;border-radius:12px;padding:11px 14px;font-weight:700}.acpv .otp{display:flex;gap:6px;margin-top:8px}.acpv .otp input{text-align:center;font-size:18px;font-weight:700;padding:10px 0;min-width:0}
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (Node | string)[]) => {
  const n = document.createElement(tag);
  const { class: c, ...rest } = props as { class?: string };
  if (c) n.className = c;
  Object.assign(n, rest);
  kids.forEach((k) => n.append(k));
  return n;
};

export function mount(host: HTMLElement) {
  if (host.dataset.acpv) return;
  host.dataset.acpv = "1";
  if (!document.getElementById("acpv-css")) document.head.append(el("style", { id: "acpv-css", textContent: CSS }));
  const root = el("div", { class: "acpv" });
  host.append(root);

  let emailOk = false, phoneOk = false, linkSent = false, waLink = "", waCode = "", busy = "", err = "";
  let email = "", password = "", dial = "+254", local = "";
  let poll = 0;
  const stopPoll = () => { if (poll) { clearInterval(poll); poll = 0; } };
  const checkNow = async (manual: boolean) => {
    try {
      const r = await checkWhatsApp();
      if (r.status === "verified") { stopPoll(); phoneOk = true; waLink = ""; waCode = ""; err = ""; render(); }
      else if (r.status === "expired" || r.status === "used") { stopPoll(); waLink = ""; waCode = ""; err = "That code has expired. Start again."; render(); }
      else if (manual) { err = "We haven't received your WhatsApp message yet. Send it, then tap again."; render(); }
    } catch (e) { if (manual) { err = friendly(e).message; render(); } }
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    busy = key; err = ""; render();
    try { await fn(); } catch (e) { err = friendly(e).message; }
    busy = ""; render();
  };

  let me: Me | null = null, pBusy = false, pMsg = "", pName = "", pUser = "";
  const profileCard = () => {
    const card = el("div", { class: "step" }, el("b", {}, "👤 Your profile"));
    if (!me) return card;
    const img = me.avatar_url ? el("img", { src: me.avatar_url, alt: "" }) : el("span", { textContent: (me.display_name || "?").slice(0, 1).toUpperCase() });
    const av = el("label", { class: "av" }, img, el("em", { textContent: "Change photo" }));
    const file = el("input", { type: "file", accept: "image/*" }); file.style.display = "none";
    file.onchange = async () => {
      const f = file.files?.[0]; if (!f) return;
      pBusy = true; pMsg = "Uploading photo…"; render();
      try { const url = await uploadAvatar(f); await saveMe({ avatar_url: url }); location.reload(); }
      catch (e) { pMsg = (e as Error).message; pBusy = false; render(); }
    };
    av.append(file);
    const ni = el("input", { placeholder: "Your name", value: pName, maxLength: 50 }); ni.oninput = () => (pName = ni.value);
    const ui = el("input", { placeholder: "username", value: pUser, maxLength: 20, autocapitalize: "none" }); ui.oninput = () => (pUser = ui.value);
    const save = el("button", { textContent: pBusy ? "Saving…" : "Save profile", disabled: pBusy });
    save.onclick = async () => {
      pBusy = true; pMsg = ""; render();
      try { await saveMe({ display_name: pName, username: pUser }); location.reload(); }
      catch (e) { pMsg = (e as Error).message; pBusy = false; render(); }
    };
    card.append(el("div", { class: "row" }, av), el("div", { class: "row" }, ni), el("div", { class: "row" }, el("span", { class: "mute", textContent: "@" }), ui), el("div", { class: "row" }, save));
    if (pMsg) card.append(el("p", { class: pBusy ? "mute" : "err", textContent: pMsg }));
    card.append(el("p", { class: "mute", textContent: "Changes also update your Primegram profile." }));
    return card;
  };

  const render = () => {
    root.replaceChildren();
    root.append(el("h3", {}, "🛡️ Account security", emailOk && phoneOk ? el("span", { class: "ok", textContent: "· Fully verified" }) : ""));
    if (!signedIn()) { root.append(el("p", { class: "mute", textContent: "Sign in to verify your email and phone." })); return; }
    root.append(profileCard());
    if (!configured) root.append(el("p", { class: "note", textContent: "Verification isn't switched on yet." }));
    if (err) root.append(el("p", { class: "err", textContent: err }));

    // Step 1: email
    const s1 = el("div", { class: "step" }, el("b", {}, "✉️ Step 1 · Email verified ", emailOk ? el("span", { class: "ok", textContent: "✓" }) : ""));
    if (emailOk) s1.append(el("span", { class: "mute", textContent: "Your email is verified." }));
    else {
      const ei = el("input", { type: "email", placeholder: "you@example.com", value: email, autocomplete: "email" }); ei.oninput = () => (email = ei.value);
      const pi = el("input", { type: "password", placeholder: "Choose a password for this check (6+ characters)", value: password, autocomplete: "new-password" }); pi.oninput = () => (password = pi.value);
      const send = el("button", { textContent: busy === "link" ? "Sending…" : "Send verification link", disabled: !configured || !!busy });
      send.onclick = () => run("link", async () => {
        if (await sendEmailLink(email.trim(), password)) emailOk = true; else linkSent = true;
      });
      s1.append(el("div", { class: "row" }, ei), el("div", { class: "row" }, pi), el("div", { class: "row" }, send));
      if (linkSent) {
        const chk = el("button", { textContent: busy === "chk" ? "Checking…" : "I've clicked the link — check status", disabled: !!busy });
        chk.onclick = () => run("chk", async () => { if (await checkEmail()) emailOk = true; else err = "Not verified yet. Open the link in your email, then tap again."; });
        s1.append(el("div", { class: "row" }, chk));
      }
    }
    root.append(s1);

    // Step 2: phone
    const s2 = el("div", { class: "step" }, el("b", {}, "📱 Step 2 · Phone verified ", phoneOk ? el("span", { class: "ok", textContent: "✓" }) : ""));
    if (phoneOk) s2.append(el("span", { class: "mute", textContent: "Your phone number is verified and kept private." }));
    else {
      const sel = el("select", { ariaLabel: "Country code" } as never);
      COUNTRIES.forEach(([d, l]) => sel.append(el("option", { value: d, textContent: l, selected: d === dial })));
      sel.onchange = () => (dial = sel.value);
      const li = el("input", { type: "tel", placeholder: "712 345 678", value: local, autocomplete: "tel-national" }); li.oninput = () => (local = li.value);
      const go = el("button", { textContent: busy === "wa" ? "Starting…" : waLink ? "Start again" : "Verify with WhatsApp", disabled: !configured || !!busy });
      go.onclick = () => run("wa", async () => { const r = await startWhatsApp(formatPhone(dial, local)); waLink = r.link; waCode = r.code; stopPoll(); poll = window.setInterval(() => checkNow(false), 3000); });
      s2.append(el("div", { class: "row" }, sel, li), el("div", { class: "row" }, go));
      if (waLink) {
        const open = el("a", { href: waLink, target: "_blank", rel: "noopener", textContent: "Open WhatsApp and send the message", class: "wa-open" } as never);
        const chk = el("button", { textContent: "I've sent it, check now" }); chk.onclick = () => checkNow(true);
        s2.append(
          el("p", { class: "mute", textContent: `Send "Verify my Primegram number: ${waCode}" on WhatsApp from this same number. It's free, and no SMS is sent. We'll confirm it here automatically.` }),
          el("div", { class: "row" }, open), el("div", { class: "row" }, chk),
        );
      }
    }
    root.append(s2);
  };

  render();
  loadMe().then((m) => { me = m; if (m) { pName = m.display_name; pUser = m.username; } if (!pBusy) render(); });
  loadStatus().then((s) => { emailOk = s.email; phoneOk = s.phone; if (!busy) render(); });
}
