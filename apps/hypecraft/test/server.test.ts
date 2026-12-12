// Runs the real Edge Function code (bz-checkout, bz-session) against a pretend Supabase and a pretend Paystack.
// Nothing leaves this machine: every fetch is answered by the fake below.
//   deno test --allow-env --allow-read --config test/deno.json test/server.test.ts
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";

const SB = "https://project.supabase.test";
Deno.env.set("SUPABASE_URL", SB);
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role");
Deno.env.set("SUPABASE_ANON_KEY", "anon");
Deno.env.set("PAYSTACK_SECRET_KEY", "sk_live_pretend");

type Call = { method: string; path: string; query: URLSearchParams; body: any; headers: Headers };
let calls: Call[] = [];
let route: (c: Call) => Response | undefined = () => undefined;
const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const BUYER = { id: "11111111-1111-1111-1111-111111111111", email: "buyer@example.com" };

globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
  const req = new Request(input, init);
  const u = new URL(req.url);
  const text = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
  const c: Call = { method: req.method, path: u.origin + u.pathname, query: u.searchParams, body: text ? JSON.parse(text) : null, headers: req.headers };
  calls.push(c);
  if (c.path === `${SB}/auth/v1/user`) {
    return req.headers.get("Authorization") === "Bearer buyer-jwt" ? ok(BUYER) : ok({ msg: "bad jwt" }, 401);
  }
  const r = route(c);
  if (r) return r;
  return ok({ message: `unexpected ${c.method} ${c.path}` }, 500);
}) as typeof fetch;

// Capture each function's handler instead of starting a server.
const handlers: Record<string, (r: Request) => Promise<Response>> = {};
let loading = "";
(Deno as any).serve = (h: (r: Request) => Promise<Response>) => { handlers[loading] = h; return {} as Deno.HttpServer; };
loading = "checkout"; await import("../supabase/functions/bz-checkout/index.ts");
loading = "session"; await import("../supabase/functions/bz-session/index.ts");

const call = (fn: string, body: unknown, { jwt = "buyer-jwt", origin = "https://auroraprime.co.ke" } = {}) =>
  handlers[fn](new Request("https://fn.test/", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt}`, Origin: origin }, body: JSON.stringify(body) }));
const rpcCalls = (name: string) => calls.filter((c) => c.path === `${SB}/rest/v1/rpc/${name}`);
const paystackCalls = (p: string) => calls.filter((c) => c.path.startsWith(`https://api.paystack.co${p}`));
const CK = { checkout_id: "ck-1", payment_ref: "BZ-ABCDEF123456", total_kes: 4450, status: "pending", replayed: false };
const ITEMS = [{ product_id: "22222222-2222-2222-2222-222222222222", qty: 1, size: "42" }];
const DELIVERY = { name: "Wanjiru", city: "Nairobi", address: "Moi Ave", notes: "" };

/** A table row by id: PostgREST returns one object for maybeSingle (Accept object+json) or an array. */
const rows = (c: Call, list: unknown[]) =>
  (c.headers.get("Accept") ?? "").includes("vnd.pgrst.object") ? (list.length ? ok(list[0]) : ok({ message: "none" }, 406)) : ok(list);

Deno.test("config reports Paystack live mode and never the key", async () => {
  calls = []; route = () => undefined;
  const r = await call("checkout", { action: "config" });
  assertEquals(await r.json(), { provider: "paystack", test: false, simulate: false });
});

Deno.test("checkout refuses people who are not signed in", async () => {
  calls = []; route = () => undefined;
  const r = await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method: "card", items: ITEMS, delivery: DELIVERY }, { jwt: "nobody" });
  assertEquals(r.status, 401);
});

