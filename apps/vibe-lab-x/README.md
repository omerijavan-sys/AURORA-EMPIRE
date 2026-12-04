# VIBE LAB X
Offline-first viral social app: Leaked Chat Studio, Imposter Pass, Ear Age Test, Squad Wrapped, Aura Decoder.
React + Vite + TypeScript + Tailwind + Capacitor (Android). No backend, no accounts, no external APIs.

    npm install
    npm run dev
    npm run build:apk     # build + `npx cap sync android`
    npx cap open android  # then Build > Build APK(s) in Android Studio

Share links: `?mode=leaked|wrapped|aura&d=<lz-string>`, `?mode=ear&target=18600`.
`src/utils/nativeShare.ts` renders 9:16 PNGs and uses the native share sheet (Capacitor Filesystem + Share), falling back to navigator.share / PNG download on the web.
