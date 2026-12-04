# AURORA VAULT · Aurora Empire

Personal & micro-business finance for M-Pesa users. Paste your M-Pesa SMS, and Aurora Vault turns them into
cash-flow insight, a burn/runway forecast, locked savings jars and an exportable profit report.

**Stack:** React 18 · Vite 6 · TypeScript (strict) · Tailwind CSS v4 · Lucide React. No chart, PDF or backend SDKs.
The production bundle is about 73 KB gzipped.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # parser unit tests (Vitest)
npm run build      # typecheck + production build to dist/
```

Open **SMS Parser → Demo → Import 6** to load six sample Kenyan M-Pesa messages.

## Features

| Area | What it does |
| --- | --- |
| **Smart SMS Parser** (`src/utils/mpesaParser.ts`) | Splits single or bulk pastes by transaction code. Extracts code, amount, counterparty or till, phone, paybill account, date/time, transaction cost and resulting balance. Classifies each as `Inflow`, `Expense`, `Airtime/Data` or `Pochi/Till Transfer`, and assigns a spending category. Skips duplicates and failed transactions, and shows why a message was not parsed. |
| **Cash Flow Dashboard** | Net balance, inflow/outflow/fees/locked chips, a pure-SVG 7-day grouped bar chart and the top 5 spending categories over 30 days. |
| **Daily Burn & Runway** | Average daily burn over 7, 14 or 30 days and runway in days with a run-out date. Cash on hand comes from the latest M-Pesa balance in your SMS, or from a figure you enter. Also shows the monthly cut needed to break even. |
| **Goal Lock Jars** | Savings jars with progress rings. A jar stays locked until a date or until it reaches its target. Deposits go through an M-Pesa STK Push. *Auto Goal Lock* pushes a set % of every new inflow into the jar. Funds can be released only once the jar unlocks. |
| **Financial Summary export** | A branded A4 report (KPIs, profit margin, runway, chart, categories, jars) drawn on canvas. It downloads as a **PNG** or a **PDF** built by a dependency-free PDF writer. |
| **Ledger** | Search, filter by type, change a category inline, delete, and add manual cash entries. |

## Architecture

```
src/
  types.ts                 Domain model (Transaction, Goal, Settings)
  utils/mpesaParser.ts     Regex SMS parser + classifier (+ .test.ts)
  utils/sampleSms.ts       6 demo SMS with dates relative to today
  utils/analytics.ts       Totals, daily flow, categories, burn/runway
  utils/exportSummary.ts   Canvas report → PNG / minimal PDF writer
  services/storage.ts      VaultRepository interface, LocalStorage + Supabase drivers
  services/mpesaDaraja.ts  STK Push client stub (simulator or your server proxy)
  hooks/useVault.ts        App state, imports, Goal Lock automation
  components/              Dashboard, FlowChart, SmsParser, GoalJars, Ledger, UI kit
supabase/
  schema.sql               Tables + Row Level Security
  functions/mpesa-stk-push Deno edge function: OAuth, STK Push, status, callback
```

### Switching to Supabase

1. Run `supabase/schema.sql` in your project.
2. Copy `.env.example` to `.env` and set `VITE_STORAGE_DRIVER=supabase`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. The RLS policies require a signed-in user. Pass `getAccessToken` to `SupabaseRepository`, for example from supabase-js
   auth, and register the repository with `setRepository()`.

### Going live with M-Pesa Daraja

Daraja credentials **must never ship to the browser**. Deploy `supabase/functions/mpesa-stk-push` with your Daraja
secrets, then set `VITE_DARAJA_PROXY_URL` to its URL. Without it, `mpesaDaraja.ts` runs a local simulator, so the whole
Goal Lock flow works offline.

## Privacy

With the default driver, all data stays in your browser's `localStorage`. SMS text is parsed on the device and is never
sent anywhere.
