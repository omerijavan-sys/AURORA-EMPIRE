// HypeCraft in a real browser (Chromium), against the built site, as if it were live at https://auroraprime.co.ke.
// Supabase, Primegram's sign-in page and Paystack are pretend: no request leaves this machine and no money moves.
// Covers: browsing, demo listings, Google sign-in through Primegram (web and the Android app's way back),
// email sign-in, M-Pesa and card checkout through Paystack, payment confirmation, the old /market/ address,
// and listing / editing a product in the seller studio.
//   npm run build && node test/e2e.mjs
import { execSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(join(execSync("npm root -g").toString().trim(), "playwright")); }
const ROOT = resolve(new URL("../../..", import.meta.url).pathname); // the website's folder
const SITE = "https://auroraprime.co.ke";
const SB = "https://nrtvvddlnreqskzqksss.supabase.co";
// Primegram's live Connect page (primegramx.co.ke, src/features/connect/appSignIn.ts) returns Aurora AI sign-ins here, and only here.
const PRIMEGRAM_RETURNS = "https://aurora-empire.vercel.app/ai/#signin&";
const APP_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 HypeCraftAndroid/1.0";

let passed = 0, failed = 0, lastPage = null;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) {
    failed++; console.log(`FAIL ${name}\n     ${String(e?.stack || e).split("\n").slice(0, 4).join("\n     ")}`);
    if (lastPage && !lastPage.isClosed()) console.log("     page said: " + (await lastPage.evaluate(() => document.body.innerText).catch(() => "")).replace(/\s+/g, " ").slice(-400) + "\n     errors: " + lastPage.errors.join(" | "));
  }
}
const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || "not equal"}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };

const b64url = (s) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const USER = { id: "11111111-1111-4111-8111-111111111111", email: "wanjiru@example.com", user_metadata: { display_name: "Wanjiru" }, aud: "authenticated", role: "authenticated" };
const EXP = Math.floor(Date.now() / 1000) + 3600;
const jwt = (u = USER) => `${b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64url(JSON.stringify({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", exp: EXP, user_metadata: u.user_metadata }))}.sig`;
const TOKEN = "T".repeat(43);
const ACCOUNT = { token: TOKEN, profile: { username: "wanjiru", display_name: "Wanjiru" }, expires_at: new Date(Date.now() + 86400e3).toISOString() };

const SELLERS = [
  { id: "s-demo", user_id: null, store_name: "Kisii Kicks", slug: "kisii", kyc_status: "verified", rating_avg: 4.9, rating_count: 20, is_demo: true },
  { id: "s-real", user_id: "22222222-2222-4222-8222-222222222222", store_name: "Real Shop", slug: "real", kyc_status: "verified", rating_avg: 4.5, rating_count: 3, is_demo: false },
];
const img = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='8' height='10'><rect width='8' height='10' fill='%23e11d48'/></svg>";
const PRODUCTS = [
  { id: "p-demo", seller_id: "s-demo", title: "Velocity Red", category: "sneakers", price_kes: 3999, stock: 9, images: [img], color_hex: "#e11d48", sizes: [], status: "active", rating_count: 0, sold_count: 50 },
  { id: "p-real", seller_id: "s-real", title: "Kitenge Tote", category: "accessories", price_kes: 2500, stock: 4, images: [img], color_hex: "#d4a24c", sizes: ["S", "M"], status: "active", rating_count: 0, sold_count: 10 },
];

const CT = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" };

