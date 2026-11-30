package ke.co.primegramx.studio.ui.editor

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.timeline.BeatSync
import ke.co.primegramx.studio.timeline.Edit

/** The name the project's one song goes by when it is selected. */
const val MUSIC_ID = "music"

/** What is known about the beat of the project's song. */
sealed interface Beats {
    data object None : Beats
    data object Finding : Beats
    data object Unreadable : Beats

    /** [moments] are measured in the song. Empty when it has no clear beat. */
    data class Found(val bpm: Float, val moments: List<Long>) : Beats
}

data class EditorState(
    val edit: Edit = Edit(),
    /** Addresses of videos and songs that are no longer on the phone. */
    val missing: Set<String> = emptySet(),
    val selectedId: String? = null,
    val beats: Beats = Beats.None,
    val loading: Boolean = true,
    val adding: Boolean = false,
    /** True while the videos are being listened to, to time new captions. */
    val captioning: Boolean = false,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    /** False while there are changes still on their way to storage. */
    val saved: Boolean = true,
    /** A short note for the user, shown once. */
    val message: String? = null,
) {
    val clips get() = edit.clips
    val texts get() = edit.texts
    val music get() = edit.music
    val durationMs: Long get() = edit.durationMs

    val selectedClip: Clip? get() = clips.firstOrNull { it.id == selectedId }
    val selectedText: TextItem? get() = texts.firstOrNull { it.id == selectedId }
    val musicSelected: Boolean get() = selectedId == MUSIC_ID && music != null

    /** When each beat is heard on the timeline. */
    val beatMoments: List<Long> by lazy {
        val song = music
        val found = beats as? Beats.Found
        if (song == null || found == null) emptyList() else BeatSync.onTimeline(song, found.moments)
    }
}

/** True when [id] names something that is on the timeline. */
fun Edit.has(id: String): Boolean =
    clips.any { it.id == id } || texts.any { it.id == id } || (id == MUSIC_ID && music != null)
