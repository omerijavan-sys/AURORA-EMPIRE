package ke.co.primegramx.studio.ui.editor

import android.net.Uri
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.timeline.BeatSync
import ke.co.primegramx.studio.timeline.Credits
import kotlinx.coroutines.launch
import java.util.UUID

// Music and beats: the parts of EditorViewModel that deal with what is heard.

/**
 * Uses the file at [uri] as the project's song, from the start of the video. The song is called
 * [title], or after the file without one. [credit] is shown over the video when the song's licence asks
 * for it. [onDone] hears whether the file could be read as music.
 */
fun EditorViewModel.setSong(
    id: Long,
    uri: Uri,
    title: String? = null,
    credit: String? = null,
    onDone: (Boolean) -> Unit = {},
) {
    media.keep(uri)
    whenReady(id) {
        pause()
        appScope.launch {
            val song = media.song(uri)
            val readable = song != null && song.durationMs >= 1_000
            if (projectId != id) return@launch onDone(readable)
            if (song == null || !readable) {
                onDone(false)
                return@launch say("That file couldn't be opened as music")
            }
            change(selected = MUSIC_ID) {
                val before = it.music
                val withSong = it.copy(
                    music = Music(
                        projectId = id,
                        uri = uri.toString(),
                        title = title ?: song.title,
                        sourceDurationMs = song.durationMs,
                        trimStartMs = 0,
                        trimEndMs = song.durationMs,
                        volume = before?.volume ?: 0.8f,
                    ),
                )
                Credits.forSong(withSong, id, credit) { UUID.randomUUID().toString() }
            }
            if (credit != null) say("Added the credit this song's licence asks for")
            onDone(true)
        }
    }
}

/** A volume slider being moved. [finish] ends the change. */
fun EditorViewModel.slideSongVolume(volume: Float) {
    val music = edit.music ?: return
    live(edit.copy(music = music.copy(volume = volume)))
}

fun EditorViewModel.slideVideoVolume(volume: Float) {
    live(edit.copy(videoVolume = volume))
}

fun EditorViewModel.changeSong(changed: Music) {
    change { it.copy(music = changed) }
}

/**
 * Ends the clips on the beat: each lasting [beatsPerClip] beats, or, without it,
 * with every cut moved to the nearest beat.
 */
fun EditorViewModel.cutToBeat(beatsPerClip: Int?) {
    pause()
    finish()
    if (edit.clips.isEmpty()) return say("Add a video first")
    val moments = state.value.beatMoments
    if (moments.isEmpty()) return say("The song has no beat to cut to here")
    val cut = BeatSync.cut(edit.clips, moments, beatsPerClip)
    if (cut == edit.clips) return say("The clips already end on these beats")
    change(moveTo = 0, selected = null) { it.copy(clips = cut) }
    say("Cut to the beat. Undo brings the old cuts back")
}
