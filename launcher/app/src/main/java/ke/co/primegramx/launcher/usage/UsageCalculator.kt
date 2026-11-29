package ke.co.primegramx.launcher.usage

/** Turns Android's usage events into time per app. Pure Kotlin so it can be unit tested. */
object UsageCalculator {
    enum class Type { Resumed, Left, ScreenOff }

    data class Event(val packageName: String, val screen: String, val type: Type, val time: Long)

    /**
     * Milliseconds each app was on screen between [start] and [end].
     * [events] must be in time order and may begin before [start].
     */
    fun totals(events: List<Event>, start: Long, end: Long): Map<String, Long> {
        val totals = HashMap<String, Long>()
        val openScreens = HashMap<String, MutableSet<String>>()
        val openedAt = HashMap<String, Long>()

        fun close(packageName: String, time: Long) {
            val from = openedAt.remove(packageName) ?: return
            val length = time.coerceAtMost(end) - from.coerceAtLeast(start)
            if (length > 0) totals.merge(packageName, length) { a, b -> a + b }
        }

        for (event in events) {
            when (event.type) {
                Type.Resumed -> {
                    openScreens.getOrPut(event.packageName) { HashSet() }.add(event.screen)
                    openedAt.getOrPut(event.packageName) { event.time }
                }

                Type.Left -> {
                    val screens = openScreens[event.packageName] ?: continue
                    screens.remove(event.screen)
                    if (screens.isEmpty()) close(event.packageName, event.time)
                }

                Type.ScreenOff -> {
                    openedAt.keys.toList().forEach { close(it, event.time) }
                    openScreens.clear()
                }
            }
        }
        // Apps still on screen count up to now.
        openedAt.keys.toList().forEach { close(it, end) }
        return totals
    }

    /** "2 h 5 min", "12 min" or "under 1 min". */
    fun format(millis: Long): String {
        val minutes = millis / 60_000
        return when {
            minutes < 1 -> "under 1 min"
            minutes < 60 -> "$minutes min"
            minutes % 60 == 0L -> "${minutes / 60} h"
            else -> "${minutes / 60} h ${minutes % 60} min"
        }
    }
}
