package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.timeline.ExportPlan
import ke.co.primegramx.studio.timeline.ExportQuality
import ke.co.primegramx.studio.timeline.FrameSize
import ke.co.primegramx.studio.timeline.SongPart
import ke.co.primegramx.studio.timeline.TextTiming
import ke.co.primegramx.studio.util.numberedName
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExportPlanTest {
    private val song = Music(1, "content://audio/1", "Song", 60_000, trimStartMs = 10_000, trimEndMs = 30_000, startMs = 2_000)

    private fun text(start: Long, end: Long, motion: TextMotion = TextMotion.NONE) =
        TextItem("a", 1, TextKind.TITLE, "Hello", start, end, motion = motion)

    @Test
    fun theSizeFollowsTheShapeAndTheSharpness() {
        assertEquals(FrameSize(1080, 1920), ExportPlan.size(AspectRatio.PORTRAIT, ExportQuality.FULL))
        assertEquals(FrameSize(1280, 720), ExportPlan.size(AspectRatio.LANDSCAPE, ExportQuality.SMALL))
        assertEquals(FrameSize(720, 720), ExportPlan.size(AspectRatio.SQUARE, ExportQuality.SMALL))
    }

    @Test
    fun aSharedVideoChoosesTheProjectShape() {
        assertEquals(AspectRatio.PORTRAIT, ExportPlan.shapeFor(720, 1280))
        assertEquals(AspectRatio.LANDSCAPE, ExportPlan.shapeFor(1920, 1080))
        assertEquals(AspectRatio.SQUARE, ExportPlan.shapeFor(1080, 1080))
        assertEquals(AspectRatio.SQUARE, ExportPlan.shapeFor(1080, 960))
        assertEquals(AspectRatio.PORTRAIT, ExportPlan.shapeFor(0, 0))
    }

    @Test
    fun theSongStopsWithTheVideo() {
        assertEquals(SongPart(2_000, 10_000, 18_000), ExportPlan.song(song, 10_000))
        assertEquals(SongPart(2_000, 10_000, 30_000), ExportPlan.song(song, 60_000))
    }

    @Test
    fun aSongNobodyWouldHearIsLeftOut() {
        assertNull(ExportPlan.song(song, 2_000))
        assertNull(ExportPlan.song(song, 1_000))
        assertNull(ExportPlan.song(song.copy(volume = 0f), 10_000))
    }

    @Test
    fun onlyClipsWithWordsOverThemAreDrawnOn() {
        val texts = listOf(text(1_000, 3_000))
        assertTrue(ExportPlan.hasText(texts, 0, 1_001))
        assertTrue(ExportPlan.hasText(texts, 2_999, 5_000))
        assertFalse(ExportPlan.hasText(texts, 0, 1_000))
        assertFalse(ExportPlan.hasText(texts, 3_000, 5_000))
        assertFalse(ExportPlan.hasText(listOf(text(0, 9_000).copy(text = " ")), 0, 5_000))
    }

    @Test
    fun fileNamesAreSafe() {
        assertEquals("My reel 1 2026-01-02.mp4", ExportPlan.fileName("My reel/1", "2026-01-02"))
        assertEquals("Video 2026-01-02.mp4", ExportPlan.fileName("  ../.. ", "2026-01-02"))
        assertEquals("a".repeat(40) + " x.mp4", ExportPlan.fileName("a".repeat(90), "x"))
    }

    @Test
    fun surroundSoundFoldsIntoTwoWithoutGettingTooLoud() {
        val shares = ExportPlan.toStereo(6)
        assertEquals(12, shares.size)
        val left = shares.filterIndexed { index, _ -> index % 2 == 0 }.sum()
        val right = shares.filterIndexed { index, _ -> index % 2 == 1 }.sum()
        assertEquals(1f, left, 0.001f)
        assertEquals(1f, right, 0.001f)
        assertEquals(0f, shares[1], 0f)
        assertEquals(0f, shares[2], 0f)
    }

    @Test
    fun aTextIsOnlyDrawnAgainWhileItMoves() {
        assertNull(TextTiming.moving(text(0, 3_000), 0))
        val pop = text(0, 3_000, TextMotion.POP)
        assertEquals(100L, TextTiming.moving(pop, 100))
        assertNull(TextTiming.moving(pop, 350))
        val fade = text(0, 3_000, TextMotion.FADE)
        assertEquals(10L, TextTiming.moving(fade, 10))
        assertNull(TextTiming.moving(fade, 1_000))
        assertEquals(2_900L, TextTiming.moving(fade, 2_900))
        val typing = text(0, 1_000, TextMotion.TYPE)
        assertEquals(599L, TextTiming.moving(typing, 599))
        assertNull(TextTiming.moving(typing, 601))
    }

    @Test
    fun sharedProjectsAreNumbered() {
        assertEquals("Shared video", numberedName("Shared video", listOf("Reel")))
        assertEquals("Shared video 3", numberedName("Shared video", listOf("Shared video", "Shared video 2")))
    }
}
