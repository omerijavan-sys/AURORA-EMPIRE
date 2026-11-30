package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem

/** Everything on a project's timeline. Undo steps back through these. */
data class Edit(
    val clips: List<Clip> = emptyList(),
    val texts: List<TextItem> = emptyList(),
    val music: Music? = null,
    /** How loud the videos' own sound plays: 0 is silent. */
    val videoVolume: Float = 1f,
) {
    /** The video decides how long the project is. Text and music past the end are not seen or heard. */
    val durationMs: Long get() = Timeline.duration(clips)
}
