package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem

/** How sharp the finished video is: the length of its shorter side, and how much data it gets. */
enum class ExportQuality(val shortSide: Int, val bitrate: Int, val label: String) {
    FULL(1080, 10_000_000, "1080p, sharpest"),
    SMALL(720, 5_000_000, "720p, smaller"),
}

data class FrameSize(val width: Int, val height: Int)

/** The song as it goes into the file: quiet for [gapMs], then the song from [fromMs] to [toMs]. */
data class SongPart(val gapMs: Long, val fromMs: Long, val toMs: Long)

/** The sums behind a finished video. Free of Android, like [Timeline]. */
object ExportPlan {
    /** Less of a song than this isn't worth putting in the file. */
    private const val SHORTEST_SONG_MS = 100L

    fun size(aspect: AspectRatio, quality: ExportQuality): FrameSize {
        val short = quality.shortSide
        val long = short * maxOf(aspect.width, aspect.height) / minOf(aspect.width, aspect.height)
        return if (aspect.width < aspect.height) FrameSize(short, long) else FrameSize(long, short)
    }

    /** The shape of a new project made for a video of this size. */
    fun shapeFor(width: Int, height: Int): AspectRatio = when {
        width <= 0 || height <= 0 -> AspectRatio.PORTRAIT
        width * 5L > height * 6L -> AspectRatio.LANDSCAPE
        height * 5L > width * 6L -> AspectRatio.PORTRAIT
        else -> AspectRatio.SQUARE
    }

    /** What of the song is heard in a video of [durationMs], or null when none of it is. */
    fun song(music: Music, durationMs: Long): SongPart? {
        val start = music.startMs.coerceAtLeast(0)
        val length = minOf(Layers.end(music), durationMs) - start
        if (length < SHORTEST_SONG_MS || music.volume <= 0f) return null
        return SongPart(start, music.trimStartMs, music.trimStartMs + length)
    }

    /** True when any words are on screen between [fromMs] and [toMs]. */
    fun hasText(texts: List<TextItem>, fromMs: Long, toMs: Long): Boolean =
        texts.any { it.text.isNotBlank() && it.startMs < toMs && it.endMs > fromMs }

    /** A file name made from the project's name, safe for any phone. */
    fun fileName(project: String, stamp: String): String {
        val clean = project.replace(Regex("""[^\p{L}\p{M}\p{N} _-]"""), " ")
            .replace(Regex("""\s+"""), " ")
            .trim()
            .take(40)
            .trim()
        return "${clean.ifEmpty { "Video" }} $stamp.mp4"
    }

    /**
     * How to fold sound with [inputs] channels (3 or more) into two, as left and right shares for
     * each channel in turn. The first channel goes left, the second right, the rest to both.
     */
    fun toStereo(inputs: Int): FloatArray {
        val main = 1f / (1f + 0.5f * (inputs - 2))
        val side = main / 2
        return FloatArray(inputs * 2) { index ->
            val channel = index / 2
            val right = index % 2 == 1
            when (channel) {
                0 -> if (right) 0f else main
                1 -> if (right) main else 0f
                else -> side
            }
        }
    }
}
