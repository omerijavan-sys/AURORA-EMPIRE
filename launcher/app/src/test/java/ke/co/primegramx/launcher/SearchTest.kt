package ke.co.primegramx.launcher

import ke.co.primegramx.launcher.search.Calculator
import ke.co.primegramx.launcher.search.LauncherPage
import ke.co.primegramx.launcher.search.SearchRanker
import ke.co.primegramx.launcher.search.SettingsCatalog
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SearchTest {
    private val names = listOf("YouTube", "Google Maps", "WhatsApp", "Gmail", "Maps.me", "Café Radio")

    private fun find(query: String) = SearchRanker.rank(names, query, { it })

    @Test
    fun startOfNameWins() {
        assertEquals("Maps.me", find("map").first())
        assertTrue("Google Maps" in find("map"))
    }

    @Test
    fun matchesInsideNamesInitialsAndAccents() {
        assertEquals("YouTube", find("tube").first())
        assertEquals("Google Maps", find("gm").let { results -> results.first { it != "Gmail" } })
        assertEquals("Café Radio", find("cafe").first())
    }

    @Test
    fun forgivesAMissedLetter() {
        assertEquals("WhatsApp", find("whtsap").first())
    }

    @Test
    fun nothingForNonsense() {
        assertTrue(find("zzzz").isEmpty())
        assertTrue(find("  ").isEmpty())
    }

    @Test
    fun usageBreaksTies() {
        val ranked = SearchRanker.rank(listOf("Mail A", "Mail B"), "mail", { it }, { if (it == "Mail B") 20 else 0 })
        assertEquals("Mail B", ranked.first())
    }

    @Test
    fun sums() {
        assertEquals("15000", Calculator.evaluate("1250*12"))
        assertEquals("3.5", Calculator.evaluate("(3+4)/2"))
        assertEquals("0.3", Calculator.evaluate("0.1 + 0.2"))
        assertEquals("14", Calculator.evaluate("2+3x4"))
        assertEquals("50", Calculator.evaluate("200 * 25%"))
        assertEquals("2000", Calculator.evaluate("1,000 + 1,000"))
    }

    @Test
    fun notSums() {
        assertNull(Calculator.evaluate("2024"))
        assertNull(Calculator.evaluate("-5"))
        assertNull(Calculator.evaluate("1/0"))
        assertNull(Calculator.evaluate("2+"))
        assertNull(Calculator.evaluate("(2+3"))
        assertNull(Calculator.evaluate("maps"))
        assertNull(Calculator.evaluate("((((((((((((((((((((((((((((((((((((((((((((1+1"))
    }

    @Test
    fun findsSettings() {
        assertEquals("Wi-Fi", SettingsCatalog.search("wifi").first().title)
        assertEquals("Bluetooth", SettingsCatalog.search("blue").first().title)
        assertEquals(LauncherPage.ScreenTime, SettingsCatalog.search("screen time").first().page)
        assertTrue(SettingsCatalog.search("a").isEmpty())
    }
}
