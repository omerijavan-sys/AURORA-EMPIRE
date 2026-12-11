# Aurora AI

Aurora from Primegram X, on her own, served at `/ai/`. Her code in `src/` comes from `liquid-dream-social`
(`src/components/PrimeAIChat.tsx`, `SiriAssistant.tsx`, `AuroraAura.tsx`, `AuroraVoicePicker.tsx`, `AuroraPersonaCard.tsx`
and everything they import), so she looks and works as she does in Primegram X: the orb, Voice mode, "Hey Aurora", image and
song creation, Magic mode, the floating orb and Forge (founder only).

On top of that, this app adds (3.1):

- **Free tier.** Without signing in, people get 10 text questions a day through `aurora-ai-chat` (`free: true`), counted
  per hashed device id and network by `ai_free_turn`. Nothing is saved. Voice, photos, images, songs and Aura Code need sign-in.
- **Saved chats.** Signed-in chats are saved with the `ai_my_*` functions and listed in the side menu (`src/app/Sidebar.tsx`)
  with search, rename and delete.
- **Settings** (`src/app/Settings.tsx`, `src/app/settings.ts`): account, personalisation (about you, instructions, style,
  language, Magic mode), memory, voice, chats and data (save on/off, export, delete), connectors (GitHub, location and
  weather, Primegram X), display and accessibility. Personalisation is sent to Aurora as a system message.
- **Models** (`src/app/models.ts`, `src/app/ModelPicker.tsx`): Aether-V1 (default), Krypton, Vortex-Coder, Obsidian-1 and
  Apex-1, picked under the orb, in Settings, and separately for Aura Code (Vortex-Coder). Signed in on Aether-V1 and in Voice
  mode, Aurora answers through Primegram's `prime-ai-chat` as before; every other choice goes to `aurora-ai-chat` with
  `model`, which maps each name to real AI models (see the function) with daily limits from `ai_my_model_turn`.
  Guests get Aether-V1, Krypton and Vortex-Coder within their 10 free questions.
- **Aura Code** (`src/app/code/`): Aurora reads and edits files in the user's GitHub repositories, shows a diff, then commits,
  pushes, opens a pull request, merges and runs workflows or GitHub Pages. It talks to the GitHub API from the browser with
  a fine-grained token the user pastes; the token stays in the browser (`localStorage`).

Files changed from Primegram's copy, marked "Aurora AI" in the code: `PrimeAIChat.tsx` (free tier, saved chats, menu,
copy and regenerate) and `SiriAssistant.tsx` (sends through `src/app/chatApi.ts`). Everything in `src/app/` is written for this app.

## Build

```sh
./build.sh
```

Builds into `../../ai/` and copies Aurora's artwork to `/aurora/` and `/forge/` at the site root, where Primegram's code looks for it.
Rebuild it, don't edit `ai/` by hand.

## Update from Primegram X

Copy the same files again from `liquid-dream-social/src/` into `src/` (and `public/aurora`, `public/forge` into `site-root/`),
then put back the "Aurora AI" changes in `PrimeAIChat.tsx` and `SiriAssistant.tsx`, and build.

## Other pages' sign-in

The home page, Aurora Bar, Aurora Browser and admin still send people to `/ai/?return=...` to sign in with Primegram.
`public/hub.js` handles that hand-off before the app starts, as the old Aurora AI page did.

## Not the same as in Primegram X

- Saying "open sports" (or any Primegram page) opens that page on primegramx.co.ke.
- Video, audio and document attachments stay on the device: the upload service only accepts primegramx.co.ke. Photos work fully.
- Google sign-in needs `https://auroraprime.co.ke/ai/` (and `auroraai://auth` for the Android app) in the Supabase Auth redirect URLs.