/** One browser context with the pretend internet. `state` records what the page asked for. */
async function world(browser, { ua, seller = false, breakScript = "" } = {}) {
  const state = { calls: [], created: null, session: null, inserted: null, patched: null };
  const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 420, height: 860 } });
  await ctx.route("**/*", async (route) => {
    const req = route.request(); const u = new URL(req.url());
    const json = (b, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: JSON.stringify(b) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
    // ---- the website itself, from disk ----
    if (u.origin === SITE || u.origin === "https://www.auroraprime.co.ke" || u.origin === "https://aurora-empire.vercel.app") {
      if (breakScript && /^\/hypecraft\/assets\/.*\.js$/.test(u.pathname)) // a failed download, or code an old WebView can't read
        return breakScript === "missing" ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ contentType: "text/javascript", body: "const x = ;" });
      let p = join(ROOT, decodeURIComponent(u.pathname));
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
      if (!existsSync(p)) return route.fulfill({ status: 404, body: "not found" });
      return route.fulfill({ status: 200, contentType: CT[extname(p)] || "application/octet-stream", body: readFileSync(p) });
    }
    // ---- Primegram's sign-in page: approves at once and returns to Aurora AI ----
    if (u.origin === "https://primegramx.co.ke" && u.pathname === "/connect") {
      state.connect = Object.fromEntries(u.searchParams);
      state.connectFrom = req.headers()["referer"] || "";
      const back = `${PRIMEGRAM_RETURNS}code=CODE123&state=${encodeURIComponent(u.searchParams.get("state"))}`;
      return route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back)})</script>` });
    }
    // ---- Paystack's secure page ----
    if (u.hostname === "checkout.paystack.com") return route.fulfill({ contentType: "text/html", body: "<h1>Paystack</h1>" });
    if (u.origin !== SB) return route.fulfill({ status: 404, body: "" }); // fonts, analytics: nothing else is reachable
    // ---- pretend Supabase ----
    const body = req.postData() ? (() => { try { return JSON.parse(req.postData()); } catch { return req.postData(); } })() : null;
    state.calls.push({ method: req.method(), path: u.pathname, search: u.search, body });
    const signedIn = (req.headers()["authorization"] || "").includes(jwt().split(".")[1]);
    if (u.pathname === "/auth/v1/user") return signedIn ? json(USER) : json({ msg: "no" }, 401);
    if (u.pathname === "/auth/v1/token") {
      if (body?.email === USER.email && body?.password === "secret12") return json({ access_token: jwt(), refresh_token: "r1", expires_in: 3600, token_type: "bearer", user: USER });
      return json({ error: "invalid_grant", error_description: "Invalid login credentials" }, 400);
    }
    if (u.pathname === "/auth/v1/logout") return route.fulfill({ status: 204 });
    if (u.pathname === "/functions/v1/bz-session") {
      state.session = body;
      return body?.token === TOKEN ? json({ access_token: jwt(), refresh_token: "r1" }) : json({ error: "That Primegram sign-in has expired. Sign in again." }, 401);
    }
    if (u.pathname === "/functions/v1/bz-checkout") {
      if (body.action === "config") return json({ provider: "paystack", test: false, simulate: false });
      if (!signedIn) return json({ error: "Sign in to check out." }, 401);
      if (body.action === "sweep") return json({ checked: {} });
      if (body.action === "create") { state.created = body; return json({ checkout: { payment_ref: "BZ-ABCDEF123456", total_kes: 2750 }, next: { type: "redirect", url: "https://checkout.paystack.com/pay123" } }); }
      if (body.action === "verify") return json({ status: "paid" });
    }
    if (u.pathname === "/functions/v1/bz-ai") return json({ products: PRODUCTS, reply: "Here you go", filters: {} });
    if (u.pathname === "/rest/v1/rpc/connect_exchange") {
      state.exchange = body;
      return body.p_code === "CODE123" && body.p_app === "aurora-ai" ? json(ACCOUNT) : json(null);
    }
    if (u.pathname === "/rest/v1/rpc/bz_is_admin") return json(false);
    if (u.pathname === "/rest/v1/rpc/bz_fit_advice") return json(null);
    if (u.pathname === "/rest/v1/bz_products") {
      if (req.method() === "POST") { state.inserted = body; return route.fulfill({ status: 201, body: "" }); }
      if (req.method() === "PATCH") { state.patched = { body, search: u.search }; return route.fulfill({ status: 204, body: "" }); }
      if (u.searchParams.get("seller_id") === "eq.s-mine") return json([{ ...PRODUCTS[1], id: "p-mine", seller_id: "s-mine", title: "My Hoodie" }]);
      return json(PRODUCTS);
    }
    if (u.pathname === "/rest/v1/bz_sellers") {
      if (u.searchParams.get("user_id") === `eq.${USER.id}`) {
        const me = { id: "s-mine", user_id: USER.id, store_name: "Wanjiru Wear", slug: "ww", kyc_status: "verified", city: "Nairobi" };
        return (req.headers()["accept"] || "").includes("object") ? (seller ? json(me) : json({}, 406)) : json(seller ? [me] : []);
      }
      return json(SELLERS);
    }
    if (u.pathname.startsWith("/storage/v1/object/bz-media/")) { state.uploaded = (state.uploaded || 0) + 1; return json({ Key: u.pathname }); }
    if ((req.headers()["accept"] || "").includes("vnd.pgrst.object")) return json({}, 406);
    return json([]); // every other table: empty
  });
  return { ctx, state };
}

const browser = await playwright.chromium.launch();
const open = async (w, path) => { const page = await w.ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e))); await page.goto(SITE + path); return (lastPage = Object.assign(page, { errors })); };
const toast = (page, text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 8000 });

await test("the store opens as HypeCraft with products and no errors", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.getByText("Kitenge Tote").first().waitFor();
  eq(await page.title(), "HypeCraft");
  assert(await page.locator("header").getByText("Craft").isVisible(), "wordmark");
  assert(!(await page.content()).includes("Aurora Market"), "old name still shown");
  eq(page.errors, [], "page errors");
  await w.ctx.close();
});

await test("demo listings are marked and can't be bought", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.getByText("Velocity Red").first().click();
  const buy = page.getByRole("button", { name: /Demo · not for sale/ });
  await buy.waitFor();
  assert(await buy.isDisabled(), "buy button should be disabled");
  assert(await page.getByRole("button", { name: "Add", exact: true }).isDisabled(), "add should be disabled");
  await w.ctx.close();
});

await test("checkout asks people to sign in first", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.getByText("Kitenge Tote").first().click();
  await page.getByRole("button", { name: "M", exact: true }).click();
  await page.getByRole("button", { name: /Instant Escrow Buy/ }).click();
  await page.getByPlaceholder("Full name").fill("Wanjiru");
  await page.getByPlaceholder("Town").fill("Nairobi");
  await page.getByPlaceholder("Street, building, landmark").fill("Moi Avenue");
  await page.getByRole("button", { name: /into escrow/ }).click();
  await page.getByRole("button", { name: /Continue with Google/ }).waitFor();
  eq(w.state.created, null, "no checkout without an account");
  await w.ctx.close();
});

await test("Continue with Google goes through Primegram and comes back signed in (website)", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: /Continue with Google/ }).click();
  await page.waitForURL(`${SITE}/hypecraft/`, { timeout: 15000 }); // back on the site that asked, not Primegram's return address
  await page.getByRole("button", { name: "Sign out" }).waitFor({ timeout: 10000 });
  eq(w.state.connect.app, "aurora-ai", "Primegram app id");
  eq(w.state.connect.channel, "web");
  assert(/^[A-Za-z0-9_-]{43}$/.test(w.state.connect.challenge), "PKCE challenge");
  eq(w.state.exchange.p_code, "CODE123");
  eq(w.state.session, { token: TOKEN }, "key traded for a session");
  eq(new URL(page.url()).hash, "", "key removed from the address");
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("ae:account")));
  eq(kept.token, TOKEN, "key kept for the rest of the site");
  assert(w.state.calls.some((c) => c.path === "/functions/v1/bz-checkout" && c.body?.action === "sweep"), "unconfirmed payments re-checked");
  eq(page.errors, []);
  await w.ctx.close();
});

await test("Android app: Google sign-in returns to the app through hypecraft://signin", async () => {
  const w = await world(browser, { ua: APP_UA }); const page = await open(w, "/hypecraft/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("in your browser").waitFor();
  // In the app this address opens in the phone's browser (MainActivity.route); here the same browser follows it.
  const leaving = page.waitForRequest((r) => r.url().startsWith(`${SITE}/ai/`));
  await page.getByRole("button", { name: /Continue with Google/ }).click();
  eq(new URL((await leaving).url()).searchParams.get("return"), "hypecraft-app");
  const back = page.getByRole("link", { name: "Back to HypeCraft" });
  await back.waitFor({ timeout: 15000 });
  const href = await back.getAttribute("href");
  assert(href.startsWith("intent://signin?account="), href);
  assert(href.endsWith("#Intent;scheme=hypecraft;package=ke.co.primegramx.hypecraft;end"), "only the HypeCraft app may receive it");
  const account = new URL(href.replace("intent://", "https://x/")).searchParams.get("account");
  // MainActivity.signinUrl turns hypecraft://signin?account=… into this address (tested in test/android).
  const app = await open(w, `/hypecraft/?signin=1#ae-account=${account}`);
  await app.getByRole("button", { name: "Sign out" }).waitFor({ timeout: 10000 });
  eq(new URL(app.url()).search + new URL(app.url()).hash, "", "address cleaned");
  await w.ctx.close();
});

