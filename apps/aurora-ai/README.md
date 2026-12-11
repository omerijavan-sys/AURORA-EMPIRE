# Aurora AI

Aurora from Primegram X, on her own, served at `/ai/`. The Aurora files in `src/` are copied unchanged from
`liquid-dream-social` (`src/components/PrimeAIChat.tsx`, `SiriAssistant.tsx`, `AuroraAura.tsx` and everything they import),
so she looks and works as she does in Primegram X: the orb, Voice mode, "Hey Aurora", image and song creation, Magic mode,
the floating orb and Forge (founder only). People sign in with their Primegram X account (Google or email), and Aurora
uses Primegram's own servers (`prime-ai-chat`, `aurora-stt`, the voice at primegramx.co.ke/api/tts).

Only `src/app/` (sign-in screen and home), `src/main.tsx`, `public/` and the build files are written for this app.

## Build

```sh
./build.sh
```

Builds into `../../ai/` and copies Aurora's artwork to `/aurora/` and `/forge/` at the site root, where Primegram's code looks for it.
Rebuild it, don't edit `ai/` by hand.

## Update from Primegram X

Copy the same files again from `liquid-dream-social/src/` into `src/` (and `public/aurora`, `public/forge` into `site-root/`), then build.

## Other pages' sign-in

The home page, Aurora Bar, Aurora Browser and admin still send people to `/ai/?return=...` to sign in with Primegram.
`public/hub.js` handles that hand-off before the app starts, as the old Aurora AI page did.

## Not the same as in Primegram X

- Saying "open sports" (or any Primegram page) opens that page on primegramx.co.ke.
- Video, audio and document attachments stay on the device: the upload service only accepts primegramx.co.ke. Photos work fully.
- Google sign-in needs `https://auroraprime.co.ke/ai/` (and `auroraai://auth` for the Android app) in the Supabase Auth redirect URLs.
