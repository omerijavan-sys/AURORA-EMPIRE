package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.SongBeats
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.timeline.BeatSync
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.Timeline
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LayersTest {
    private fun text(id: String, start: Long, end: Long, kind: TextKind = TextKind.TITLE) =
        TextItem(id, 1, kind, id, start, end)

    private val song = Music(1, "content://audio/1", "Song", 60_000, trimStartMs = 10_000, trimEndMs = 30_000, startMs = 2_000)

    @Test
    fun newTextsStayInsideTheVideo() {
        assertEquals(1_000L..4_000L, Layers.slot(1_000, 10_000))
        assertEquals(7_000L..10_000L, Layers.slot(9_500, 10_000))
        assertEquals(0L..2_000L, Layers.slot(1_500, 2_000))
        assertEquals(0L..Layers.MIN_ITEM_MS, Layers.slot(0, 0))
    }

    @Test
    fun movingATextKeepsItsLength() {
        val moved = Layers.move(text("a", 1_000, 3_000), 4_000, 10_000)
        assertEquals(4_000L to 6_000L, moved.startMs to moved.endMs)
        assertEquals(8_000, Layers.move(text("a", 1_000, 3_000), 99_000, 10_000).startMs)
        assertEquals(0, Layers.move(text("a", 1_000, 3_000), -5, 10_000).startMs)
    }

    @Test
    fun trimmingATextStopsAtItsLimits() {
        val item = text("a", 1_000, 3_000)
        assertEquals(0, Layers.trim(item, Edge.START, -100, 10_000).startMs)
        assertEquals(2_700, Layers.trim(item, Edge.START, 9_000, 10_000).startMs)
        assertEquals(1_300, Layers.trim(item, Edge.END, 0, 10_000).endMs)
        assertEquals(10_000, Layers.trim(item, Edge.END, 99_000, 10_000).endMs)
    }

    @Test
    fun aTextLeftPastTheEndIsNotPushedFurther() {
        val item = text("a", 8_000, 12_000)
        assertEquals(12_000, Layers.trim(item, Edge.END, 20_000, 9_000).endMs)
        assertEquals(9_000, Layers.trim(item, Edge.END, 9_000, 9_000).endMs)
    }

    @Test
    fun textsShowFromStartUpToEnd() {
        val texts = listOf(text("title", 1_000, 2_000), text("said", 0, 3_000, TextKind.CAPTION))
        assertEquals(listOf("said", "title"), Layers.visible(texts, 1_000).map { it.id })
        assertEquals(listOf("said"), Layers.visible(texts, 2_000).map { it.id })
        assertEquals(emptyList<TextItem>(), Layers.visible(texts, 3_000))
    }

    @Test
    fun rowsKeepOverlappingTextsApart() {
        val rows = Layers.rows(
            listOf(
                text("a", 0, 3_000),
                text("b", 1_000, 2_000),
                text("c", 3_000, 4_000),
                text("said", 3_500, 5_000, TextKind.CAPTION),
            ),
        )
        assertEquals(mapOf("a" to 0, "b" to 1, "c" to 0, "said" to 1), rows)
    }

    @Test
    fun theSongPlaysOnlyBetweenItsEnds() {
        assertEquals(22_000, Layers.end(song))
        assertNull(Layers.songTime(song, 1_999))
        assertEquals(10_000L, Layers.songTime(song, 2_000))
        assertEquals(29_999L, Layers.songTime(song, 21_999))
        assertNull(Layers.songTime(song, 22_000))
    }

    @Test
    fun fades() {
        val faded = song.copy(volume = 1f, fadeInMs = 1_000, fadeOutMs = 2_000)
        assertEquals(0f, Layers.volumeAt(faded, 1_000, 60_000), 0f)
        assertEquals(0.5f, Layers.volumeAt(faded, 2_500, 60_000), 0.001f)
        assertEquals(1f, Layers.volumeAt(faded, 10_000, 60_000), 0.001f)
        assertEquals(0.5f, Layers.volumeAt(faded, 21_000, 60_000), 0.001f)
        // The video ends first, so the song fades out there instead.
        assertEquals(0.5f, Layers.volumeAt(faded, 9_000, 10_000), 0.001f)
        assertEquals(0f, Layers.volumeAt(faded, 10_000, 10_000), 0f)
    }

    @Test
    fun cuttingTheFrontOfASongLeavesTheRestInPlace() {
        val cut = Layers.trim(song, Edge.START, 5_000)
        assertEquals(13_000, cut.trimStartMs)
        assertEquals(5_000, cut.startMs)
        assertEquals(Layers.end(song), Layers.end(cut))
        // It cannot be pulled before the start of the timeline.
        val pulled = Layers.trim(song, Edge.START, -9_000)
        assertEquals(0, pulled.startMs)
        assertEquals(8_000, pulled.trimStartMs)
    }

    @Test
    fun theEndOfASongStaysInsideTheFile() {
        assertEquals(60_000, Layers.trim(song, Edge.END, 999_000).trimEndMs)
        assertEquals(10_300, Layers.trim(song, Edge.END, 0).trimEndMs)
        val later = Layers.startSongAt(song, 45_000)
        assertEquals(45_000L to 60_000L, later.trimStartMs to later.trimEndMs)
        assertEquals(59_700, Layers.startSongAt(song, 99_000).trimStartMs)
    }

    // Cutting to the beat

    private fun clip(id: String, length: Long, source: Long = 10_000, speed: Float = 1f) =
        Clip(id, 1, 0, "content://video/$id", source, 0, length, speed)

    /** Two beats a second, as a song at 120 would have. */
    private val beats = (0..40).map { it * 500L }

    private fun lengths(clips: List<Clip>) = clips.map(Timeline::length)

    @Test
    fun beatsMoveWithTheSong() {
        val moments = listOf(9_000L, 10_000L, 10_500L, 29_900L, 30_000L)
        assertEquals(listOf(2_000L, 2_500L, 21_900L), BeatSync.onTimeline(song, moments))
    }

    @Test
    fun nearestBeatMovesEachCutALittle() {
        val cut = BeatSync.cut(listOf(clip("a", 4_150), clip("b", 5_880), clip("c", 2_260)), beats, null)
        assertEquals(listOf(4_000L, 6_000L, 2_500L), lengths(cut))
    }

    @Test
    fun everyFewBeatsGivesEqualPieces() {
        val cut = BeatSync.cut(listOf(clip("a", 4_000), clip("b", 6_000), clip("c", 700)), beats, 4)
        assertEquals(listOf(2_000L, 2_000L, 2_000L), lengths(cut))
    }

    @Test
    fun aShortVideoEndsOnTheLastBeatItCanReach() {
        val cut = BeatSync.cut(listOf(clip("a", 1_200, source = 1_200), clip("b", 3_000)), beats, 8)
        assertEquals(listOf(1_000L, 4_000L), lengths(cut))
    }

    @Test
    fun speedIsTakenIntoAccount() {
        val cut = BeatSync.cut(listOf(clip("fast", 8_000, speed = 2f)), beats, 4)
        assertEquals(listOf(2_000L), lengths(cut))
        assertEquals(4_000, cut[0].trimEndMs)
    }

    @Test
    fun clipsPastTheLastBeatAreLeftAlone() {
        val few = listOf(0L, 500L, 1_000L)
        assertEquals(listOf(1_000L, 3_000L), lengths(BeatSync.cut(listOf(clip("a", 2_000), clip("b", 3_000)), few, 4)))
        assertEquals(listOf(3_000L), lengths(BeatSync.cut(listOf(clip("a", 3_000)), few, null)))
        assertEquals(listOf(3_000L), lengths(BeatSync.cut(listOf(clip("a", 3_000)), emptyList(), 4)))
    }

    @Test
    fun beatsSurviveStorage() {
        assertEquals(listOf(10L, 520L), SongBeats.of("u", 120f, listOf(10, 520)).moments())
        assertEquals(emptyList<Long>(), SongBeats.of("u", 0f, emptyList()).moments())
    }
}
