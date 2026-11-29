package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.Clip
import java.util.UUID
import kotlin.math.roundToLong

/** A moment on the timeline: which clip is there, and how far into the original video that is. */
data class Spot(
    val index: Int,
    /** When the clip begins on the timeline. */
    val clipStartMs: Long,
    /** Time passed since the clip's trimmed start, measured in the original video. */
    val sourceOffsetMs: Long,
)

enum class Edge { START, END }

/**
 * The rules of the timeline, kept free of Android so they can be tested on their own.
 * "Timeline time" is what the viewer sees; "source time" is inside the original file.
 */
object Timeline {
    /** The shortest piece of a video a clip may use. */
    const val MIN_SOURCE_MS = 200L
    const val MIN_SPEED = 0.25f
    const val MAX_SPEED = 4f

    fun length(clip: Clip): Long = ((clip.trimEndMs - clip.trimStartMs) / clip.speed.toDouble()).roundToLong()

    fun duration(clips: List<Clip>): Long = clips.sumOf(::length)

    fun startOf(clips: List<Clip>, index: Int): Long = clips.take(index).sumOf(::length)

    /** What is on screen at [timeMs]. A boundary belongs to the clip that starts there. */
    fun locate(clips: List<Clip>, timeMs: Long): Spot? {
        if (clips.isEmpty()) return null
        var start = 0L
        clips.forEachIndexed { index, clip ->
            val length = length(clip)
            if (timeMs < start + length || index == clips.lastIndex) {
                val into = (timeMs - start).coerceIn(0, length)
                val source = (into * clip.speed.toDouble()).roundToLong()
                return Spot(index, start, source.coerceAtMost(clip.trimEndMs - clip.trimStartMs))
            }
            start += length
        }
        return null
    }

    /** Cuts the clip under [timeMs] in two. Null when that would leave a piece too short to use. */
    fun split(clips: List<Clip>, timeMs: Long, newId: () -> String = ::randomId): List<Clip>? {
        val spot = locate(clips, timeMs) ?: return null
        val clip = clips[spot.index]
        val cut = clip.trimStartMs + spot.sourceOffsetMs
        if (cut - clip.trimStartMs < MIN_SOURCE_MS || clip.trimEndMs - cut < MIN_SOURCE_MS) return null
        return clips.toMutableList().apply {
            this[spot.index] = clip.copy(trimEndMs = cut)
            add(spot.index + 1, clip.copy(id = newId(), trimStartMs = cut))
        }
    }

    /** Moves one edge of a clip to [sourceMs], staying inside the original video. */
    fun trim(clip: Clip, edge: Edge, sourceMs: Long): Clip = when (edge) {
        Edge.START -> clip.copy(
            trimStartMs = sourceMs.coerceIn(0, (clip.trimEndMs - MIN_SOURCE_MS).coerceAtLeast(0)),
        )
        Edge.END -> clip.copy(
            trimEndMs = sourceMs.coerceIn(
                (clip.trimStartMs + MIN_SOURCE_MS).coerceAtMost(clip.sourceDurationMs),
                clip.sourceDurationMs,
            ),
        )
    }

    fun withSpeed(clip: Clip, speed: Float): Clip = clip.copy(speed = speed.coerceIn(MIN_SPEED, MAX_SPEED))

    fun replace(clips: List<Clip>, changed: Clip): List<Clip> = clips.map { if (it.id == changed.id) changed else it }

    fun remove(clips: List<Clip>, id: String): List<Clip> = clips.filterNot { it.id == id }

    fun duplicate(clips: List<Clip>, id: String, newId: () -> String = ::randomId): List<Clip> {
        val index = clips.indexOfFirst { it.id == id }
        if (index < 0) return clips
        return clips.toMutableList().apply { add(index + 1, clips[index].copy(id = newId())) }
    }

    /** Moves a clip earlier (-1) or later (+1). */
    fun move(clips: List<Clip>, id: String, by: Int): List<Clip> {
        val from = clips.indexOfFirst { it.id == id }
        val to = from + by
        if (from < 0 || to !in clips.indices) return clips
        return clips.toMutableList().apply { add(to, removeAt(from)) }
    }

    private fun randomId() = UUID.randomUUID().toString()
}
