# AURA FIGHTERS (Android)

The Android app of AURA FIGHTERS, the 3D blocky fighting game. The game itself is the web page in
`../../aurafighters/index.html` (one file; Three.js, MIT licence). This folder wraps it in a small Android app.

| Path | Purpose |
| --- | --- |
| `make-offline.mjs` | Puts Three.js and the fonts inside the page so the app works with no internet |
| `vendor.js` | The parts of Three.js the game uses |
| `android/` | The Android app that shows the game full screen |
| `test/` | Checks that the app's page loads nothing from the internet |

```sh
npm install
npm test           # also writes build/assets/index.html (open it in a browser to try the offline page)
./build.sh         # signed APK in ../../downloads/ (set KEYSTORE and KEYSTORE_PASS)
```

It has its own private key (`aura-fighters.p12`, not in this repository). Keep the key safe, sign every update
with it, and raise `VERSION_CODE` for each release. Change the web game first, then rebuild the APK.