for (const method of ["mpesa", "card"] as const) {
  Deno.test(`${method}: checkout opens Paystack's secure page with the right channel and return address`, async () => {
    calls = [];
    route = (c) => {
      if (c.path === `${SB}/rest/v1/rpc/bz_create_checkout`) return ok(CK);
      if (c.path === "https://api.paystack.co/transaction/initialize") return ok({ status: true, data: { authorization_url: "https://checkout.paystack.com/abc", access_code: "abc", reference: CK.payment_ref } });
      if (c.path === `${SB}/rest/v1/bz_checkouts` && c.method === "PATCH") return ok([]);
    };
    const r = await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method, items: ITEMS, delivery: DELIVERY });
    assertEquals(r.status, 200);
    const j = await r.json();
    assertEquals(j.next, { type: "redirect", url: "https://checkout.paystack.com/abc" });
    const created = rpcCalls("bz_create_checkout")[0].body;
    assertEquals(created.p_method, method);
    assertEquals(created.p_phone, null); // Paystack's page asks for the M-Pesa number
    assertEquals(created.p_buyer, BUYER.id);
    const init = paystackCalls("/transaction/initialize")[0];
    assertEquals(init.headers.get("Authorization"), "Bearer sk_live_pretend");
    assertEquals(init.body.amount, 445000); // cents, from the server's total, never the client's
    assertEquals(init.body.currency, "KES");
    assertEquals(init.body.reference, CK.payment_ref);
    assertEquals(init.body.channels, method === "mpesa" ? ["mobile_money"] : ["card"]);
    assertEquals(init.body.callback_url, `https://auroraprime.co.ke/hypecraft/?paid=${CK.payment_ref}`);
    assertEquals(init.body.email, BUYER.email);
  });
}

Deno.test("checkout ignores prices sent by the browser", async () => {
  calls = [];
  route = (c) => {
    if (c.path === `${SB}/rest/v1/rpc/bz_create_checkout`) return ok(CK);
    if (c.path === "https://api.paystack.co/transaction/initialize") return ok({ status: true, data: { authorization_url: "https://checkout.paystack.com/x", access_code: "x" } });
    if (c.path === `${SB}/rest/v1/bz_checkouts`) return ok([]);
  };
  await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method: "card", items: [{ ...ITEMS[0], price: 1, unit_price_kes: 1 }], delivery: DELIVERY, total_kes: 1 });
  assertEquals(rpcCalls("bz_create_checkout")[0].body.p_items, [{ product_id: ITEMS[0].product_id, qty: 1, size: "42", drop_id: null }]);
  assertEquals(paystackCalls("/transaction/initialize")[0].body.amount, 445000);
});

Deno.test("a return address from someone else's site is not used", async () => {
  calls = [];
  route = (c) => {
    if (c.path === `${SB}/rest/v1/rpc/bz_create_checkout`) return ok(CK);
    if (c.path === "https://api.paystack.co/transaction/initialize") return ok({ status: true, data: { authorization_url: "https://checkout.paystack.com/x", access_code: "x" } });
    if (c.path === `${SB}/rest/v1/bz_checkouts`) return ok([]);
  };
  await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method: "card", items: ITEMS, delivery: DELIVERY }, { origin: "https://evil.example" });
  assertEquals(paystackCalls("/transaction/initialize")[0].body.callback_url, `https://auroraprime.co.ke/hypecraft/?paid=${CK.payment_ref}`);
});

Deno.test("a wrong M-Pesa number is refused before anything is reserved", async () => {
  calls = []; route = () => undefined;
  const r = await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method: "mpesa", phone: "12345", items: ITEMS, delivery: DELIVERY });
  assertEquals(r.status, 400);
  assertEquals(rpcCalls("bz_create_checkout").length, 0);
});

Deno.test("demo listings can't be bought", async () => {
  calls = [];
  route = (c) => c.path === `${SB}/rest/v1/rpc/bz_create_checkout` ? ok({ code: "P0001", message: "DEMO_ITEM:Velocity Red" }, 400) : undefined;
  const r = await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method: "card", items: ITEMS, delivery: DELIVERY });
  assertEquals(r.status, 409);
  assertEquals((await r.json()).error, "Velocity Red is a demo listing and isn't for sale.");
  assertEquals(paystackCalls("/transaction/initialize").length, 0);
});

