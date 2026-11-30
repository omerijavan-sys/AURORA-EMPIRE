package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.util.formatDuration
import ke.co.primegramx.studio.util.formatPrecise
import ke.co.primegramx.studio.util.formatSpeed
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** Where a title Aurora adds sits on the picture. */
enum class Place(val y: Float) { TOP(0.18f), MIDDLE(0.5f), BOTTOM(0.78f) }

/** One thing Aurora asks to change. Clips and texts go by the short names Aurora was given. */
sealed interface AuroraOp {
    /** Takes out a stretch of the video, measured on the timeline as Aurora saw it. */
    data class Cut(val fromMs: Long, val toMs: Long) : AuroraOp
    data class Remove(val clip: String) : AuroraOp
    data class Speed(val clip: String, val speed: Float) : AuroraOp
    data class Order(val clips: List<String>) : AuroraOp
    data object CutToBeat : AuroraOp
    /** Measured on the video as it is after the cuts and speed changes. */
    data class Title(
        val text: String,
        val fromMs: Long,
        val toMs: Long,
        val place: Place = Place.BOTTOM,
        val look: TextLook = TextLook.BOLD,
        val motion: TextMotion = TextMotion.FADE,
        val color: Int = -1,
    ) : AuroraOp
    data class RemoveText(val text: String) : AuroraOp
    data class VideoVolume(val volume: Float) : AuroraOp
    data class SongSound(val volume: Float? = null, val fadeInMs: Long? = null, val fadeOutMs: Long? = null) : AuroraOp
}

/**
 * The project as it was when Aurora was asked, and the short names it was given:
 * [clips] and [texts] lead from "c1" or "t1" back to Studio's own names, in the order they were sent.
 */
data class Brief(val edit: Edit, val clips: Map<String, String>, val texts: Map<String, String>)

/** The project after Aurora's changes. [changes] says each one in words, and why anything was left out. */
data class AuroraResult(val edit: Edit, val changes: List<String>)

/** Makes the changes Aurora asked for. Free of Android, like [Timeline]. */
object AuroraEdit {
    const val MOST_CLIPS = 60
    const val MOST_TEXTS = 80

    fun brief(edit: Edit): Brief {
        // Titles matter more than captions when there are too many to send.
        // A song's credit is not Aurora's to change.
        val texts = edit.texts.filterNot(Credits::isCredit)
            .sortedWith(compareBy<TextItem>({ it.kind == TextKind.CAPTION }, { it.startMs }, { it.id }))
            .take(MOST_TEXTS)
        return Brief(
            edit = edit,
            clips = edit.clips.mapIndexed { index, clip -> "c${index + 1}" to clip.id }.toMap(),
            texts = texts.mapIndexed { index, text -> "t${index + 1}" to text.id }.toMap(),
        )
    }

    /**
     * Applies [ops] to the project in [brief]: first what is taken out, then speed, order and the
     * beat, then words and sound. [songBeats] are the song's beats, measured in the song.
     */
    fun apply(
        brief: Brief,
        ops: List<AuroraOp>,
        projectId: Long,
        songBeats: List<Long> = emptyList(),
        newId: () -> String = { UUID.randomUUID().toString() },
    ): AuroraResult {
        val work = Work(brief, newId)
        work.takeOut(ops)
        work.speeds(ops.filterIsInstance<AuroraOp.Speed>())
        work.order(ops.filterIsInstance<AuroraOp.Order>().lastOrNull())
        if (AuroraOp.CutToBeat in ops) work.toBeat(songBeats)
        work.removeTexts(ops.filterIsInstance<AuroraOp.RemoveText>())
        work.titles(ops.filterIsInstance<AuroraOp.Title>(), projectId)
        work.sound(ops)
        val before = brief.edit.durationMs
        val after = work.edit.durationMs
        if (abs(after - before) >= 100) work.changes += "The video is now ${formatDuration(after)} long"
        return AuroraResult(work.finished(), work.changes)
    }