await test("email sign-in, then M-Pesa checkout opens Paystack and the payment is confirmed on return", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByPlaceholder("Email").fill(USER.email);
  await page.getByPlaceholder("Password").fill("wrong-pass");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await page.getByText("Wrong email or password.").waitFor();
  await page.getByPlaceholder("Password").fill("secret12");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await page.getByRole("button", { name: "Sign out" }).waitFor();
  await page.getByText("Kitenge Tote").first().click();
  await page.getByRole("button", { name: "S", exact: true }).click();
  await page.getByRole("button", { name: /Instant Escrow Buy/ }).click();
  await page.getByPlaceholder("Full name").fill("Wanjiru");
  await page.getByPlaceholder("Town").fill("Nairobi");
  await page.getByPlaceholder("Street, building, landmark").fill("Moi Avenue");
  assert(!(await page.getByPlaceholder(/M-Pesa number/).count()), "no phone box: Paystack's page asks for it");
  await page.getByRole("button", { name: /into escrow/ }).click();
  await page.waitForURL("https://checkout.paystack.com/pay123");
  eq(w.state.created.method, "mpesa");
  eq(w.state.created.phone, "");
  eq(w.state.created.items, [{ product_id: "p-real", qty: 1, size: "S" }]);
  assert(/^hc_[a-z0-9]+$/.test(w.state.created.idempotency_key), "idempotency key");
  assert(!("price" in w.state.created.items[0]), "the browser never sends prices");
  // Paystack sends the buyer back with the reference
  await page.goto(`${SITE}/hypecraft/?paid=BZ-ABCDEF123456`);
  await toast(page, "Funds are locked in the escrow vault");
  assert(w.state.calls.some((c) => c.body?.action === "verify" && c.body?.payment_ref === "BZ-ABCDEF123456"), "verified with the server");
  eq(await page.evaluate(() => JSON.parse(localStorage.getItem("hypecraft-bag"))), [], "bag emptied");
  await page.getByRole("heading", { name: "Vault" }).waitFor();
  await w.ctx.close();
});

