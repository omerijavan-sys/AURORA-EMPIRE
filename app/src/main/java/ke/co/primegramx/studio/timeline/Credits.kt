package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion

/**
 * The words some free songs ask to be shown: a small text where the song begins. It comes and goes with
 * the song it belongs to, and can be moved and restyled like any other text.
 */
object Credits {
    const val PREFIX = "credit-"
    const val SHOWN_MS = 4_000L

    fun isCredit(item: TextItem): Boolean = item.id.startsWith(PREFIX)

    /** [edit] showing [words] where its song begins, in place of any earlier credit. */
    fun forSong(edit: Edit, projectId: Long, words: String?, newId: () -> String): Edit {
        val others = edit.texts.filterNot(::isCredit)
        val music = edit.music
        if (words == null || music == null) return edit.copy(texts = others)
        val credit = TextItem(
            id = PREFIX + newId(),
            projectId = projectId,
            kind = TextKind.TITLE,
            text = words,
            startMs = 0,
            endMs = SHOWN_MS,
            y = 0.92f,
            size = 0.032f,
            look = TextLook.BOX,
            motion = TextMotion.FADE,
        )
        return edit.copy(texts = others + atSong(credit, edit))
    }

    /** [credit] moved to where the song of [edit] begins, inside the video when there is one. */
    fun atSong(credit: TextItem, edit: Edit): TextItem {
        val from = edit.music?.startMs ?: 0
        val duration = edit.durationMs
        val length = (credit.endMs - credit.startMs).coerceAtLeast(Layers.MIN_ITEM_MS)
        val place = if (duration >= Layers.MIN_ITEM_MS) Layers.slot(from, duration, length) else from..from + length
        return credit.copy(startMs = place.first, endMs = place.last)
    }
}