    private class Work(private val brief: Brief, private val newId: () -> String) {
        /** A song's credit is set aside while the changes are made, then put back where the song begins. */
        private val credits = brief.edit.texts.filter(Credits::isCredit)
        private val start = brief.edit.copy(texts = brief.edit.texts - credits.toSet())
        var edit = start
        val changes = mutableListOf<String>()

        fun finished(): Edit = when {
            edit == start -> brief.edit
            else -> edit.copy(texts = edit.texts + credits.map { Credits.atSong(it, edit) })
        }

        /** The pieces each of the first clips has become. */
        private val pieces = brief.edit.clips.associate { it.id to listOf(it.id) }.toMutableMap()

        private fun piecesOf(name: String): List<String> = pieces[brief.clips[name]].orEmpty()

        fun takeOut(ops: List<AuroraOp>) {
            val duration = edit.durationMs
            val spans = mutableListOf<Pair<Long, Long>>()
            val said = mutableListOf<String>()
            ops.filterIsInstance<AuroraOp.Remove>().distinct().forEach { op ->
                val index = edit.clips.indexOfFirst { it.id == brief.clips[op.clip] }
                if (index < 0) return@forEach
                val start = Timeline.startOf(edit.clips, index)
                spans += start to start + Timeline.length(edit.clips[index])
                said += "Removed clip ${index + 1}"
            }
            ops.filterIsInstance<AuroraOp.Cut>().forEach { op ->
                val from = op.fromMs.coerceIn(0, duration)
                val to = op.toMs.coerceIn(0, duration)
                if (to > from) {
                    spans += from to to
                    said += "Cut ${formatPrecise(from)} to ${formatPrecise(to)}"
                }
            }
            if (spans.isEmpty()) return
            val gone = merge(spans)
            val clips = mutableListOf<Clip>()
            val kept = mutableListOf<Pair<Long, Long>>()
            val became = mutableMapOf<String, List<String>>()
            var start = 0L
            edit.clips.forEach { clip ->
                val end = start + Timeline.length(clip)
                val names = mutableListOf<String>()
                outside(start, end, gone).forEach { (a, b) ->
                    fun source(time: Long) = clip.trimStartMs + ((time - start) * clip.speed.toDouble()).roundToLong()
                    val from = if (a == start) clip.trimStartMs else source(a)
                    val to = if (b == end) clip.trimEndMs else source(b).coerceAtMost(clip.trimEndMs)
                    // A sliver too short to be a clip goes with what was cut.
                    if (to - from >= Timeline.MIN_SOURCE_MS) {
                        val name = if (names.isEmpty()) clip.id else newId()
                        clips += clip.copy(id = name, trimStartMs = from, trimEndMs = to)
                        names += name
                        kept += a to b
                    }
                }
                became[clip.id] = names
                start = end
            }
            if (clips.isEmpty()) {
                changes += "Kept the video: those cuts would have removed all of it"
                return
            }
            if (clips == edit.clips) return
            pieces.putAll(became)
            val keptTotal = kept.sumOf { it.second - it.first }
            fun moved(time: Long): Long =
                if (time >= duration) keptTotal + (time - duration)
                else kept.sumOf { (a, b) -> (time - a).coerceIn(0, b - a) }
            val texts = edit.texts.mapNotNull { text ->
                val from = moved(text.startMs)
                val to = moved(text.endMs)
                text.copy(startMs = from, endMs = to).takeIf { to - from >= Layers.MIN_ITEM_MS }
            }
            val lost = edit.texts.size - texts.size
            val length = Timeline.duration(clips)
            val music = edit.music?.let {
                it.copy(startMs = moved(it.startMs).coerceAtMost((length - Layers.MIN_ITEM_MS).coerceAtLeast(0)))
            }
            edit = edit.copy(clips = clips, texts = texts, music = music)
            changes += said
            if (lost > 0) changes += if (lost == 1) "Removed 1 text from the cut part" else "Removed $lost texts from the cut parts"
        }

