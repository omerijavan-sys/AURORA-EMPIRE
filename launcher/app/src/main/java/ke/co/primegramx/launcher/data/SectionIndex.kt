package ke.co.primegramx.launcher.data

import java.text.Normalizer

/** The A to Z strip. Pure Kotlin so it can be unit tested. */
object SectionIndex {
    private val Marks = Regex("\\p{Mn}+")

    /** The heading an app sorts under: its first letter without accents, or '#'. */
    fun letterOf(label: String): Char {
        val first = label.trim().firstOrNull() ?: return '#'
        val plain = Normalizer.normalize(first.toString(), Normalizer.Form.NFD).replace(Marks, "")
        val letter = plain.firstOrNull() ?: first
        return if (letter.isLetter()) letter.uppercaseChar() else '#'
    }

    /** Each letter with the position of its first app, in list order. [labels] must already be sorted. */
    fun build(labels: List<String>): List<Pair<Char, Int>> {
        val first = LinkedHashMap<Char, Int>()
        labels.forEachIndexed { index, label -> first.getOrPut(letterOf(label)) { index } }
        return first.map { it.key to it.value }
    }
}
