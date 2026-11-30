package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind

/** The rules for what sits on top of the video: text and music. Free of Android, like [Timeline]. */
object Layers {
    /** The shortest time a text or a song may be on the timeline. */
    const val MIN_ITEM_MS = 300L

    /** How long a new text stays on screen. */
    const val TEXT_MS = 3_000L

    /** Where a new text goes: from the playhead, but always wholly inside the video when it fits. */
    fun slot(playheadMs: Long, durationMs: Long, lengthMs: Long = TEXT_MS): LongRange {
        val length = lengthMs.coerceAtMost(durationMs).coerceAtLeast(MIN_ITEM_MS)
        val start = playheadMs.coerceIn(0, (durationMs - length).coerceAtLeast(0))
        return start..start + length
    }

    /** Slides a text along the timeline, keeping how long it lasts. */
    fun move(item: TextItem, startMs: Long, durationMs: Long): TextItem {
        val length = item.endMs - item.startMs
        val start = startMs.coerceIn(0, (durationMs - length).coerceAtLeast(0))
        return item.copy(startMs = start, endMs = start + length)
    }

    /** Moves one end of a text to [timeMs]. */
    fun trim(item: TextItem, edge: Edge, timeMs: Long, durationMs: Long): TextItem = when (edge) {
        Edge.START -> item.copy(startMs = timeMs.coerceIn(0, (item.endMs - MIN_ITEM_MS).coerceAtLeast(0)))
        Edge.END -> {
            val shortest = item.startMs + MIN_ITEM_MS
            // A text left beyond the end by a trimmed video may be pulled back, never pushed further.
            val longest = maxOf(durationMs, item.endMs, shortest)
            item.copy(endMs = timeMs.coerceIn(shortest, longest))
        }
    }

    fun shows(item: TextItem, timeMs: Long): Boolean = timeMs >= item.startMs && timeMs < item.endMs

    /** What is on screen, captions underneath titles. */
    fun visible(texts: List<TextItem>, timeMs: Long): List<TextItem> =
        texts.filter { shows(it, timeMs) }.sortedBy { if (it.kind == TextKind.CAPTION) 0 else 1 }

    /**
     * Which of the text track's two rows each text is drawn in. Titles like the top row and captions
     * the bottom one; a text takes the other row when its own is taken.
     */
    fun rows(texts: List<TextItem>): Map<String, Int> {
        val busyUntil = longArrayOf(0, 0)
        return texts.sortedWith(compareBy({ it.startMs }, { it.id })).associate { item ->
            val favourite = if (item.kind == TextKind.CAPTION) 1 else 0
            val other = 1 - favourite
            val row = when {
                busyUntil[favourite] <= item.startMs -> favourite
                busyUntil[other] <= item.startMs -> other
                else -> favourite
            }
            busyUntil[row] = maxOf(busyUntil[row], item.endMs)
            item.id to row
        }
    }

    // Music

    fun length(music: Music): Long = music.trimEndMs - music.trimStartMs

    fun end(music: Music): Long = music.startMs + length(music)

    /** The moment of the song heard at [timeMs], or null when the song is not playing then. */
    fun songTime(music: Music, timeMs: Long): Long? =
        if (timeMs >= music.startMs && timeMs < end(music)) music.trimStartMs + (timeMs - music.startMs) else null

    /** How loud the song is at [timeMs], with its fades. */
    fun volumeAt(music: Music, timeMs: Long, durationMs: Long): Float {
        // The song stops when the video does, so the fade out finishes there.
        val stop = minOf(end(music), durationMs)
        if (timeMs < music.startMs || timeMs >= stop) return 0f
        var level = music.volume
        if (music.fadeInMs > 0) level *= ((timeMs - music.startMs) / music.fadeInMs.toFloat()).coerceAtMost(1f)
        if (music.fadeOutMs > 0) level *= ((stop - timeMs) / music.fadeOutMs.toFloat()).coerceAtMost(1f)
        return level.coerceIn(0f, 1f)
    }

    fun move(music: Music, startMs: Long, durationMs: Long): Music =
        music.copy(startMs = startMs.coerceIn(0, (durationMs - MIN_ITEM_MS).coerceAtLeast(0)))

    /**
     * Moves one end of the song to [timeMs] on the timeline. Cutting the front leaves the rest where
     * it was, so a beat that lined up with the picture still does.
     */
    fun trim(music: Music, edge: Edge, timeMs: Long): Music = when (edge) {
        Edge.START -> {
            val lowest = (music.trimStartMs - music.startMs).coerceAtLeast(0)
            val highest = (music.trimEndMs - MIN_ITEM_MS).coerceAtLeast(lowest)
            val from = (music.trimStartMs + (timeMs - music.startMs)).coerceIn(lowest, highest)
            music.copy(trimStartMs = from, startMs = music.startMs + (from - music.trimStartMs))
        }
        Edge.END -> {
            val shortest = (music.trimStartMs + MIN_ITEM_MS).coerceAtMost(music.sourceDurationMs)
            music.copy(
                trimEndMs = (music.trimStartMs + (timeMs - music.startMs)).coerceIn(shortest, music.sourceDurationMs),
            )
        }
    }

    /** Chooses the part of the song to begin with. It then plays as far as the song goes. */
    fun startSongAt(music: Music, songMs: Long): Music = music.copy(
        trimStartMs = songMs.coerceIn(0, (music.sourceDurationMs - MIN_ITEM_MS).coerceAtLeast(0)),
        trimEndMs = music.sourceDurationMs,
    )
}