        fun speeds(ops: List<AuroraOp.Speed>) {
            val before = edit.clips
            var clips = before
            ops.forEach { op ->
                val names = piecesOf(op.clip).toSet()
                val next = clips.map { if (it.id in names) Timeline.withSpeed(it, op.speed) else it }
                if (next != clips) {
                    clips = next
                    val number = brief.clips.keys.indexOf(op.clip) + 1
                    val speed = op.speed.coerceIn(Timeline.MIN_SPEED, Timeline.MAX_SPEED)
                    changes += "Clip $number plays at ${formatSpeed(speed)}"
                }
            }
            if (clips == before) return
            // The words and the song stay with the pictures they were over.
            fun moved(time: Long) = follow(time, before, clips, stretch = true)
            val texts = edit.texts.map {
                val from = moved(it.startMs)
                it.copy(startMs = from, endMs = maxOf(moved(it.endMs), from + Layers.MIN_ITEM_MS))
            }
            val music = edit.music?.let { it.copy(startMs = moved(it.startMs)) }
            edit = edit.copy(clips = clips, texts = texts, music = music)
        }

        fun order(op: AuroraOp.Order?) {
            if (op == null) return
            val before = edit.clips
            val wanted = op.clips.flatMap(::piecesOf).distinct()
            if (wanted.size < 2) return
            val byName = before.associateBy { it.id }
            // The named clips swap among their own places; the others stay where they are.
            val next = wanted.mapNotNull(byName::get).iterator()
            val clips = before.map { if (it.id in wanted) next.next() else it }
            if (clips == before) return
            val texts = edit.texts.map {
                val from = follow(it.startMs, before, clips, stretch = false)
                it.copy(startMs = from, endMs = from + (it.endMs - it.startMs))
            }
            edit = edit.copy(clips = clips, texts = texts)
            changes += "Put the clips in a new order"
        }

        fun toBeat(songBeats: List<Long>) {
            val song = edit.music ?: return
            val beats = BeatSync.onTimeline(song, songBeats)
            if (beats.isEmpty()) {
                changes += "Couldn't cut to the beat: the song has no clear beat here"
                return
            }
            val before = edit.clips
            val clips = BeatSync.cut(before, beats, null)
            if (clips == before) return
            val texts = edit.texts.map {
                val from = follow(it.startMs, before, clips, stretch = false)
                val to = follow(it.endMs, before, clips, stretch = false)
                it.copy(startMs = from, endMs = maxOf(to, from + Layers.MIN_ITEM_MS))
            }
            edit = edit.copy(clips = clips, texts = texts)
            changes += "Cut to the beat"
        }

        fun removeTexts(ops: List<AuroraOp.RemoveText>) {
            ops.forEach { op ->
                val text = edit.texts.firstOrNull { it.id == brief.texts[op.text] } ?: return@forEach
                edit = edit.copy(texts = edit.texts - text)
                changes += "Removed the text “${short(text.text)}”"
            }
        }

        fun titles(ops: List<AuroraOp.Title>, projectId: Long) {
            val duration = edit.durationMs
            if (duration <= 0) return
            ops.forEach { op ->
                val words = op.text.trim()
                if (words.isEmpty()) return@forEach
                val length = (op.toMs - op.fromMs).coerceAtLeast(Layers.MIN_ITEM_MS).coerceAtMost(duration)
                val start = op.fromMs.coerceIn(0, duration - length)
                // Two titles shown at once in the same place would cover each other.
                val taken = edit.texts.filter { it.startMs < start + length && it.endMs > start }.map { it.y }
                val step = if (op.place == Place.BOTTOM) -0.12f else 0.12f
                val y = generateSequence(op.place.y) { it + step }
                    .takeWhile { it in 0.05f..0.95f }
                    .firstOrNull { candidate -> taken.none { abs(it - candidate) < 0.08f } }
                    ?: op.place.y
                edit = edit.copy(
                    texts = edit.texts + TextItem(
                        id = newId(),
                        projectId = projectId,
                        kind = TextKind.TITLE,
                        text = words,
                        startMs = start,
                        endMs = start + length,
                        y = y,
                        size = 0.08f,
                        look = op.look,
                        color = op.color,
                        motion = op.motion,
                    ),
                )
                changes += "Added “${short(words)}” at ${formatDuration(start)}"
            }
        }

