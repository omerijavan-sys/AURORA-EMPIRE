# AURORA EMPIRE web apps for Android

One shared WebView wrapper (`MainActivity.java.in`) turns a web app into a small signed APK. `apps.json` lists the apps:
Aurora AI (`ke.co.primegramx.auroraai`), Neon, formerly Aurora Browser (`ke.co.primegramx.neonbrowser`; older apps were `ke.co.primegramx.neon`, whose signing key was lost, and `ke.co.primegramx.aurorabrowser`), Aurora Motion (`ke.co.primegramx.auroramotion`), VIBE LAB, PrimeGram Elite (`ke.co.primegramx.elite`), VeriPulse (`ke.co.primegramx.veripulse`, opens veripulse-ahk.pages.dev), EchoVault (`ke.co.primegramx.echovault`, opens aurora-empire.vercel.app/echovault/), BlockTown Stories (`ke.co.primegramx.blocktown`, opens auroraprime.co.ke/blocktown/), CodeForge Live (`ke.co.primegramx.codeforge`, opens aurora-empire.vercel.app/codeforge/) and SnapDoc (`ke.co.primegramx.snapdoc`, opens aurora-empire.vercel.app/snapdoc/).

- Each app opens its live page on aurora-empire.vercel.app, so web updates reach phones without a new APK.
- An app with `bundle` (Neon: `browser` and `compat.js`) carries a copy of those files in the APK. It still opens the live page first, and switches to the copy when that fails (no connection, a server error, or no page after 20 s), so it never opens to an empty screen. Rebuild the APK to refresh the copy.
- Pages listed in `inside` stay in the app (Aurora AI also keeps primegramx.co.ke so Sign in with Primegram finishes in the app); other links open in the browser.
- `awake: true` (BlockTown Stories) keeps the screen on and does not pause the page when the app is left, for pages that make videos. Android may still freeze an app in the background.
- Photo pickers offer the gallery and, on Android 10+, the system camera without a camera permission. Files a page generates (`<a download href="blob:...">`, e.g. Aurora Motion videos) are saved to Downloads › app name.
- An app with `scheme` (PrimeGram Elite: `primegramelite`) gets a sign-in finished in the browser back at `<scheme>://auth#tokens`, because Google refuses to sign in inside a WebView. Add that address to the Supabase Auth redirect URLs.
- `media: true` asks Android for access to photos and videos and opens the gallery (not the Files app) for photo and video pickers. `gallery: true` (PrimeGram Elite 1.3+) also lets the page list and read the phone's photos and videos itself through `window.EliteGallery`, so Elite shows them in its own New post and New story screens (`elite/gallery.js`). Only pages listed in `inside` can use it.
- `mic: true` lets the page use the microphone after Android asks, and `camera: true` the camera (live video in the page, as in VeriPulse); `location: true` does the same for approximate location (Aurora Browser).

- `assistant` (Aurora AI: `{"url": "https://auroraprime.co.ke/ai/assistant"}`) makes the app a "Default digital assistant app" choice in Android's settings and adds "Hey Aurora" with the app closed (files in `assistant/`, ported from Primegram X's Android app). Holding the home or power button, or "Hey Aurora", opens a see-through window with that page over whatever is on screen. "Hey Aurora" is off until switched on in Aurora AI's Settings › Voice: it then runs as a microphone foreground service with a permanent notification, listening offline with Vosk (the ~40 MB English model downloads on the phone the first time). Pages get `window.AuroraAndroid` (`apps/aurora-ai/src/services/assistantBridge.ts`). These apps link against a newer platform jar: set `ANDROID_JAR_ASSISTANT` to an API 34 `android.jar` (or Robolectric's `android-all-14-robolectric-10818077.jar` from Maven Central); Vosk and JNA are downloaded from Maven Central into `build/deps` and checked against Maven's SHA-1.

## Build
```sh
KEYS=/private/folder python3 build.py            # all apps
KEYS=/private/folder python3 build.py aurora-ai  # one app
```
`KEYS` holds `<app>.p12` and `<app>.pass`. Keep it private, never commit it, and sign every update with the same key.
For each release raise `version_code`, then update `data-version` and `data-sha256` on the app's Prime Store listing (`node --test test/*.test.js` checks the hashes).
Needs aapt2, javac, dalvik-exchange, zipalign, apksigner (Ubuntu: `apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23`) and Pillow.
