# Aurora Studio

A video editor for Android 10 to 15, built in steps with Kotlin, Jetpack Compose, Media3 and Room.

| Step | Contents | State |
| --- | --- | --- |
| 1 | Project structure, home screen, project list | Written |
| 2 | Video picker, timeline, trim, split, speed, auto-save | Written |
| 3 | Text, captions, music, beat sync | Written |
| 4 | Export, and sharing videos with other apps | Written |
| 4 | Effects, velocity, keyframes | Not started |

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
| Add a title | "Text", then type. Pick a style, colour, size and movement |
| Move or resize words | Drag them on the video. Pinch to resize the selected one |
| Time words or music | Tap it on its track, then slide it or drag a blue handle |
| Add captions | "Captions": type what is said, or choose an .srt subtitle file |
| Add a song | "Music", then choose a file |
| Volume and fades | "Volume": videos, song, which part of the song, fade in and out |
| Cut to the beat | "Beats": "Nearest beat", or every 1, 2, 4 or 8 beats |
| Save the finished video | "Export", choose 1080p or 720p, then "Export video" |
| Post it on Primegram X | After exporting, "Post on Primegram", or "Share" for any app |
| Edit a video from another app | In that app, share the video to Aurora Studio |

Changes are saved as they are made, again every 10 seconds, and when the app leaves the screen.

Videos chosen in Studio are not copied or changed. It remembers which part of each file to play,
using Android's own picker, so it needs no storage permission. A video deleted from the phone
shows as "Missing". Android limits how many files an app may keep open permission for
(128 on Android 10, 512 on newer versions).

A video **shared into** Studio by another app is only lent for a moment, so Studio keeps its own copy
until no project uses it. It becomes a new project called "Shared video", shaped like the video.

## Export

The finished video is an MP4 (H.264 and AAC) saved to the gallery, in `Movies/Aurora Studio`. It has
the clips with their trims and speeds, the titles and captions drawn on, and the song with its volume
and fades. A video of another shape than the project gets black bars. HDR videos are made into
ordinary ones. Studio has to stay open while it works.

"Post on Primegram" opens a new post in Primegram X with the video attached; nothing is posted until
you post it there. It needs a Primegram X app new enough to receive videos.

## What it does not do yet

- **Captions don't write themselves.** There is no speech-to-text. You give the words, and Studio times them
  to the louder stretches of the videos' sound, or evenly when it can't tell them apart.
- **One song per project.** The beat finder works best on music with a steady, clear beat. It reads the
  first 10 minutes of a song.
- Effects and stickers have empty tracks.

## Where things are

All Kotlin files are under `app/src/main/java/ke/co/primegramx/studio/`.

| Folder or file | Contents |
| --- | --- |
| `StudioApp.kt`, `AppContainer.kt`, `MainActivity.kt` | App start and shared objects |
| `data/` | Room database; project, clip, text, music and beat tables; repository |
| `timeline/` | Rules for clips, texts and music, undo, beat finding, caption timing, subtitle files |
| `media/` | Reading videos, songs and their sound, filmstrip pictures, the preview player, shared videos |
| `render/` | Draws text onto the picture |
| `export/` | Makes the finished video, saves it to the gallery, sends it to other apps |
| `ui/StudioRoot.kt` | Switches between home and the open project |
| `ui/home/` | Home screen, templates, project cards, sheets, view model |
| `ui/editor/` | Editor screen, timeline, gestures, tools, text, caption and sound panels, view model |
| `ui/components/` | Buttons, press animation, icons, thumbnails, template artwork |
| `ui/theme/` | Colours and type |
| `util/Formatting.kt` | Times, speeds and project names |

## Build and test

Open this folder in Android Studio (JDK 17) and press Run, or run `./gradlew testDebugUnitTest assembleDebug`.
Gesture and export tests need a phone or emulator: `./gradlew connectedDebugAndroidTest`.
