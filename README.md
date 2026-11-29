# Aurora Studio

A video editor for Android 10 to 15, built in steps with Kotlin, Jetpack Compose, Media3 and Room.

| Step | Contents | State |
| --- | --- | --- |
| 1 | Project structure, home screen, project list | Written |
| 2 | Video picker, timeline, trim, split, speed, auto-save | Not started |
| 3 | Text, captions, music, beat sync | Not started |
| 4 | Effects, velocity, keyframes, export | Not started |

## Where things are

All Kotlin files are under `app/src/main/java/ke/co/primegramx/studio/`.

| Folder or file | Contents |
| --- | --- |
| `StudioApp.kt`, `AppContainer.kt`, `MainActivity.kt` | App start and shared objects |
| `data/` | Room database, project table and repository |
| `ui/StudioRoot.kt` | Switches between home and the open project |
| `ui/home/` | Home screen, templates, project cards, new project and options sheets, view model |
| `ui/editor/` | Placeholder until Step 2 |
| `ui/components/` | Buttons, press animation, thumbnails, template artwork |
| `ui/theme/` | Colours and type |
| `util/Formatting.kt` | Durations, "edited" times and project names |

## Build

Open this folder in Android Studio (JDK 17) and press Run, or run `./gradlew testDebugUnitTest assembleDebug`.