        fun sound(ops: List<AuroraOp>) {
            ops.filterIsInstance<AuroraOp.VideoVolume>().lastOrNull()?.let { op ->
                val volume = op.volume.coerceIn(0f, 1f)
                if (volume != edit.videoVolume) {
                    edit = edit.copy(videoVolume = volume)
                    changes += "Videos' own sound at ${percent(volume)}"
                }
            }
            ops.filterIsInstance<AuroraOp.SongSound>().forEach { op ->
                val song = edit.music ?: return@forEach
                val longest = Layers.length(song)
                val next = song.copy(
                    volume = op.volume?.coerceIn(0f, 1f) ?: song.volume,
                    fadeInMs = op.fadeInMs?.coerceIn(0, longest) ?: song.fadeInMs,
                    fadeOutMs = op.fadeOutMs?.coerceIn(0, longest) ?: song.fadeOutMs,
                )
                if (next == song) return@forEach
                if (next.volume != song.volume) changes += "Song at ${percent(next.volume)}"
                if (next.fadeInMs != song.fadeInMs) changes += "Song fades in over ${seconds(next.fadeInMs)}"
                if (next.fadeOutMs != song.fadeOutMs) changes += "Song fades out over ${seconds(next.fadeOutMs)}"
                edit = edit.copy(music = next)
            }
        }
    }

    /**
     * Where the moment [time] is once the clips have changed from [before] to [after]: at the same
     * place in the same clip. With [stretch] the place grows and shrinks with the clip's speed.
     */
    private fun follow(time: Long, before: List<Clip>, after: List<Clip>, stretch: Boolean): Long {
        val end = Timeline.duration(before)
        if (time >= end) return Timeline.duration(after) + (time - end)
        val spot = Timeline.locate(before, time) ?: return time
        val clip = before[spot.index]
        val index = after.indexOfFirst { it.id == clip.id }
        if (index < 0) return time
        val into = time - spot.clipStartMs
        val old = Timeline.length(clip).coerceAtLeast(1)
        val new = Timeline.length(after[index])
        val moved = if (stretch) (into * new.toDouble() / old).roundToLong() else into.coerceAtMost(new)
        return Timeline.startOf(after, index) + moved
    }

    /** The stretches, in order, with any that touch joined. */
    private fun merge(spans: List<Pair<Long, Long>>): List<Pair<Long, Long>> =
        spans.sortedBy { it.first }.fold(mutableListOf<Pair<Long, Long>>()) { joined, next ->
            val last = joined.lastOrNull()
            if (last != null && next.first <= last.second) {
                joined[joined.lastIndex] = last.first to maxOf(last.second, next.second)
            } else {
                joined += next
            }
            joined
        }

    /** What is left of [start] to [end] once the stretches in [gone] are taken out. */
    private fun outside(start: Long, end: Long, gone: List<Pair<Long, Long>>): List<Pair<Long, Long>> {
        val left = mutableListOf<Pair<Long, Long>>()
        var from = start
        gone.forEach { (a, b) ->
            if (b <= from || a >= end) return@forEach
            if (a > from) left += from to a
            from = b
        }
        if (from < end) left += from to end
        return left
    }

    private fun short(words: String) = words.replace('\n', ' ').let { if (it.length > 32) it.take(31) + "…" else it }

    private fun percent(volume: Float) = "${(volume * 100).roundToInt()}%"

    private fun seconds(ms: Long) = formatSpeed(ms / 1000f).dropLast(1) + " s"
}
