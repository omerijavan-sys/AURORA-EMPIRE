package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.History
import ke.co.primegramx.studio.timeline.Spot
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.util.formatPrecise
import ke.co.primegramx.studio.util.formatSpeed
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TimelineTest {
    private fun clip(id: String, start: Long = 0, end: Long = 4_000, speed: Float = 1f, source: Long = 10_000) =
        Clip(id, 1, 0, "content://video/$id", source, start, end, speed)

    private val two = listOf(clip("a"), clip("b", start = 1_000, end = 7_000, speed = 2f))

    @Test
    fun lengthsFollowSpeed() {
        assertEquals(7_000, Timeline.duration(two))
        assertEquals(4_000, Timeline.startOf(two, 1))
        assertEquals(16_000, Timeline.length(clip("slow", speed = 0.25f)))
    }

    @Test
    fun locating() {
        assertEquals(Spot(0, 0, 2_500), Timeline.locate(two, 2_500))
        assertEquals(Spot(1, 4_000, 0), Timeline.locate(two, 4_000))
        assertEquals(Spot(1, 4_000, 3_000), Timeline.locate(two, 5_500))
        assertEquals(Spot(1, 4_000, 6_000), Timeline.locate(two, 99_000))
        assertEquals(Spot(0, 0, 0), Timeline.locate(two, -5))
        assertNull(Timeline.locate(emptyList(), 0))
    }

    @Test
    fun splittingKeepsEverything() {
        val parts = Timeline.split(two, 5_000) { "new" }!!
        assertEquals(listOf("a", "b", "new"), parts.map { it.id })
        assertEquals(1_000L to 3_000L, parts[1].trimStartMs to parts[1].trimEndMs)
        assertEquals(3_000L to 7_000L, parts[2].trimStartMs to parts[2].trimEndMs)
        assertEquals(2f, parts[2].speed)
        assertEquals(Timeline.duration(two), Timeline.duration(parts))
    }

    @Test
    fun noSliversFromSplitting() {
        assertNull(Timeline.split(two, 0))
        assertNull(Timeline.split(two, 100))
        assertNull(Timeline.split(two, 3_950))
        assertNull(Timeline.split(two, 7_000))
    }

    @Test
    fun trimmingStaysInsideTheVideo() {
        val clip = clip("a", start = 1_000, end = 4_000)
        assertEquals(0, Timeline.trim(clip, Edge.START, -500).trimStartMs)
        assertEquals(3_800, Timeline.trim(clip, Edge.START, 9_000).trimStartMs)
        assertEquals(10_000, Timeline.trim(clip, Edge.END, 99_000).trimEndMs)
        assertEquals(1_200, Timeline.trim(clip, Edge.END, 0).trimEndMs)
    }

    @Test
    fun speedLimits() {
        assertEquals(4f, Timeline.withSpeed(clip("a"), 50f).speed)
        assertEquals(0.25f, Timeline.withSpeed(clip("a"), 0f).speed)
    }

    @Test
    fun reordering() {
        assertEquals(listOf("b", "a"), Timeline.move(two, "a", 1).map { it.id })
        assertEquals(two, Timeline.move(two, "a", -1))
        assertEquals(listOf("a", "x", "b"), Timeline.duplicate(two, "a") { "x" }.map { it.id })
        assertEquals(listOf("b"), Timeline.remove(two, "a").map { it.id })
    }

    @Test
    fun undoAndRedo() {
        val history = History<Int>(limit = 2)
        history.record(1)
        history.record(2)
        history.record(3)
        assertEquals(3, history.undo(4))
        assertEquals(2, history.undo(3))
        assertNull(history.undo(2))
        assertEquals(3, history.redo(2))
        history.record(3)
        assertNull(history.redo(9))
    }

    @Test
    fun editorFormats() {
        assertEquals("0:00.0", formatPrecise(0))
        assertEquals("0:03.2", formatPrecise(3_260))
        assertEquals("1:05.0", formatPrecise(65_000))
        assertEquals("1x", formatSpeed(1f))
        assertEquals("0.5x", formatSpeed(0.5f))
        assertEquals("2.25x", formatSpeed(2.25f))
    }
}
