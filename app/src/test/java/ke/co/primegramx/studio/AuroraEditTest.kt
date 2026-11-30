package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.timeline.AuroraEdit
import ke.co.primegramx.studio.timeline.AuroraOp
import ke.co.primegramx.studio.timeline.AuroraResult
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Place
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AuroraEditTest {
    private fun clip(id: String, length: Long, speed: Float = 1f) = Clip(id, 1, 0, "file:///$id", length, 0, length, speed)

    private fun text(id: String, start: Long, end: Long, kind: TextKind = TextKind.TITLE, words: String = id) =
        TextItem(id, 1, kind, words, start, end)

    private fun song(start: Long = 0) = Music(1, "file:///song", "Song", 60_000, 0, 60_000, startMs = start)

    private val two = Edit(clips = listOf(clip("a", 10_000), clip("b", 5_000)))

    private fun apply(edit: Edit, vararg ops: AuroraOp, beats: List<Long> = emptyList()): AuroraResult {
        var made = 0
        return AuroraEdit.apply(AuroraEdit.brief(edit), ops.toList(), 1, beats) { "new${++made}" }
    }

    /** Each clip as its name and the part of its video it uses. */
    private fun parts(edit: Edit) = edit.clips.map { Triple(it.id, it.trimStartMs, it.trimEndMs) }

    private fun times(edit: Edit) = edit.texts.associate { it.id to (it.startMs to it.endMs) }

    @Test
    fun shortNamesFollowTheTimelineAndPutTitlesFirst() {
        val brief = AuroraEdit.brief(
            two.copy(texts = listOf(text("said", 0, 1_000, TextKind.CAPTION), text("late", 5_000, 6_000), text("early", 100, 900))),
        )
        assertEquals(mapOf("c1" to "a", "c2" to "b"), brief.clips)
        assertEquals(listOf("early", "late", "said"), brief.texts.values.toList())
        assertEquals(listOf("t1", "t2", "t3"), brief.texts.keys.toList())
        val many = AuroraEdit.brief(two.copy(texts = List(200) { text("n$it", it.toLong(), it + 500L, TextKind.CAPTION) }))
        assertEquals(AuroraEdit.MOST_TEXTS, many.texts.size)
    }

    @Test
    fun aCutInTheMiddleSplitsTheClipAndEverythingAfterMovesUp() {
        val edit = two.copy(
            texts = listOf(text("start", 1_000, 3_000), text("inside", 4_200, 5_500), text("after", 6_000, 8_000)),
            music = song(start = 7_000),
        )
        val result = apply(edit, AuroraOp.Cut(4_000, 6_000))
        assertEquals(listOf(Triple("a", 0L, 4_000L), Triple("new1", 6_000L, 10_000L), Triple("b", 0L, 5_000L)), parts(result.edit))
        assertEquals(mapOf("start" to (1_000L to 3_000L), "after" to (4_000L to 6_000L)), times(result.edit))
        assertEquals(5_000L, result.edit.music?.startMs)
        assertEquals(
            listOf("Cut 0:04.0 to 0:06.0", "Removed 1 text from the cut part", "The video is now 0:13 long"),
            result.changes,
        )
    }

    @Test
    fun aCutOverTwoClipsTrimsBoth() {
        val result = apply(two, AuroraOp.Cut(8_000, 12_000))
        assertEquals(listOf(Triple("a", 0L, 8_000L), Triple("b", 2_000L, 5_000L)), parts(result.edit))
    }

    @Test
    fun cutsAreMeasuredOnTheClipsOwnSpeed() {
        val fast = Edit(clips = listOf(clip("a", 10_000, speed = 2f)))
        val result = apply(fast, AuroraOp.Cut(1_000, 2_000))
        assertEquals(listOf(Triple("a", 0L, 2_000L), Triple("new1", 4_000L, 10_000L)), parts(result.edit))
        assertEquals(4_000L, result.edit.durationMs)
    }

    @Test
    fun removingAClipAndCuttingOverItsEdgeJoinUp() {
        val result = apply(two, AuroraOp.Remove("c1"), AuroraOp.Cut(9_000, 11_000))
        assertEquals(listOf(Triple("b", 1_000L, 5_000L)), parts(result.edit))
        assertEquals("Removed clip 1", result.changes.first())
    }

    @Test
    fun sliversGoWithTheCut() {
        val result = apply(two, AuroraOp.Cut(100, 9_950))
        assertEquals(listOf(Triple("b", 0L, 5_000L)), parts(result.edit))
    }

    @Test
    fun theWholeVideoIsNeverCutAway() {
        val result = apply(two, AuroraOp.Cut(0, 99_000))
        assertEquals(two, result.edit)
        assertEquals(listOf("Kept the video: those cuts would have removed all of it"), result.changes)
    }

    @Test
    fun speedChangesEveryPieceOfTheClipAndCarriesTheWords() {
        val edit = two.copy(texts = listOf(text("one", 2_000, 3_000), text("two", 11_000, 12_000)), music = song(start = 12_000))
        val result = apply(edit, AuroraOp.Cut(4_000, 6_000), AuroraOp.Speed("c1", 0.5f))
        assertEquals(listOf(0.5f, 0.5f, 1f), result.edit.clips.map { it.speed })
        assertEquals(21_000L, result.edit.durationMs)
        assertEquals(mapOf("one" to (4_000L to 6_000L), "two" to (17_000L to 18_000L)), times(result.edit))
        assertEquals(18_000L, result.edit.music?.startMs)
        assertTrue("Clip 1 plays at 0.5x" in result.changes)
    }

    @Test
    fun aSpeedOutOfRangeIsHeldAtTheLimit() {
        val result = apply(two, AuroraOp.Speed("c2", 50f))
        assertEquals(4f, result.edit.clips[1].speed)
        assertTrue("Clip 2 plays at 4x" in result.changes)
    }

    @Test
    fun newOrderMovesTheWordsWithTheirClip() {
        val three = Edit(
            clips = listOf(clip("a", 2_000), clip("b", 3_000), clip("c", 4_000)),
            texts = listOf(text("onA", 500, 1_500), text("onC", 6_000, 7_000)),
        )
        val result = apply(three, AuroraOp.Order(listOf("c3", "c1")))
        assertEquals(listOf("c", "b", "a"), result.edit.clips.map { it.id })
        assertEquals(mapOf("onA" to (7_500L to 8_500L), "onC" to (1_000L to 2_000L)), times(result.edit))
        assertEquals(listOf("Put the clips in a new order"), result.changes)
    }

    @Test
    fun cutsToTheBeatWithTheSong() {
        val edit = Edit(clips = listOf(clip("a", 2_100), clip("b", 2_100)), music = song())
        val result = apply(edit, AuroraOp.CutToBeat, beats = (0..40).map { it * 500L })
        assertEquals(listOf(2_000L, 2_000L), result.edit.clips.map { it.trimEndMs })
        assertEquals("Cut to the beat", result.changes.first())
        val none = apply(edit, AuroraOp.CutToBeat)
        assertEquals(edit, none.edit)
        assertEquals(listOf("Couldn't cut to the beat: the song has no clear beat here"), none.changes)
    }

    @Test
    fun titlesStayInsideTheVideoAndDoNotCoverEachOther() {
        val result = apply(
            two,
            AuroraOp.Title("  Kisumu  ", 14_000, 20_000, Place.BOTTOM),
            AuroraOp.Title("Day one", 12_000, 14_000, Place.BOTTOM),
        )
        val (first, second) = result.edit.texts
        assertEquals("Kisumu", first.text)
        assertEquals(9_000L to 15_000L, first.startMs to first.endMs)
        assertEquals(Place.BOTTOM.y, first.y)
        assertEquals(12_000L to 14_000L, second.startMs to second.endMs)
        assertEquals(Place.BOTTOM.y - 0.12f, second.y, 0.001f)
        assertEquals(TextKind.TITLE, second.kind)
        assertEquals(listOf("Added “Kisumu” at 0:09", "Added “Day one” at 0:12"), result.changes)
    }

    @Test
    fun titlesAreTimedOnTheVideoAfterTheCuts() {
        val result = apply(two, AuroraOp.Cut(0, 10_000), AuroraOp.Title("Start", 0, 60_000))
        val title = result.edit.texts.single()
        assertEquals(0L to 5_000L, title.startMs to title.endMs)
    }

    @Test
    fun removesTextsAndSetsTheSound() {
        val edit = two.copy(texts = listOf(text("keep", 0, 1_000), text("drop", 2_000, 3_000, words = "Old words")), music = song())
        val result = apply(
            edit,
            AuroraOp.RemoveText("t2"),
            AuroraOp.VideoVolume(0.25f),
            AuroraOp.SongSound(volume = 2f, fadeInMs = 1_500, fadeOutMs = 900_000),
        )
        assertEquals(listOf("keep"), result.edit.texts.map { it.id })
        assertEquals(0.25f, result.edit.videoVolume)
        assertEquals(1f, result.edit.music?.volume)
        assertEquals(1_500L, result.edit.music?.fadeInMs)
        assertEquals(60_000L, result.edit.music?.fadeOutMs)
        assertEquals(
            listOf(
                "Removed the text “Old words”",
                "Videos' own sound at 25%",
                "Song at 100%",
                "Song fades in over 1.5 s",
                "Song fades out over 60 s",
            ),
            result.changes,
        )
    }

    @Test
    fun namesThatAreNotThereChangeNothing() {
        val result = apply(
            two,
            AuroraOp.Remove("c9"), AuroraOp.Speed("c0", 2f), AuroraOp.Order(listOf("c7", "c8")),
            AuroraOp.RemoveText("t1"), AuroraOp.SongSound(volume = 0.1f), AuroraOp.CutToBeat,
            AuroraOp.Cut(3_000, 3_000), AuroraOp.Title("   ", 0, 1_000), AuroraOp.VideoVolume(1f),
        )
        assertEquals(two, result.edit)
        assertEquals(emptyList<String>(), result.changes)
    }
}
