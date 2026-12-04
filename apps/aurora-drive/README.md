# AURORA DRIVE

K.I.T.T.-inspired digital cockpit by Aurora Empire. React + Vite + TypeScript + Tailwind + Lucide. No backend, no accounts.

- **Speedometer** from `navigator.geolocation.watchPosition` (high accuracy), km/h and mph, peak speed.
- **G-force reticle** from `DeviceMotionEvent` (iOS permission button included), upright-dash or flat mount, auto-zeroing while parked.
- **Sprint timer** `src/utils/sprint.ts`: arms after 1 s at standstill, extrapolates the exact start, interpolated 0-30 / 0-60 / 0-100 splits, personal bests in `localStorage`.
- **Voice co-pilot** with the Web Speech API, **3 themes**, **Wake Lock**, PWA (installable, offline).
- **Demo Track** simulator for indoor testing.

```
npm install
npm run dev       # needs https or localhost for GPS / motion
npm test          # sprint timer, axis mapping and demo-track tests
npm run build
```
`build.sh` builds the offline Android APK (WebView wrapper, no internet permission). GPS speed is only as good as the phone's GPS (usually 1 Hz), so 0-100 times are accurate to roughly ±0.1 s. Use closed roads or tracks.