Deno.test("if Paystack refuses to start, the reserved items are released", async () => {
  calls = [];
  route = (c) => {
    if (c.path === `${SB}/rest/v1/rpc/bz_create_checkout`) return ok(CK);
    if (c.path === "https://api.paystack.co/transaction/initialize") return ok({ status: false, message: "Currency not supported" }, 400);
    if (c.path === `${SB}/rest/v1/rpc/bz_mark_failed`) return ok("failed");
  };
  const r = await call("checkout", { action: "create", idempotency_key: "hc_abcdefgh", method: "card", items: ITEMS, delivery: DELIVERY });
  assertEquals(r.status, 502);
  assertEquals(rpcCalls("bz_mark_failed")[0].body.p_ref, CK.payment_ref);
});

const pendingCk = { id: "ck-1", payment_ref: CK.payment_ref, buyer_id: BUYER.id, method: "mpesa", status: "pending", total_kes: 4450, provider_ref: "PS:abc", created_at: new Date().toISOString() };
function verifyRoute(tx: Record<string, unknown>, markPaid = "paid", ck: Record<string, unknown> = pendingCk) {
  return (c: Call) => {
    if (c.path === `${SB}/rest/v1/bz_checkouts` && c.method === "GET") return rows(c, [ck]);
    if (c.path.startsWith("https://api.paystack.co/transaction/verify/")) return ok({ status: true, data: { reference: CK.payment_ref, currency: "KES", amount: 445000, id: 987, domain: "live", ...tx } });
    if (c.path === `${SB}/rest/v1/rpc/bz_mark_paid`) return ok(markPaid);
    if (c.path === `${SB}/rest/v1/rpc/bz_mark_failed`) return ok("failed");
  };
}

Deno.test("verify: a successful Paystack payment locks the order in escrow", async () => {
  calls = []; route = verifyRoute({ status: "success" });
  const r = await call("checkout", { action: "verify", payment_ref: CK.payment_ref });
  assertEquals(await r.json(), { status: "paid" });
  const paid = rpcCalls("bz_mark_paid")[0].body;
  assertEquals(paid, { p_ref: CK.payment_ref, p_amount_kes: 4450, p_provider_ref: "PS:987", p_is_test: false });
  // the checkout is looked up for this buyer only
  const lookup = calls.find((c) => c.path === `${SB}/rest/v1/bz_checkouts`)!;
  assertEquals(lookup.query.get("buyer_id"), `eq.${BUYER.id}`);
});

Deno.test("verify: a payment in another currency or for another reference is not accepted", async () => {
  calls = []; route = verifyRoute({ status: "success", currency: "USD" });
  assertEquals(await (await call("checkout", { action: "verify", payment_ref: CK.payment_ref })).json(), { status: "pending" });
  calls = []; route = verifyRoute({ status: "success", reference: "BZ-000000000000" });
  assertEquals(await (await call("checkout", { action: "verify", payment_ref: CK.payment_ref })).json(), { status: "pending" });
  assertEquals(rpcCalls("bz_mark_paid").length, 0);
});

Deno.test("verify: a buyer still on Paystack's page (abandoned) is not failed", async () => {
  calls = []; route = verifyRoute({ status: "abandoned" });
  assertEquals(await (await call("checkout", { action: "verify", payment_ref: CK.payment_ref })).json(), { status: "pending" });
  assertEquals(rpcCalls("bz_mark_failed").length, 0);
});

Deno.test("verify: a declined payment releases the items and says why", async () => {
  calls = []; route = verifyRoute({ status: "failed", gateway_response: "Insufficient funds" });
  assertEquals(await (await call("checkout", { action: "verify", payment_ref: CK.payment_ref })).json(), { status: "failed", reason: "Insufficient funds" });
  assertEquals(rpcCalls("bz_mark_failed")[0].body, { p_ref: CK.payment_ref, p_reason: "PS:failed" });
});

