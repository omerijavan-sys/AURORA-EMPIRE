package ke.co.primegramx.launcher.search

import java.text.Normalizer

/** Scores how well a name matches what was typed. Pure Kotlin so it can be unit tested. */
object SearchRanker {
    private val Marks = Regex("\\p{Mn}+")
    private val Separators = Regex("[\\s\\-_.:&/()]+")
    private val CamelCase = Regex("(?<=\\p{Ll})(?=\\p{Lu})")

    fun normalize(text: String): String =
        Normalizer.normalize(text, Normalizer.Form.NFD).replace(Marks, "").lowercase()

    /** 0 means no match. Higher is better. */
    fun score(label: String, query: String): Int {
        val q = normalize(query).trim()
        if (q.isEmpty()) return 0
        val name = normalize(label)
        if (name == q) return 1000
        if (name.startsWith(q)) return 900 - (name.length - q.length).coerceAtMost(99)

        // "tube" finds YouTube, "gm" finds Google Maps.
        val words = normalize(label.replace(CamelCase, " ")).split(Separators).filter { it.isNotEmpty() }
        if (words.any { it.startsWith(q) }) return 700
        if (q.length >= 2 && words.joinToString("") { it.take(1) }.startsWith(q)) return 600

        val compactName = name.replace(Separators, "")
        val compactQuery = q.replace(Separators, "")
        if (compactQuery.isEmpty()) return 0
        if (compactName.contains(compactQuery)) return 500

        // Letters in order, forgiving a typo by omission: "whtsap" finds WhatsApp.
        if (compactQuery.length < 3 || compactName.firstOrNull() != compactQuery.first()) return 0
        var position = 0
        var gaps = 0
        for (letter in compactQuery) {
            val found = compactName.indexOf(letter, position)
            if (found < 0) return 0
            gaps += found - position
            position = found + 1
        }
        return if (gaps <= compactQuery.length) 300 - gaps else 0
    }

    /** Matching items, best first. [usage] breaks ties in favour of what is opened most. */
    fun <T> rank(items: List<T>, query: String, label: (T) -> String, usage: (T) -> Int = { 0 }): List<T> =
        items.mapNotNull { item ->
            val score = score(label(item), query)
            if (score == 0) null else item to score + usage(item).coerceIn(0, 150)
        }.sortedByDescending { it.second }.map { it.first }
}
