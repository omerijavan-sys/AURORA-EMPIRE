# Aurora Chase

An original 3D street-racing game for Android: three tracks, three cars, rival racers, traffic and police.
All art and sound are made in code. 3D drawing uses [Three.js](https://threejs.org/) (MIT licence).

| Path | Purpose |
| --- | --- |
| `src/sim.js` | Rules and physics, with no graphics |
| `src/scene.js` | Tracks, scenery and cars in 3D |
| `src/main.js`, `web/` | Controls, menus and screens |
| `src/audio.js` | Synthesised sound |
| `android/` | The Android app that shows the game |
| `test/` | Race tests using a simple automatic driver |

```sh
npm install
npm test
npm run bundle     # then open build/assets/index.html in a browser
./build.sh         # signed APK in ../../downloads/ (set KEYSTORE and KEYSTORE_PASS)
```

It is signed with the same private key as Aurora Launcher. Keep that key safe, and raise `VERSION_CODE` for each release.