Deno.test("verify: money that arrives after the items were released is flagged for a refund", async () => {
  calls = []; route = verifyRoute({ status: "success" }, "late_refund_due", { ...pendingCk, status: "expired" });
  assertEquals(await (await call("checkout", { action: "verify", payment_ref: CK.payment_ref })).json(), { status: "late_refund_due" });
});

Deno.test("verify: another buyer's checkout is not found", async () => {
  calls = []; route = (c) => (c.path === `${SB}/rest/v1/bz_checkouts` ? rows(c, []) : undefined);
  assertEquals((await call("checkout", { action: "verify", payment_ref: CK.payment_ref })).status, 404);
});

Deno.test("sweep: confirms payments made by people who never came back, skips settled failures", async () => {
  calls = [];
  const list = [pendingCk, { ...pendingCk, id: "ck-2", payment_ref: "BZ-FFFFFFFFFFFF", status: "expired", provider_ref: "PS:failed" }];
  route = (c) => {
    if (c.path === `${SB}/rest/v1/bz_checkouts` && c.method === "GET") return ok(list);
    return verifyRoute({ status: "success" })(c);
  };
  const j = await (await call("checkout", { action: "sweep" })).json();
  assertEquals(j, { checked: { [CK.payment_ref]: "paid" } });
  assertEquals(paystackCalls("/transaction/verify/").length, 1);
  const q = calls.find((c) => c.path === `${SB}/rest/v1/bz_checkouts`)!.query;
  assertEquals(q.get("buyer_id"), `eq.${BUYER.id}`);
});

// ---------- bz-session: Primegram key → session ----------
const TOKEN = "A".repeat(43);
async function sha256hex(s: string) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sessionRoute({ found = true, banned = false, email = BUYER.email } = {}) {
  return (c: Call) => {
    if (c.path === `${SB}/rest/v1/connect_sessions`) return rows(c, found ? [{ user_id: BUYER.id, expires_at: "2099-01-01T00:00:00Z" }] : []);
    if (c.path === `${SB}/rest/v1/rpc/connect_banned`) return ok(banned);
    if (c.path === `${SB}/auth/v1/admin/users/${BUYER.id}`) return ok({ ...BUYER, email });
    if (c.path === `${SB}/auth/v1/admin/generate_link`) return ok({ ...BUYER, action_link: "x", email_otp: "1", hashed_token: "hashed", redirect_to: "", verification_type: "magiclink" });
    if (c.path === `${SB}/auth/v1/verify`) return ok({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600, token_type: "bearer", user: BUYER });
  };
}

Deno.test("sign-in: a valid Primegram key becomes a session for the same account", async () => {
  calls = []; route = sessionRoute();
  const r = await call("session", { token: TOKEN }, { jwt: "anon" });
  assertEquals(r.status, 200);
  assertEquals(await r.json(), { access_token: "new-access", refresh_token: "new-refresh" });
  const q = calls.find((c) => c.path === `${SB}/rest/v1/connect_sessions`)!.query;
  assertEquals(q.get("token_hash"), `eq.\\x${await sha256hex(TOKEN)}`); // only the hash is looked up
  assertEquals(q.get("app"), "eq.aurora-ai");
  assertMatch(q.get("expires_at") ?? "", /^gt\./);
  assertEquals(calls.find((c) => c.path.endsWith("/generate_link"))!.body.email, BUYER.email);
});

Deno.test("sign-in: unknown, malformed or banned keys get nothing", async () => {
  calls = []; route = sessionRoute({ found: false });
  assertEquals((await call("session", { token: TOKEN }, { jwt: "anon" })).status, 401);
  calls = []; route = sessionRoute();
  assertEquals((await call("session", { token: "short" }, { jwt: "anon" })).status, 400);
  assertEquals((await call("session", { token: "x".repeat(30) + "<script>" }, { jwt: "anon" })).status, 400);
  calls = []; route = sessionRoute({ banned: true });
  assertEquals((await call("session", { token: TOKEN }, { jwt: "anon" })).status, 403);
  assert(!calls.some((c) => c.path.endsWith("/generate_link")));
});
