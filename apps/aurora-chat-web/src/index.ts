import { loadMe, saveMe, uploadAvatar, type Me } from "./profile";
import { configured, signedIn, loadStatus, sendEmailLink, checkEmail, sendOtp, confirmOtp, formatPhone, friendly } from "./verify";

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
.acpv .av{position:relative;display:grid;place-items:center;width:84px;height:84px;margin:0 auto;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.1);font-size:30px;font-weight:700;cursor:pointer}.acpv .av img{width:100%;height:100%;object-fit:cover}.acpv .av em{position:absolute;bottom:0;left:0;right:0;background:rgba(0,0,0,.55);font:600 10px system-ui;text-align:center;padding:3px 0}.acpv .otp{display:flex;gap:6px;margin-top:8px}.acpv .otp input{text-align:center;font-size:18px;font-weight:700;padding:10px 0;min-width:0}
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

  let emailOk = false, phoneOk = false, linkSent = false, otpSent = false, busy = "", err = "", billing = false;
  let email = "", password = "", dial = "+254", local = "";
  const digits: string[] = Array(6).fill("");
  const boxes: HTMLInputElement[] = [];

  const run = async (key: string, fn: () => Promise<void>) => {
    busy = key; err = ""; render();
    try { await fn(); } catch (e) { const f = friendly(e); if (f.billing) billing = true; else err = f.message; }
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
    if (billing) root.append(el("p", { class: "note", textContent: "Live SMS codes need Firebase's Blaze plan, which isn't on for this project. Email still works, and a Firebase test number can complete phone verification." }));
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
      const go = el("button", { textContent: busy === "otp" ? "Sending…" : otpSent ? "Resend 6-digit code" : "Send 6-digit code", disabled: !configured || !!busy });
      go.onclick = () => run("otp", async () => { await sendOtp(formatPhone(dial, local), "acpv-recaptcha"); otpSent = true; digits.fill(""); setTimeout(() => boxes[0]?.focus(), 50); });
      s2.append(el("div", { class: "row" }, sel, li), el("div", { class: "row" }, go));
      if (otpSent) {
        const wrap = el("div", { class: "otp" }); boxes.length = 0;
        const submit = (code: string) => run("confirm", async () => { await confirmOtp(code); phoneOk = true; });
        for (let i = 0; i < 6; i++) {
          const b = el("input", { inputMode: "numeric", maxLength: 6, value: digits[i], autocomplete: i === 0 ? "one-time-code" : "off" });
          b.oninput = () => {
            const d = b.value.replace(/\D/g, "");
            if (d.length > 1) { d.slice(0, 6).split("").forEach((c, j) => { digits[j] = c; if (boxes[j]) boxes[j].value = c; }); boxes[Math.min(d.length, 5)]?.focus(); if (d.length >= 6) submit(d.slice(0, 6)); return; }
            digits[i] = d; b.value = d;
            if (d && i < 5) boxes[i + 1].focus();
            if (digits.every(Boolean)) submit(digits.join(""));
          };
          b.onkeydown = (ev) => { if (ev.key === "Backspace" && !digits[i] && i > 0) boxes[i - 1].focus(); };
          boxes.push(b); wrap.append(b);
        }
        s2.append(wrap);
        if (busy === "confirm") s2.append(el("p", { class: "mute", textContent: "Checking code…" }));
      }
    }
    s2.append(el("div", { id: "acpv-recaptcha" }));
    root.append(s2);
  };

  render();
  loadMe().then((m) => { me = m; if (m) { pName = m.display_name; pUser = m.username; } if (!pBusy) render(); });
  loadStatus().then((s) => { emailOk = s.email; phoneOk = s.phone; if (!busy) render(); });
}
