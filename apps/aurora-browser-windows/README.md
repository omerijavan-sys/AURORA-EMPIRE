# Aurora Browser for Windows

An Electron app that opens the live Aurora Browser (`https://aurora-empire.vercel.app/browser/`), so web updates reach the PC
without a new download. What it adds to the web page:

- **Every site opens.** The web app asks the page service whether a site allows framing. When it doesn't, it calls
  `window.AuroraNative.openSite(url)` (the same bridge the Android app offers) and the app shows the site in a full-window
  site view with a glass bar (back to Aurora, shield, reload, open in the default browser). Links and `window.open` to
  other sites open there too. Only `http` and `https` addresses are opened.
- **Ad and tracker blocker.** The domain list is the Android one (`../webview-apps/AdBlock.java.in`, copied to
  `src/adblock-hosts.json`). Requests from the site view are cancelled before they leave the PC; the shield counts them
  and turns blocking off. The choice is remembered.
- **Microphone** for Aurora's own page only. A website can ask for microphone, camera or location; the app asks first.
- Plain Chrome user agent, single instance, remembered window size, retry page when offline, no Node access in any page.

`src/` is the app, `installer/` builds the Windows installer, `test/run.cjs` runs the real app under Electron.

## Build (on Linux, no Wine)
```sh
npm install
npm run build        # dist/Aurora-Browser-Setup.exe  (needs GitHub access once, for Electron and NSIS)
```
The installer is made with NSIS directly (`installer/installer.nsi`) because electron-builder's installer step needs Wine.
The exe's icon and version details are written with `resedit`. The installer is per-user, needs no administrator rights,
and is **not code-signed**, so Windows SmartScreen shows "Windows protected your PC" (More info, then Run anyway).

## Test
```sh
PLAYWRIGHT_PATH=$(npm root -g)/playwright xvfb-run -a node test/run.cjs
AURORA_APP=$PWD/dist/win-unpacked/resources/app.asar ... # the same tests against the packaged app
```
The tests run on Linux. Nobody has run the Windows installer on a real Windows PC from this build environment.

## Release
Copy `dist/Aurora-Browser-Setup.exe` to `downloads/Aurora-Browser-Windows.exe`, set the new `data-version` and `data-sha256`
on the Windows row of the Aurora Browser listing in `store.html`, run `node scripts/app-pages.mjs` and
`node --test test/*.test.js`.
