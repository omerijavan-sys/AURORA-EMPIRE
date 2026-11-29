# Aurora Launcher 2

Kotlin, Jetpack Compose, Material 3, MVVM, Room and DataStore. Android 10 or later, target SDK 34.

## Open it

1. Open this folder in Android Studio (Ladybug or newer) and let it sync. It needs JDK 17 and Android SDK 35.
2. Press Run. The debug build installs as a separate app, next to the launcher from Prime Store.

From a terminal: `./gradlew testDebugUnitTest assembleDebug`

A release build (`./gradlew assembleRelease`) is unsigned. To update the Prime Store version it must be
signed with the same key as version 1. Never commit that key.

## Where each file lives

All Kotlin is under `app/src/main/java/ke/co/primegramx/launcher/`.

| File | What it does |
| --- | --- |
| `AuroraApp.kt`, `AppContainer.kt` | Start-up and hand-written dependency injection |
| `MainActivity.kt` | The launcher activity; connects the screen to Android |
| `home/HomeScreen.kt` | Puts the home screen together |
| `home/HomeViewModel.kt` | Screen state and actions (the "VM" in MVVM) |
| `home/AuroraWallpaper.kt`, `DayPart.kt` | Wallpaper for morning, afternoon and night |
| `home/ClockHeader.kt`, `CurrentTime.kt` | Clock, date and greeting |
| `home/IconGrid.kt`, `HomeTile.kt`, `DragState.kt` | 4 x 5 grid with drag and drop |
| `home/HomeGestures.kt` | Swipes, double tap, tap, long press and drag |
| `home/SmartDock.kt` | Five most used apps |
| `home/AppIcon.kt`, `AppMenu.kt` | Icon, label and long-press menu |
| `home/HintCard.kt`, `RemoveZone.kt`, `HomeActions.kt` | Smaller pieces |
| `home/DrawerPlaceholder.kt` | Temporary app list, replaced in Step 2 |
| `data/AppRepository.kt`, `IconCache.kt`, `AppInfo.kt` | Installed apps and cached icons |
| `data/DockRepository.kt`, `DockRanker.kt` | Which apps go in the dock |
| `data/HomeRepository.kt`, `GridMath.kt` | Where home icons are |
| `data/SettingsRepository.kt` | DataStore settings |
| `data/db/` | Room database |
| `system/` | Notifications, screen lock, uninstall, default launcher |
| `ui/theme/` | Brand colours, shapes, glass style |

Unit tests are in `app/src/test/` (grid moves, dock ranking, time of day).

## Step 1 limits

- Double tap to lock needs the app's accessibility service turned on. Android 13 and later may first ask
  you to allow restricted settings for a sideloaded app.
- Swipe down uses an Android call that is not part of the public API, so a phone maker can block it.
- Without usage access the dock counts only apps opened from this launcher.
- The glass style is translucent. It does not blur what is behind it.
- Portrait only. Widgets, swipe actions you can choose, and edit mode come in later steps.
- Google Play now requires a newer target SDK than 34. This matters only if the app goes to Google Play.

## Build order

1. Project and home screen (this step)
2. App drawer and search
3. Settings, themes and gestures
4. Widgets, Focus Mode and usage statistics

The clock uses Space Grotesk, licensed under the SIL Open Font License
(`app/src/main/assets/LICENSE-space-grotesk.txt`).
