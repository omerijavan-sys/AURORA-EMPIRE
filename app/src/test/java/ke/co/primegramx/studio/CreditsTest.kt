package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TemplateJson
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.timeline.AuroraEdit
import ke.co.primegramx.studio.timeline.AuroraOp
import ke.co.primegramx.studio.timeline.Credits
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Footage
import ke.co.primegramx.studio.timeline.Templates
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CreditsTest {
    private val clip = Clip("a", 1, 0, "file:///a", 20_000, 0, 20_000, 1f)
    private val title = TextItem("title", 1, TextKind.TITLE, "Hello", 0, 2_000)

    private fun song(start: Long = 0) = Music(1, "file:///song", "Song", 60_000, 0, 60_000, startMs = start)

    private val edit = Edit(clips = listOf(clip), texts = listOf(title), music = song(start = 5_000))

    private fun credited(from: Edit = edit, words: String = "Music by Kip") = Credits.forSong(from, 1, words) { "x" }

    private fun credit(of: Edit) = of.texts.single(Credits::isCredit)

    @Test
    fun theCreditShowsWhereTheSongBegins() {
        val made = credit(credited())
        assertEquals("Music by Kip", made.text)
        assertEquals(5_000L to 9_000L, made.startMs to made.endMs)
        assertEquals("credit-x", made.id)
        assertEquals(TextKind.TITLE, made.kind)
        assertTrue(made.y > 0.85f)
    }

    @Test
    fun itStaysInsideTheVideoAndWorksBeforeThereIsOne() {
        val late = credit(credited(edit.copy(music = song(start = 19_000))))
        assertEquals(16_000L to 20_000L, late.startMs to late.endMs)
        val alone = credit(credited(Edit(music = song())))
        assertEquals(0L to 4_000L, alone.startMs to alone.endMs)
    }

    @Test
    fun anotherSongTakesItsPlace() {
        val first = credited()
        val second = Credits.forSong(first, 1, "Music by Chebet") { "y" }
        assertEquals("Music by Chebet", credit(second).text)
        val none = Credits.forSong(second, 1, null) { "z" }
        assertEquals(listOf(title), none.texts)
        assertEquals(listOf(title), Credits.forSong(first.copy(music = null), 1, "Music by Kip") { "z" }.texts)
    }

    @Test
    fun auroraNeitherSeesNorRemovesIt() {
        val project = credited(edit.copy(music = song()))
        val brief = AuroraEdit.brief(project)
        assertEquals(listOf("title"), brief.texts.values.toList())
        // Cutting the part where the credit shows keeps it, at the start of the song.
        val cut = AuroraEdit.apply(brief, listOf(AuroraOp.Cut(0, 6_000)), 1) { "n" }.edit
        assertEquals(14_000L, cut.durationMs)
        assertEquals(0L to 4_000L, credit(cut).let { it.startMs to it.endMs })
        // With nothing to change, the project is exactly as it was.
        assertEquals(project, AuroraEdit.apply(brief, emptyList(), 1).edit)
        assertEquals(project, AuroraEdit.apply(brief, listOf(AuroraOp.VideoVolume(1f)), 1).edit)
    }

    @Test
    fun aTemplateRemembersWhichTextIsTheCredit() {
        val recipe = Templates.recipe(credited(edit.copy(music = song())))
        val read = TemplateJson.read(TemplateJson.write(recipe))!!
        assertEquals(recipe, read)
        var made = 0
        val filled = Templates.fill(read, listOf(Footage("file:///b", 30_000))) { "n${++made}" }.edit
        assertEquals("Music by Kip", credit(filled).text)
        assertEquals(1, filled.texts.count(Credits::isCredit))
        assertFalse(Credits.isCredit(filled.texts.single { it.text == "Hello" }))
    }
}
