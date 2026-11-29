# Aurora Studio

A video editor for Android 10 to 15, built in steps with Kotlin, Jetpack Compose, Media3 and Room.

| Step | Contents | State |
| --- | --- | --- |
| 1 | Project structure, home screen, project list | Written |
| 2 | Video picker, timeline, trim, split, speed, auto-save | Written |
| 3 | Text, captions, music, beat sync | Not started |
| 4 | Effects, velocity, keyframes, export | Not started |

## Using the editor

| To do this | Do this |
| --- | --- |
| Add videos | "Choose videos", the round + on the video track, or "Add" |
| Move through the video | Swipe the timeline. The white line is the playhead |
| Zoom the timeline | Pinch with two fingers |
| Trim | Tap a clip, then drag a blue handle. Or use "Start here" and "End here" |
| Split | Press and hold a clip, or put the playhead on it and tap "Split" |
| Change speed | Tap "Speed": 0.25x to 4x |
| Reorder, copy, remove | Tap a clip, then "Earlier", "Later", "Duplicate" or "Delete" |
| Undo, redo | The arrows beside the play button |

Changes are saved as they are made, again every 10 seconds, and when the app leaves the screen.

The app does not copy videos or change them. It remembers which part of each file to play,
using Android's own picker, so it needs no storage permission. A video deleted from the phone
shows as "Missing". Android limits how many files an app may keep open permission for
(128 on Android 10, 512 on newer versions).

## Where things are

All Kotlin files are under `app/src/main/java/ke/co/primegramx/studio/`.

| Folder or file | Contents |
| --- | --- |
| `StudioApp.kt`, `AppContainer.kt`, `MainActivity.kt` | App start and shared objects |
| `data/` | Room database, project and clip tables, repository |
| `timeline/` | The rules for splitting, trimming and speed, and undo |
| `media/` | Reading videos, filmstrip pictures, the preview player |
| `ui/StudioRoot.kt` | Switches between home and the open project |
| `ui/home/` | Home screen, templates, project cards, sheets, view model |
| `ui/editor/` | Editor screen, timeline, gestures, tools, view model |
| `ui/components/` | Buttons, press animation, icons, thumbnails, template artwork |
| `ui/theme/` | Colours and type |
| `util/Formatting.kt` | Times, speeds and project names |

## Build and test

Open this folder in Android Studio (JDK 17) and press Run, or run `./gradlew testDebugUnitTest assembleDebug`.
Gesture tests need a phone or emulator: `./gradlew connectedDebugAndroidTest`.
