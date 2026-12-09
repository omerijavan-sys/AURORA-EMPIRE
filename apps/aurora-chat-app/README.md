# Aurora Chat (source)

The source of Aurora Chat, the messenger served at `/chat/` (auroraprime.co.ke/chat). React 19, Vite, Tailwind 3, `motion` and Supabase.

Until now only the built files in `../../chat` were in the repo. This folder rebuilds that app as editable code, screen for screen.

## Build

```sh
npm install
npm run build   # type-checks, clears ../../chat/assets (keeps phone-verify.js), builds into ../../chat
```

Commit the rebuilt `../../chat` together with the source change: the site serves the committed files.
`npm run dev` serves it locally at http://localhost:5173/chat/.

`phone-verify.js` (the phone and email verification panel in Settings) is built separately by `../aurora-chat-web`.

## Layout

- `src/lib/backend.ts`: every Supabase call (the `ac_` tables, storage, realtime, `chat-connect-session`, `prime-ai-chat`, `turn-credentials`).
- `src/lib/ctx.ts`: the app state shared by the screens.
- `src/components/Calls.tsx`: one-to-one WebRTC calls; signals go through `ac_call_signals`.
- `src/screens/`: Chats, Status, Calls, Aurora AI, Settings, the open chat and sign-in.

The database tables and functions live in the Primegram Supabase project (`nrtvvddlnreqskzqksss`).
