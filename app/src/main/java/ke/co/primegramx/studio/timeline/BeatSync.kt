package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToLong

/** Lines the video up with the song. */
object BeatSync {
    /** No clip is made shorter than this, so every picture can be seen. */
    private const val MIN_CLIP_MS = 300L

    /** When each beat is heard on the timeline, if the song plays that part. */
    fun onTimeline(music: Music, beats: List<Long>): List<Long> = beats
        .filter { it >= music.trimStartMs && it < music.trimEndMs }
        .map { music.startMs + (it - music.trimStartMs) }

    /**
     * Ends every clip on a beat. With [beatsPerClip] each clip lasts that many beats; without it
     * each cut moves to the nearest beat. A clip never uses more of its video than there is,
     * and clips after the last beat are left as they were.
     */
    fun cut(clips: List<Clip>, beats: List<Long>, beatsPerClip: Int?): List<Clip> {
        if (beats.isEmpty()) return clips
        val gap = if (beats.size > 1) (beats.last() - beats.first()) / (beats.size - 1) else 0
        var start = 0L
        return clips.map { clip ->
            val length = Timeline.length(clip)
            val longest = ((clip.sourceDurationMs - clip.trimStartMs) / clip.speed.toDouble()).toLong()
            val shortest = maxOf(MIN_CLIP_MS, ceil(Timeline.MIN_SOURCE_MS / clip.speed.toDouble()).toLong())
            val ahead = beats.filter { it - start >= shortest }
            val target = when {
                beatsPerClip != null ->
                    // The last of the next few beats that this clip's video can reach.
                    ahead.take(beatsPerClip).lastOrNull { it - start <= longest }
                // Well past the last beat there is nothing to line up with.
                start + length > beats.last() + gap -> null
                else -> ahead.filter { it - start <= longest }.minByOrNull { abs(it - start - length) }
            }
            val changed = if (target == null) {
                clip
            } else {
                val used = ((target - start) * clip.speed.toDouble()).roundToLong()
                clip.copy(trimEndMs = (clip.trimStartMs + used).coerceAtMost(clip.sourceDurationMs))
            }
            start += Timeline.length(changed)
            changed
        }
    }
}
