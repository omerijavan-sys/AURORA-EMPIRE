package ke.co.primegramx.launcher

import ke.co.primegramx.launcher.data.Pin
import ke.co.primegramx.launcher.data.SectionIndex
import ke.co.primegramx.launcher.privacy.PinLock
import ke.co.primegramx.launcher.usage.UsageCalculator
import ke.co.primegramx.launcher.usage.UsageCalculator.Event
import ke.co.primegramx.launcher.usage.UsageCalculator.Type
import ke.co.primegramx.launcher.widgets.SunPosition
import ke.co.primegramx.launcher.widgets.WeatherParser
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ToolsTest {

    @Test
    fun letterIndex() {
        assertEquals('E', SectionIndex.letterOf("éclair"))
        assertEquals('#', SectionIndex.letterOf("1Password"))
        assertEquals('#', SectionIndex.letterOf(""))
        assertEquals(
            listOf('#' to 0, 'A' to 1, 'B' to 3),
            SectionIndex.build(listOf("9GAG", "Ada", "apple", "Boat")),
        )
    }

    @Test
    fun pin() {
        val stored = Pin.create("2580")
        assertTrue(Pin.matches("2580", stored))
        assertFalse(Pin.matches("2581", stored))
        assertFalse(Pin.matches("", stored))
        assertFalse(Pin.matches("2580", "broken"))
        assertNotEquals("the salt differs each time", stored, Pin.create("2580"))
        assertFalse(stored.contains("2580:"))
        assertFalse(Pin.isAcceptable("123"))
        assertFalse(Pin.isAcceptable("12a4"))
        assertTrue(Pin.isAcceptable("12345678"))
    }

    @Test
    fun pinLockWaitsAfterFiveFailures() {
        var time = 1_000L
        val lock = PinLock { time }
        repeat(4) { lock.failed() }
        assertEquals(0, lock.secondsLocked())
        lock.failed()
        assertEquals(30, lock.secondsLocked())
        time += 29_500
        assertEquals(1, lock.secondsLocked())
        time += 500
        assertEquals(0, lock.secondsLocked())
    }

    @Test
    fun usageAddsUpScreens() {
        val events = listOf(
            Event("a", "one", Type.Resumed, 100),
            Event("a", "two", Type.Resumed, 200),
            Event("a", "one", Type.Left, 210),
            Event("a", "two", Type.Left, 400),
            Event("a", "two", Type.Left, 450), // stopped after paused: ignored
            Event("b", "one", Type.Resumed, 500),
            Event("b", "one", Type.ScreenOff, 600),
            Event("c", "one", Type.Resumed, 900),
        )
        assertEquals(mapOf("a" to 300L, "b" to 100L, "c" to 100L), UsageCalculator.totals(events, 0, 1_000))
    }

    @Test
    fun usageCountsOnlyInsideTheWindow() {
        val events = listOf(Event("a", "one", Type.Resumed, 0), Event("a", "one", Type.Left, 700))
        assertEquals(mapOf("a" to 200L), UsageCalculator.totals(events, 500, 1_000))
    }

    @Test
    fun usageText() {
        assertEquals("under 1 min", UsageCalculator.format(59_000))
        assertEquals("12 min", UsageCalculator.format(12 * 60_000L))
        assertEquals("2 h", UsageCalculator.format(120 * 60_000L))
        assertEquals("2 h 5 min", UsageCalculator.format(125 * 60_000L))
    }

    private fun day(time: String, latitude: Double, longitude: Double) =
        SunPosition.isDaytime(Instant.parse(time).toEpochMilli(), latitude, longitude)

    @Test
    fun sunInNairobi() {
        // Late November: sunrise about 06:18 and sunset about 18:28 local time (UTC+3).
        assertFalse(day("2026-11-29T02:55:00Z", -1.29, 36.82))
        assertTrue(day("2026-11-29T03:40:00Z", -1.29, 36.82))
        assertTrue(day("2026-11-29T15:00:00Z", -1.29, 36.82))
        assertFalse(day("2026-11-29T16:00:00Z", -1.29, 36.82))
    }

    @Test
    fun sunFarNorthInWinter() {
        // Tromso has polar night in late December.
        assertFalse(day("2026-12-21T11:00:00Z", 69.65, 18.96))
    }

    @Test
    fun readsTheForecast() {
        fun entry(time: String, temperature: Double, symbol: String) =
            """{"time":"$time","data":{"instant":{"details":{"air_temperature":$temperature}},
               "next_1_hours":{"summary":{"symbol_code":"$symbol"}}}}"""

        val json = """{"properties":{"timeseries":[
            ${entry("2026-11-29T09:00:00Z", 21.0, "cloudy")},
            ${entry("2026-11-29T10:00:00Z", 23.5, "partlycloudy_day")},
            ${entry("2026-11-29T14:00:00Z", 27.0, "fair_day")},
            ${entry("2026-11-30T03:00:00Z", 15.0, "clearsky_night")}
        ]}}"""
        val weather = WeatherParser.parse(json, Instant.parse("2026-11-29T10:20:00Z").toEpochMilli())
        assertEquals(23.5, weather.temperature, 0.001)
        assertEquals(27.0, weather.high, 0.001)
        assertEquals(15.0, weather.low, 0.001)
        assertEquals("Partly cloudy", weather.description)
        assertEquals("Thunderstorms", WeatherParser.describe("heavyrainandthunder"))
        assertEquals("Light rain", WeatherParser.describe("lightrainshowers_day"))
    }
}
