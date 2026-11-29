package ke.co.primegramx.studio

import ke.co.primegramx.studio.util.copyName
import ke.co.primegramx.studio.util.editedAgo
import ke.co.primegramx.studio.util.formatDuration
import ke.co.primegramx.studio.util.nextProjectName
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class FormattingTest {
    private val zone = ZoneId.of("Africa/Nairobi")
    private fun at(text: String) = LocalDateTime.parse(text).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun durations() {
        assertEquals("0:00", formatDuration(0))
        assertEquals("0:00", formatDuration(-5))
        assertEquals("0:07", formatDuration(7_900))
        assertEquals("1:05", formatDuration(65_000))
        assertEquals("1:02:03", formatDuration(3_723_000))
    }

    @Test
    fun lastEdited() {
        val now = at("2026-11-30T12:00:00")
        assertEquals("just now", editedAgo(now - 30_000, now, zone))
        assertEquals("just now", editedAgo(now + 30_000, now, zone))
        assertEquals("5 min ago", editedAgo(at("2026-11-30T11:55:00"), now, zone))
        assertEquals("3 h ago", editedAgo(at("2026-11-30T09:00:00"), now, zone))
        assertEquals("yesterday", editedAgo(at("2026-11-29T08:00:00"), now, zone))
        assertEquals("3 days ago", editedAgo(at("2026-11-27T23:00:00"), now, zone))
        assertEquals("on 12 Nov 2026", editedAgo(at("2026-11-12T10:00:00"), now, zone))
    }

    @Test
    fun names() {
        assertEquals("Project 1", nextProjectName(emptyList()))
        assertEquals("Project 8", nextProjectName(listOf("Project 7", "Project 2", "Goals", "Project x")))
        assertEquals("Goals copy", copyName("Goals", listOf("Goals")))
        assertEquals("Goals copy 2", copyName("Goals copy", listOf("Goals", "Goals copy")))
    }
}
