# Primegram Elite

A small, data-saving version of Primegram X for low-end phones. It uses Primegram X's own backend
(the same Supabase project), so people sign in with their Primegram X accounts and see the same content.

- Preact instead of React, plain CSS, no 3D, glass or blur effects.
- Hash routes (`#/feed`), so it runs from `/elite/` on the website and inside an Android app without rewrites.

## Run it

```sh
npm install
npm run dev
```

`npm run build:web` builds the website into `../../elite` (served at `/elite/`). `npm run build:app` builds into `build/assets` for the Android app.
Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` unset to use Primegram X's live project.
