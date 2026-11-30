package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import kotlin.math.roundToLong

/** A place in a template for one video: how long it is seen, and how fast it plays. */
data class Slot(val lengthMs: Long, val speed: Float)

/** What a template keeps of a project: everything except the videos, and the captions of what they said. */
data class Recipe(
    val slots: List<Slot>,
    val titles: List<TextItem>,
    val music: Music?,
    val videoVolume: Float = 1f,
) {
    val durationMs: Long get() = slots.sumOf { it.lengthMs }
}

/** A video offered to fill a template. */
data class Footage(val uri: String, val durationMs: Long)

/** A template filled with videos. [shortened] is true when a video was too short for its place. */
data class Filled(val edit: Edit, val shortened: Boolean)

object Templates {
    /** Less than this missing from a clip is rounding, not a short video. */
    private const val CLOSE_ENOUGH_MS = 20L

    fun recipe(edit: Edit): Recipe = Recipe(
        slots = edit.clips.map { Slot(Timeline.length(it), it.speed) },
        titles = edit.texts
            .filter { it.kind == TextKind.TITLE && it.text.isNotBlank() }
            // A template keeps no names, only which text is a song's credit.
            .map { it.copy(id = if (Credits.isCredit(it)) Credits.PREFIX else "", projectId = 0) },
        music = edit.music?.copy(projectId = 0),
        videoVolume = edit.videoVolume,
    )

    /**
     * Puts [videos] into the template's places, in order. With fewer videos than places they are used
     * again, each time carrying on from where it left off while there is enough of it. A video shorter
     * than its place is used whole.
     */
    fun fill(recipe: Recipe, videos: List<Footage>, newId: () -> String): Filled {
        require(videos.isNotEmpty()) { "A template needs at least one video" }
        val reached = HashMap<Int, Long>()
        var shortened = false
        val clips = recipe.slots.mapIndexed { place, slot ->
            val which = place % videos.size
            val video = videos[which]
            val wanted = (slot.lengthMs * slot.speed.toDouble()).roundToLong().coerceAtLeast(Timeline.MIN_SOURCE_MS)
            val take = wanted.coerceAtMost(video.durationMs)
            if (wanted - take > CLOSE_ENOUGH_MS) shortened = true
            val next = reached[which] ?: 0
            val start = if (next + take <= video.durationMs) next else video.durationMs - take
            reached[which] = start + take
            Clip(newId(), 0, place, video.uri, video.durationMs, start, start + take, slot.speed)
        }
        val titles = recipe.titles.map { it.copy(id = if (Credits.isCredit(it)) Credits.PREFIX + newId() else newId()) }
        return Filled(Edit(clips, titles, recipe.music, recipe.videoVolume), shortened)
    }
}
