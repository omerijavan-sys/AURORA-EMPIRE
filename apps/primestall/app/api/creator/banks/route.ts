import { route } from "@/lib/server/cf";
import { bearer, json, requireDb } from "@/lib/server/http";
import { Paystack } from "@/lib/server/paystack";
import { authCreator } from "@/lib/server/stores";

const MOCK_BANKS = [
  { name: "M-PESA (mock)", code: "MPESA" },
  { name: "Equity Bank (mock)", code: "68" },
  { name: "KCB Bank (mock)", code: "01" },
];

export const GET = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  const paystack = Paystack.fromEnv(env);
  if (!paystack) return json(MOCK_BANKS);
  const banks = await paystack.listBanks(c.currency);
  return json(banks.map((b) => ({ name: b.name, code: b.code })));
});