await test("card checkout uses Paystack's card page", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.evaluate((a) => localStorage.setItem("ae:account", JSON.stringify(a)), ACCOUNT); // signed in on the home page
  await page.evaluate(() => localStorage.setItem("hypecraft-bag", JSON.stringify([{ product_id: "p-real", title: "Kitenge Tote", price: 2500, size: "M", qty: 2, seller_id: "s-real" }])));
  await page.reload();
  await page.getByRole("button", { name: "Sign out" }).waitFor({ timeout: 10000 }); // signed in here too, automatically
  await page.getByRole("button", { name: "Bag" }).click();
  await page.getByPlaceholder("Full name").fill("Wanjiru");
  await page.getByPlaceholder("Town").fill("Nairobi");
  await page.getByPlaceholder("Street, building, landmark").fill("Moi Avenue");
  await page.getByRole("button", { name: "Card" }).click();
  await page.getByRole("button", { name: /into escrow/ }).click();
  await page.waitForURL("https://checkout.paystack.com/pay123");
  eq(w.state.created.method, "card");
  eq(w.state.created.items[0].qty, 2);
  await w.ctx.close();
});

await test("a demo item in the bag stops checkout before any payment starts", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.evaluate((a) => { localStorage.setItem("ae:account", JSON.stringify(a)); localStorage.setItem("hypecraft-bag", JSON.stringify([{ product_id: "p-demo", title: "Velocity Red", price: 3999, qty: 1, seller_id: "s-demo" }])); }, ACCOUNT);
  await page.reload();
  await page.getByRole("button", { name: "Sign out" }).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Bag" }).click();
  await page.getByText("Demo listing · not for sale").waitFor();
  await page.getByPlaceholder("Full name").fill("Wanjiru");
  await page.getByPlaceholder("Town").fill("Nairobi");
  await page.getByPlaceholder("Street, building, landmark").fill("Moi Avenue");
  await page.getByRole("button", { name: /into escrow/ }).click();
  await toast(page, "is a demo listing");
  eq(w.state.created, null);
  await w.ctx.close();
});

await test("signing out stays signed out (the home page's key doesn't sign you back in)", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.evaluate((a) => localStorage.setItem("ae:account", JSON.stringify(a)), ACCOUNT);
  await page.reload();
  await page.getByRole("button", { name: "Sign out" }).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in" }).waitFor();
  await page.reload();
  await page.getByText("Kitenge Tote").first().waitFor();
  await page.waitForTimeout(800);
  assert(await page.getByRole("button", { name: "Sign in" }).isVisible(), "should still be signed out");
  await w.ctx.close();
});

