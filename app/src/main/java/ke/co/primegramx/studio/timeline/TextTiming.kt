package ke.co.primegramx.studio.timeline

import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextMotion
import kotlin.math.min

/** How long the movements of a text take. */
object TextTiming {
    const val ENTRANCE_MS = 350f
    const val LEAVING_MS = 250f

    fun typingMs(lengthMs: Long): Float = min(1_500f, lengthMs * 0.6f)

    /**
     * [sinceMs] while [item] looks different from one moment to the next, and null once it has
     * settled, so that a settled text only has to be drawn once.
     */
    fun moving(item: TextItem, sinceMs: Long): Long? {
        val length = item.endMs - item.startMs
        val moves = when (item.motion) {
            TextMotion.NONE -> false
            TextMotion.FADE -> sinceMs < ENTRANCE_MS || length - sinceMs < LEAVING_MS
            TextMotion.POP, TextMotion.RISE -> sinceMs < ENTRANCE_MS
            TextMotion.TYPE -> sinceMs < typingMs(length)
        }
        return if (moves) sinceMs else null
    }
}
