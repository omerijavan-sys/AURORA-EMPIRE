package ke.co.primegramx.studio.timeline

/** One caption from a subtitle file. */
data class Cue(val startMs: Long, val endMs: Long, val text: String)

/** Reads .srt subtitle files, the kind most captioning tools can write. */
object Srt {
    private val TIMES = Regex(
        """^\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3}).*$""",
    )
    private val TAGS = Regex("""<[^>]*>|\{\\[^}]*\}""")

    fun parse(content: String): List<Cue> {
        val cues = mutableListOf<Cue>()
        val lines = content.removePrefix("\uFEFF").lines()
        var index = 0
        while (index < lines.size) {
            val match = TIMES.matchEntire(lines[index++]) ?: continue
            val parts = match.groupValues.drop(1)
            val start = moment(parts, 0)
            val end = moment(parts, 4)
            val said = mutableListOf<String>()
            while (index < lines.size && lines[index].isNotBlank() && !startsNext(lines, index)) {
                said += lines[index++].replace(TAGS, "").trim()
            }
            val text = said.filter { it.isNotEmpty() }.joinToString("\n")
            if (text.isNotEmpty() && end > start) cues += Cue(start, end, text)
        }
        return cues.sortedBy { it.startMs }
    }

    /** Some files leave out the blank line between captions, so the next one's number or times end this one. */
    private fun startsNext(lines: List<String>, index: Int): Boolean = TIMES.matches(lines[index]) ||
        (lines[index].trim().toIntOrNull() != null && index + 1 < lines.size && TIMES.matches(lines[index + 1]))

    private fun moment(parts: List<String>, at: Int): Long {
        val (hours, minutes, seconds) = parts.subList(at, at + 3).map { it.toLong() }
        val millis = parts[at + 3].padEnd(3, '0').toLong()
        return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis
    }
}
