# Aurora Launcher 2

An Android home screen by AURORA EMPIRE. Kotlin, Jetpack Compose, Material 3, MVVM, Room and DataStore.
Android 10 or later, target SDK 34.

## Open it

1. Open this folder in Android Studio (Ladybug or newer) and let it sync. It needs JDK 17 and Android SDK 35.
2. Press Run. The debug build installs as a separate app, next to the launcher from Prime Store.

From a terminal: `./gradlew testDebugUnitTest assembleDebug`

## Release it

1. Raise `versionCode` and `versionName` in `app/build.gradle.kts`.
2. Run `./gradlew assembleRelease`. The APK it makes is unsigned.
3. Align it with `zipalign`, then sign it with `apksigner` and the same key as every earlier version, or
   phones will refuse to install the update. Keep that key and its password private. Never commit them.
4. Copy the signed file to `downloads/aurora-launcher.apk` and update the listing in `store.html`.

Pushing to the `aurora-launcher-build` branch builds, tests and runs the app on Android 10 and Android 14
emulators with GitHub Actions. The files in `ci/` do the work.

## Where each file lives

All Kotlin is under `app/src/main/java/ke/co/primegramx/launcher/`.

| Folder or file | What it holds |
| --- | --- |
| `AuroraApp.kt`, `AppContainer.kt` | Start-up and hand-written dependency injection |
| `MainActivity.kt`, `MainDialogs.kt` | The one activity; connects the screens to Android |
| `home/` | Wallpaper, clock, icon grid, drag and drop, gestures, smart dock, app menu |
| `drawer/` | App list, folders, A to Z scroller, search results |
| `search/` | Aurora Search: ranking, sums, contacts, files, phone settings |
| `settings/` | Themes, icons, gestures, widgets, weather, privacy |
| `privacy/` | Hidden apps, PIN and fingerprint |
| `widgets/` | Weather, battery, music, calendar, to-do and Android widgets |
| `usage/` | Screen time and daily limits |
| `system/` | Notifications, lock, uninstall, default launcher, accessibility service |
| `data/` | Installed apps, categories, icons, icon packs, settings, Room database |
| `ui/` | Brand colours, themes, glass style, shared pieces |

Unit tests are in `app/src/test/`.

## How some features work

- **Folders** are sorted automatically from a list of well-known apps, what each app declares, and its name.
  Hold an app and choose "Move to folder" to correct it.
- **Aurora Search** runs on the phone. It is ranking and matching, not an online AI service.
- **Weather** comes from [MET Norway](https://api.met.no/) (CC BY 4.0) through `api/weather` on the
  AURORA EMPIRE site, which MET asks mobile apps to do. Coordinates are rounded to about one kilometre.
- **App limits** stop an app when you open it from Aurora. To enforce them wherever the app is opened,
  turn on the accessibility service and usage access.

## Limits

- Double tap to lock needs the accessibility service. Android 13 and later may first ask you to allow
  restricted settings for a sideloaded app.
- Swipe down uses an Android call that is not part of the public API, so a phone maker can block it.
- Without usage access the dock counts only apps opened from this launcher.
- File search covers photos, videos and music. Android does not let a launcher read other documents.
- The music widget controls playback but does not show the track name.
- Hidden apps are hidden from the launcher. Android's own settings still list them.
- A forgotten PIN can only be reset by clearing the app's data, unless fingerprint unlock works.
- The glass style is translucent. It does not blur what is behind it.
- Portrait only.
- Google Play now requires a newer target SDK than 34. This matters only if the app goes to Google Play.

The clock uses Space Grotesk, licensed under the SIL Open Font License
(`app/src/main/assets/LICENSE-space-grotesk.txt`).
