// Supabase Edge Function (Deno) — server-side Daraja STK Push for Aurora Vault Goal Lock jars.
// Routes:  POST /stk-push   { phone, amount, accountReference, transactionDesc }
//          GET  /stk-status?id=<CheckoutRequestID>
//          POST /callback   (Safaricom → you; set as CallBackURL)
//
// Secrets (supabase secrets set ...): DARAJA_ENV (sandbox|production), DARAJA_CONSUMER_KEY,
// DARAJA_CONSUMER_SECRET, DARAJA_SHORTCODE, DARAJA_PASSKEY, DARAJA_CALLBACK_URL,
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided automatically).
//
// Deploy:  supabase functions deploy mpesa-stk-push --no-verify-jwt
// Then set VITE_DARAJA_PROXY_URL=https://<project>.functions.supabase.co/mpesa-stk-push
// Production hardening: verify the caller's JWT, restrict CORS to your domain, and
// allow-list Safaricom callback IPs.

const env = (k: string) => Deno.env.get(k) ?? '';
const BASE = env('DARAJA_ENV') === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function timestamp() {
  const d = new Date(Date.now() + 3 * 3600_000); // EAT
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

async function token() {
  const res = await fetch(`${BASE}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${btoa(`${env('DARAJA_CONSUMER_KEY')}:${env('DARAJA_CONSUMER_SECRET')}`)}` },
  });
  if (!res.ok) throw new Error(`Daraja OAuth failed: ${res.status}`);
  return (await res.json()).access_token as string;
}

async function db(path: string, init: RequestInit = {}) {
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: env('SUPABASE_SERVICE_ROLE_KEY'), Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates', ...init.headers },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const url = new URL(req.url);
  const route = url.pathname.split('/').pop();

  try {
    if (route === 'stk-push' && req.method === 'POST') {
      const { phone, amount, accountReference, transactionDesc } = await req.json();
      if (!/^254[17]\d{8}$/.test(phone) || !Number.isInteger(amount) || amount < 1) return json({ errorMessage: 'Invalid phone or amount' }, 400);
      const ts = timestamp();
      const shortcode = env('DARAJA_SHORTCODE');
      const res = await fetch(`${BASE}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: shortcode,
          Password: btoa(`${shortcode}${env('DARAJA_PASSKEY')}${ts}`),
          Timestamp: ts,
          TransactionType: 'CustomerPayBillOnline',
          Amount: amount,
          PartyA: phone,
          PartyB: shortcode,
          PhoneNumber: phone,
          CallBackURL: env('DARAJA_CALLBACK_URL'),
          AccountReference: accountReference,
          TransactionDesc: transactionDesc,
        }),
      });
      const body = await res.json();
      if (body.CheckoutRequestID) {
        await db('stk_requests', { method: 'POST', body: JSON.stringify({ checkout_request_id: body.CheckoutRequestID, amount, phone }) });
      }
      return json(body, res.ok ? 200 : 502);
    }

    if (route === 'stk-status' && req.method === 'GET') {
      const id = url.searchParams.get('id') ?? '';
      const res = await db(`stk_requests?checkout_request_id=eq.${encodeURIComponent(id)}&select=*`);
      const [row] = await res.json();
      if (!row) return json({ errorMessage: 'Not found' }, 404);
      return json({ ResultCode: row.result_code ?? undefined, ResultDesc: row.result_desc, MpesaReceiptNumber: row.mpesa_receipt });
    }

    if (route === 'callback' && req.method === 'POST') {
      const cb = (await req.json())?.Body?.stkCallback;
      if (cb?.CheckoutRequestID) {
        const items: { Name: string; Value?: string | number }[] = cb.CallbackMetadata?.Item ?? [];
        const receipt = items.find((i) => i.Name === 'MpesaReceiptNumber')?.Value;
        await db(`stk_requests?checkout_request_id=eq.${encodeURIComponent(cb.CheckoutRequestID)}`, {
          method: 'PATCH',
          body: JSON.stringify({ result_code: String(cb.ResultCode), result_desc: cb.ResultDesc, mpesa_receipt: receipt ?? null, updated_at: new Date().toISOString() }),
        });
      }
      return json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    return json({ errorMessage: 'Not found' }, 404);
  } catch (e) {
    return json({ errorMessage: (e as Error).message }, 500);
  }
});
