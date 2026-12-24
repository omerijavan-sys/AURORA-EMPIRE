# Aurora AI

Aurora from Primegram X, on her own, served at `/ai/`. Her code in `src/` comes from `liquid-dream-social`
(`src/components/PrimeAIChat.tsx`, `SiriAssistant.tsx`, `AuroraAura.tsx`, `AuroraVoicePicker.tsx`, `AuroraPersonaCard.tsx`
and everything they import), so she looks and works as she does in Primegram X: the orb, Voice mode, "Hey Aurora", image and
song creation, Magic mode, the floating orb and Forge (founder only).

On top of that, this app adds (3.1):

- **Free tier.** Without signing in, people get 10 text questions every 3 hours (Aether-V1) through `aurora-ai-chat` (`free: true`), counted
  per hashed device id and network by `ai_free_turn`. Nothing is saved. Voice, photos, images, songs and Aura Code need sign-in.
- **Saved chats.** Signed-in chats are saved with the `ai_my_*` functions and listed in the side menu (`src/app/Sidebar.tsx`)
  with search, rename and delete.
- **Settings** (`src/app/Settings.tsx`, `src/app/settings.ts`): account, personalisation (about you, instructions, style,
  language, Magic mode), memory, voice, chats and data (save on/off, export, delete), connectors (GitHub, location and
  weather, Primegram X), display and accessibility. Personalisation is sent to Aurora as a system message.
- **Models** (`src/app/models.ts`, `src/app/ModelPicker.tsx`): Aether-V1 (default), Krypton, Vortex-Coder, Obsidian-1 and
  Apex-1, picked under the orb, in Settings, and separately for Aura Code (Vortex-Coder). Signed in on Aether-V1 and in Voice
  mode, Aurora answers through Primegram's `prime-ai-chat` as before; every other choice goes to `aurora-ai-chat` with
  `model`, which maps each name to real AI models (see the function).
- **Plans** (3.3; `src/app/plans.ts`, `src/app/Plans.tsx`): Free (Aether-V1, 10 every 3 hours), Premium (KSh 500 a month:
  Aether-V1, Krypton, Vortex-Coder, 60 every 3 hours), Pro (KSh 2,000: all five models, 5× Premium) and Ultra (KSh 5,000:
  all five, 5× Pro over a week, weekly limit only). Bigger models use more units. Paid with Paystack (M-Pesa or card)
  through `aurora-ai-billing`, 30 days a payment, no auto-renew; the app confirms a payment when Paystack sends the person
  back (`?reference=aai_…`) and again whenever it opens. `aurora-ai-chat` enforces plans; for Aether-V1 through
  `prime-ai-chat` the app counts the question with `ai_plan_turn` first. See `backend/README.md`.
- **Aura Code** (`src/app/code/`): Aurora reads and edits files in the user's GitHub repositories, shows a diff, then commits,
  pushes, opens a pull request, merges and runs workflows or GitHub Pages. It talks to the GitHub API from the browser with
  a fine-grained token the user pastes; the token stays in the browser (`localStorage`).

- **Chat buttons** (3.7): under each answer Copy, Regenerate (any answer; later messages make way), Try another model, Read
  aloud, Good/Bad (`ai_feedback`, admin panel Feedback tab), Share and Branch (`ai_my_chat_branch`); version arrows after a
  regenerate; Edit and Copy on your own messages. Edits and regenerates replace the old turn in the saved chat
  (`ai_my_chat_trim`). A Stop button (Esc), a message box that grows (Shift+Enter for a new line), pasting or dropping
  pictures, a scroll-to-bottom button, tables in answers (remark-gfm), editable code blocks, pinned chats
  (`ai_my_chat_pin`), and Settings folded into rows with a search box.

- **Claude-style features** (3.8):
  - **Documents in chat**: PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), text and code files are read on the device
    (`src/lib/docText.ts`; pdf.js comes from jsDelivr the first time) and Aurora gets their text with the question, for the
    rest of the chat. The file isn't uploaded. Questions with documents go through `aurora-ai-chat`, Aurora Auto included.
  - **Projects** (`src/app/Projects.tsx`): chats grouped with shared instructions and knowledge files (20 files, 400k
    characters a project; only the text is kept). Aurora reads them with every question in the project's chats. Tables
    `ai_projects`, `ai_project_files`, `ai_chats.project_id`, functions `ai_my_project*` and `ai_my_chat_set_project`.
  - **Search inside chats**: the side menu's search finds words in every saved message too (`ai_my_chat_search`), with a
    snippet.
  - **Web sources**: web results are numbered for Aurora to cite ([1]) and listed under the answer as Sources. "Search the
    web" in the 📎 menu looks every question up (otherwise only questions that sound current).
  - **Workspace**: slash commands (`/plan`, `/build`, `/review`, `/test`, `/init`, `/explain`, `/compact`, `/clear`,
    `/undo`, `/mode`, `/help`, and the project's own from `.aurora/commands/*.md`) and Plan mode (see `WORKSPACE.md`).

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

## Google sign-in: Supabase redirect URLs

Google sign-in comes back to the address the app asks for only if it is on the Supabase project's allowed list
(Authentication → URL Configuration → Redirect URLs). Otherwise Supabase sends people to the Site URL (Primegram X).
Aurora AI needs:

- `https://auroraprime.co.ke/ai/**`
- `https://www.auroraprime.co.ke/ai/**`
- `https://aurora-empire.vercel.app/ai/**`
- `auroraai://auth` (the Android app: Google opens in the phone's browser and comes back here)

The Android app hands the tokens to a page that may already be open by changing only the part after `#`, so the app
also reads them on `hashchange` (`useSignInReturn` in `src/app/App.tsx`).

