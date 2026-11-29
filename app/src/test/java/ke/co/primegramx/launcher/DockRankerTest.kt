package ke.co.primegramx.launcher

import ke.co.primegramx.launcher.data.DockRanker
import org.junit.Assert.assertEquals
import org.junit.Test

class DockRankerTest {
    private val apps = listOf("calc", "chat", "clock", "mail", "maps", "music", "phone")

    private fun pick(
        time: Map<String, Long> = emptyMap(),
        launches: Map<String, Int> = emptyMap(),
        defaults: List<String> = emptyList(),
    ) = DockRanker.pick(apps, { time[it] ?: 0L }, { launches[it] ?: 0 }, defaults)

    @Test
    fun `orders by screen time`() {
        val time = mapOf("music" to 50L, "chat" to 90L, "maps" to 10L, "mail" to 70L, "calc" to 5L, "clock" to 1L)
        assertEquals(listOf("chat", "mail", "music", "maps", "calc"), pick(time = time))
    }

    @Test
    fun `uses launch counts without usage access`() {
        assertEquals(
            listOf("maps", "chat", "calc", "clock", "mail"),
            pick(launches = mapOf("chat" to 2, "maps" to 9)),
        )
    }

    @Test
    fun `a new phone gets the default apps first and no repeats`() {
        assertEquals(
            listOf("phone", "chat", "calc", "clock", "mail"),
            pick(defaults = listOf("phone", "chat", "phone")),
        )
    }

    @Test
    fun `never returns more apps than exist`() {
        assertEquals(listOf("a"), DockRanker.pick(listOf("a"), { 1L }, { 1 }, listOf("a")))
    }
}
