# Prime Store for Android

A small app that shows the live store page (`store.html`) and turns each Android download into Install, Update or Open. New apps and new versions appear without updating this app.

## How the page and the app work together

Each Android download link in `store.html` carries:

| Attribute | Meaning |
| --- | --- |
| `data-package` | The app's Android package name |
| `data-version` | `versionCode` of the file. Leave it out if the file changes outside this repository |
| `data-sha256` | Hash of the file. The app refuses a download that doesn't match |
| `data-min-sdk`, `data-needs` | Optional lowest Android API level, and its name |

After replacing an APK in `downloads/`, update its version and hash. `node --test test/*.test.js` checks the hashes.

The app can ask Android to uninstall an app, and opens the file picker for the upload form.

The app only downloads from the store's own address and `primegramx.co.ke`, checks the package name, and asks once for Android's permission to install apps, and hands the file to Android's installer, which asks the person before installing. Every other link opens in the browser. If the website moves, change `LIVE_URL` in `build.sh` and release a new APK.

## Sign in with Primegram

The page offers sign-in only when the app says it can (`canSignIn()`, version 1.1 and newer). Primegram opens in the browser and sends the answer to `primestore://signin?...`; the app passes it to the page as `store.html#signin&...`. The page trades the one-time code for a key using a secret that never leaves it (`store-account.js`).

## Build

```sh
KEYSTORE=/path/to/key.p12 KEYSTORE_PASS=... ./build.sh
```

This writes `../../downloads/prime-store.apk`. Sign every update with the same key, raise `VERSION_CODE`, then update the link in `store.html`. The key changed at 1.3, so anyone on 1.2 or older has to uninstall first.

About twice a day the app reads the store page and notifies the person when an installed app is behind. It checks apps listed in `store.html`, not developers’ apps.