await test("the old /market/ address forwards to HypeCraft, keeping a payment reference", async () => {
  const w = await world(browser); const page = await open(w, "/market/?paid=BZ-ABCDEF123456");
  await page.waitForURL(/\/hypecraft\//);
  eq(new URL(page.url()).pathname, "/hypecraft/");
  await w.ctx.close();
  const old = await world(browser, { ua: APP_UA.replace("HypeCraftAndroid/1.0", "AuroraMarketAndroid/1.0") });
  const p2 = await open(old, "/market/");
  await p2.getByText("Aurora Market is now HypeCraft").waitFor();
  eq(await p2.getByRole("link", { name: "Get the HypeCraft app" }).getAttribute("href"), "https://auroraprime.co.ke/downloads/hypecraft.apk");
  await old.ctx.close();
});

await test("seller studio: list a product with sizes, then edit and pause it", async () => {
  const w = await world(browser, { seller: true }); const page = await open(w, "/hypecraft/");
  await page.evaluate((a) => localStorage.setItem("ae:account", JSON.stringify(a)), ACCOUNT);
  await page.reload();
  await page.getByRole("button", { name: "Sign out" }).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Vault" }).click();
  await page.getByRole("button", { name: "Sell" }).click();
  await page.getByRole("button", { name: /New product/ }).click();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator('input[type=file][multiple]').setInputFiles({ name: "shoe.heic", mimeType: "image/png", buffer: png });
  await page.getByPlaceholder("Title").fill("Air Nairobi");
  await page.getByPlaceholder("Price KES").fill("4500");
  await page.getByPlaceholder(/Sizes, comma separated/).fill("40, 41, 42");
  await page.getByRole("button", { name: "Publish" }).click();
  await toast(page, "Listed");
  eq(w.state.inserted.size_kind, "shoe", "size type the database accepts");
  eq(w.state.inserted.sizes, ["40", "41", "42"]);
  assert(w.state.inserted.images[0].endsWith(".jpg"), "photo converted to JPEG: " + w.state.inserted.images[0]);
  await page.getByRole("button", { name: /Edit/ }).first().click();
  await page.getByLabel("Stock").waitFor(); await page.waitForTimeout(500);
  await page.getByLabel("Stock").fill("0");
  await page.getByLabel(/Listed/).uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await toast(page, "Saved");
  eq(w.state.patched.body.stock, 0);
  eq(w.state.patched.body.status, "draft");
  assert(w.state.patched.search.includes("id=eq.p-mine"), "only that product is changed");
  await w.ctx.close();
});

// ---- never a blank dark screen ----
const visibleText = async (page) => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").trim();
await test("if the app's script can't download, the page says so and offers Try again (not a black screen)", async () => {
  const w = await world(browser, { breakScript: "missing" }); const page = await open(w, "/hypecraft/");
  await page.getByText("HypeCraft didn’t finish loading").waitFor({ timeout: 8000 });
  assert(await page.getByRole("button", { name: "Try again" }).isVisible(), "Try again button");
  await w.ctx.close();
});
await test("on a WebView too old for the code, the page explains how to fix it", async () => {
  const w = await world(browser, { breakScript: "unreadable" }); const page = await open(w, "/hypecraft/");
  await page.getByText("too old for HypeCraft").waitFor({ timeout: 8000 });
  assert((await visibleText(page)).includes("Android System WebView"), "update advice");
  await w.ctx.close();
});
await test("works without newer browser features (globalThis, Object.fromEntries, crypto.randomUUID)", async () => {
  const w = await world(browser);
  await w.ctx.addInitScript(() => { delete window.globalThis; delete Object.fromEntries; delete window.queueMicrotask; Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true }); });
  const page = await open(w, "/hypecraft/");
  await page.getByText("Kitenge Tote").first().waitFor();
  eq(page.errors, [], "page errors");
  eq(await page.evaluate(() => typeof crypto.randomUUID), "function", "stand-in installed");
  await w.ctx.close();
});
await test("a damaged saved bag doesn't stop the store from opening", async () => {
  for (const saved of ['{"oops":1}', "not json", '[null, 5, {"product_id": 1}]']) {
    const w = await world(browser);
    await w.ctx.addInitScript((v) => localStorage.setItem("hypecraft-bag", v), saved);
    const page = await open(w, "/hypecraft/");
    await page.getByText("Kitenge Tote").first().waitFor();
    eq(page.errors, [], `page errors with ${saved}`);
    await w.ctx.close();
  }
});
await test("the app's own content replaces the loading screen", async () => {
  const w = await world(browser); const page = await open(w, "/hypecraft/");
  await page.getByText("Kitenge Tote").first().waitFor();
  eq(await page.locator("#hc-boot").count(), 0, "loading screen gone");
  eq(await page.evaluate(() => window.__hcReady), true);
  await page.waitForTimeout(500);
  assert(!(await visibleText(page)).includes("taking longer"), "no false alarm");
  await w.ctx.close();
});

await browser.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
