package ke.co.primegramx.studio.timeline

import kotlin.math.log10

/** Turns a script into captions: short lines, each with its moment. */
object Captions {
    /** About as many letters as can be read at a glance on a phone. */
    private const val LINE = 32

    /** Splits [script] at line breaks and ends of sentences, then into lines short enough to read. */
    fun lines(script: String, limit: Int = LINE): List<String> = script
        .split('\n')
        .flatMap { it.trim().split(Regex("(?<=[.!?…])\\s+")) }
        .filter { it.isNotBlank() }
        .flatMap { wrap(it.trim(), limit) }

    private fun wrap(sentence: String, limit: Int): List<String> {
        val lines = mutableListOf<String>()
        var line = ""
        for (word in sentence.split(Regex("\\s+"))) {
            line = when {
                line.isEmpty() -> word
                line.length + 1 + word.length <= limit -> "$line $word"
                else -> {
                    lines += line
                    word
                }
            }
        }
        lines += line
        // A short word left on its own joins the line before it.
        val last = lines.lastIndex
        if (last > 0 && lines[last].length < 8 && lines[last - 1].length + 1 + lines[last].length <= limit + 8) {
            lines[last - 1] = "${lines[last - 1]} ${lines.removeAt(last)}"
        }
        return lines
    }

    /**
     * Gives each line its moment. The time in [spans] is shared out by the length of each line,
     * and the quiet between spans is skipped over.
     */
    fun time(lines: List<String>, spans: List<LongRange>): List<LongRange> {
        if (lines.isEmpty() || spans.isEmpty()) return emptyList()
        val total = spans.sumOf { it.last - it.first }
        val weights = lines.map { maxOf(it.length, 6) }
        val weight = weights.sum().toDouble()

        // Where a moment of talking falls on the timeline. A moment on the edge of a pause belongs
        // to the words before it when it ends them, and to the words after when it begins them.
        fun place(talked: Long, beginning: Boolean): Long {
            var left = talked
            for (span in spans) {
                val length = span.last - span.first
                if (left < length || (!beginning && left == length)) return span.first + left
                left -= length
            }
            return spans.last().last
        }

        var used = 0
        return weights.map { own ->
            val from = (total * (used / weight)).toLong()
            used += own
            val to = (total * (used / weight)).toLong()
            val start = place(from, beginning = true)
            start..maxOf(place(to, beginning = false), start + Layers.MIN_ITEM_MS)
        }
    }
}

/** Finds when somebody is talking from how loud the sound is, moment by moment. */
object Speech {
    /** [power] is the average square of the samples. The answer is in decibels. */
    fun decibels(power: Double): Float = (10 * log10(power + 1e-10)).toFloat()

    /**
     * The stretches that are clearly louder than the quiet parts. [levels] holds one loudness for
     * every [stepMs]. Empty when the sound never rises and falls enough to tell.
     */
    fun spans(levels: FloatArray, stepMs: Long): List<LongRange> {
        if (levels.isEmpty()) return emptyList()
        val sorted = levels.sortedArray()
        val quiet = sorted[(sorted.size * 0.1).toInt()]
        val loud = sorted[(sorted.size * 0.95).toInt().coerceAtMost(sorted.lastIndex)]
        if (loud - quiet < 12f || loud < -50f) return emptyList()
        val threshold = quiet + (loud - quiet) * 0.4f

        val found = mutableListOf<LongRange>()
        var since = -1
        for (i in 0..levels.size) {
            val talking = i < levels.size && levels[i] > threshold
            if (talking && since < 0) since = i
            if (!talking && since >= 0) {
                val from = since * stepMs
                val to = i * stepMs
                val last = found.lastOrNull()
                // A breath does not end a stretch of talking.
                if (last != null && from - last.last <= 350) found[found.lastIndex] = last.first..to else found += from..to
                since = -1
            }
        }
        val end = levels.size * stepMs
        return found
            .filter { it.last - it.first >= 200 }
            .map { (it.first - 80).coerceAtLeast(0)..(it.last + 80).coerceAtMost(end) }
    }
}
