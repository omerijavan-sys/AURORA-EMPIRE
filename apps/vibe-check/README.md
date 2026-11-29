# Vibe Check

Anonymous replies through a shareable link, as a website (`/vibe/`) and an Android app.

- `VibeCheck.jsx` is the whole app. The database setup SQL is in the comment above `storageService`.
- Replies are stored in the Supabase project named `vibe-check`. The key in the file is a publishable key, which is meant to be public. Never put a secret key here.
- `PUBLIC_URL` in `VibeCheck.jsx` is the address the Android app puts in shared links. If the website moves, change it and release a new APK. Installed apps keep the old address.
- `android/` wraps the same app in a WebView. Its pages are bundled in the APK.

## Build

```sh
KEYSTORE=/path/to/key.p12 KEYSTORE_PASS=... ./build.sh
```

This rebuilds `../../vibe/` and `../../downloads/vibe-check.apk`. Sign every update with the same key and raise `VERSION_CODE`.

## Before a wide launch

There are per-inbox spam limits but no content moderation. Free Supabase projects can pause after about a week of low activity.
