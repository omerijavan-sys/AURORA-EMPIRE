// Fake credentials, assembled at runtime so no real-looking secret is stored in the source bundle.
const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (role: string) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', ref: 'demoprojectref0001', role, iat: 1700000000, exp: 2000000000 })}.ZmFrZXNpZ25hdHVyZWZvcmRlbW9vbmx5MTIzNDU2`;

export const SAMPLE_CODE = `// DEMO ONLY: every key below is fake
import { createClient } from '@supabase/supabase-js';
import { useState } from 'react';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  '${jwt('service_role')}'
);

const STRIPE_SECRET = '${'sk_live_' + '51Hx9qLkJm3nPzR7tVwYb2Cd'}';
const mpesa = {
  consumerKey: '${'nK4vT9xQ2mLpR7sWzC8bY3dFgH6jA1eU5oIkMnBvCxZqWe9R'}',
  consumerSecret: '${'Zq8Lw3Rt6Yb1Nc7Vx4Mk9Hj2Gf5Dp0SaEuOiPlKmNbVcXzQwErTyUiOp'}',
  passkey: 'bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919',
};
VITE_PAYSTACK_SECRET_KEY=${'sk_live_' + 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'}

export function Comment({ html }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

export async function search(q) {
  const { data } = await supabase.from('posts').select('*').or(\`title.ilike.%\${q}%\`);
  const rows = await db.query(\`SELECT * FROM users WHERE email = '\${q}'\`);
  localStorage.setItem('access_token', session.access_token);
  console.log('session token', session.access_token);
  return data;
}

export async function saveProfile(req) {
  await supabase.from('profiles').update(req.body).eq('id', req.user.id);
  window.location.href = new URLSearchParams(location.search).get('next');
}
`;

export const SAMPLE_SQL = `create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users,
  amount numeric
);
create policy "anyone can do anything" on public.invoices for all to anon using (true) with check (true);
grant all on public.invoices to anon;
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', true);
`;

export const SAMPLE_HEADERS = `HTTP/2 200
content-type: text/html; charset=utf-8
access-control-allow-origin: *
access-control-allow-credentials: true
set-cookie: sb-access-token=eyJdemo0123456789; Path=/
x-powered-by: Express 4.17.1
server: nginx/1.18.0
`;
