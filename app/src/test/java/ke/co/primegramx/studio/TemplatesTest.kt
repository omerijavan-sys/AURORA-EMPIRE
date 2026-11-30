package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TemplateJson
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Footage
import ke.co.primegramx.studio.timeline.Recipe
import ke.co.primegramx.studio.timeline.Slot
import ke.co.primegramx.studio.timeline.Templates
import ke.co.primegramx.studio.timeline.Timeline
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TemplatesTest {
    private val song = Music(7, "file:///songs/a.mp3", "Song", 60_000, 5_000, 45_000, 500, 0.6f, 1_000, 2_000)
    private val title = TextItem(
        "t", 7, TextKind.TITLE, "Hello", 500, 2_500, 0.3f, 0.7f, 0.1f, TextLook.NEON, -256, TextMotion.POP,
    )
    private val edit = Edit(
        clips = listOf(
            Clip("a", 7, 0, "content://v/1", 10_000, 1_000, 4_000),
            Clip("b", 7, 1, "content://v/2", 10_000, 0, 4_000, speed = 2f),
            Clip("c", 7, 2, "content://v/3", 10_000, 2_000, 3_000, speed = 0.5f),
        ),
        texts = listOf(title, TextItem("said", 7, TextKind.CAPTION, "what was said", 0, 900)),
        music = song,
        videoVolume = 0.25f,
    )
    private var count = 0
    private val ids = { "id${++count}" }

    private fun footage(vararg lengths: Long) = lengths.mapIndexed { i, length -> Footage("content://new/$i", length) }

    @Test
    fun aTemplateKeepsTheShapeButNotTheVideosOrCaptions() {
        val recipe = Templates.recipe(edit)
        assertEquals(listOf(Slot(3_000, 1f), Slot(2_000, 2f), Slot(2_000, 0.5f)), recipe.slots)
        assertEquals(listOf("Hello"), recipe.titles.map { it.text })
        assertEquals(0L, recipe.music?.projectId)
        assertEquals(0.25f, recipe.videoVolume)
        assertEquals(7_000, recipe.durationMs)
    }

    @Test
    fun newVideosGetTheSameCutsAndSpeeds() {
        val filled = Templates.fill(Templates.recipe(edit), footage(20_000, 20_000, 20_000), ids)
        assertFalse(filled.shortened)
        val clips = filled.edit.clips
        assertEquals(listOf("content://new/0", "content://new/1", "content://new/2"), clips.map { it.uri })
        assertEquals(listOf(3_000L, 2_000L, 2_000L), clips.map(Timeline::length))
        assertEquals(listOf(1f, 2f, 0.5f), clips.map { it.speed })
        // Twice the speed needs twice as much of the video; half the speed, half as much.
        assertEquals(listOf(3_000L, 4_000L, 1_000L), clips.map { it.trimEndMs - it.trimStartMs })
        assertEquals(listOf(0, 1, 2), clips.map { it.position })
        assertEquals(3, clips.map { it.id }.distinct().size)
        assertEquals("Hello", filled.edit.texts.single().text)
        assertTrue(filled.edit.texts.single().id.isNotEmpty())
        assertEquals(song.copy(projectId = 0), filled.edit.music)
        assertEquals(0.25f, filled.edit.videoVolume)
    }

    @Test
    fun oneVideoIsUsedAgainFromWhereItLeftOff() {
        val clips = Templates.fill(Templates.recipe(edit), footage(8_500), ids).edit.clips
        assertEquals(listOf(0L to 3_000L, 3_000L to 7_000L, 7_000L to 8_000L), clips.map { it.trimStartMs to it.trimEndMs })
    }

    @Test
    fun whenAVideoRunsOutItsEndIsUsed() {
        val recipe = Recipe(listOf(Slot(3_000, 1f), Slot(3_000, 1f)), emptyList(), null)
        val filled = Templates.fill(recipe, footage(4_000), ids)
        assertEquals(listOf(0L to 3_000L, 1_000L to 4_000L), filled.edit.clips.map { it.trimStartMs to it.trimEndMs })
        assertFalse(filled.shortened)
    }

    @Test
    fun aShortVideoIsUsedWholeAndSaidSo() {
        val filled = Templates.fill(Templates.recipe(edit), footage(1_200, 20_000, 20_000), ids)
        assertTrue(filled.shortened)
        assertEquals(0L to 1_200L, filled.edit.clips.first().let { it.trimStartMs to it.trimEndMs })
    }

    @Test
    fun roundingIsNotCalledShort() {
        // 5000 ms at 3x is seen for 1667 ms, which asks for 5001 ms back.
        val source = Edit(listOf(Clip("a", 1, 0, "content://v/1", 5_000, 0, 5_000, speed = 3f)))
        val filled = Templates.fill(Templates.recipe(source), footage(5_000), ids)
        assertFalse(filled.shortened)
        assertEquals(5_000, filled.edit.clips.single().trimEndMs)
    }

    @Test
    fun spareVideosAreLeftOut() {
        val recipe = Recipe(listOf(Slot(1_000, 1f)), emptyList(), null)
        val filled = Templates.fill(recipe, footage(5_000, 5_000), ids)
        assertEquals(listOf("content://new/0"), filled.edit.clips.map { it.uri })
        assertNull(filled.edit.music)
    }

    @Test
    fun aSavedRecipeReadsBackTheSame() {
        val recipe = Templates.recipe(edit)
        assertEquals(recipe, TemplateJson.read(TemplateJson.write(recipe)))
        val silent = recipe.copy(music = null, titles = emptyList())
        assertEquals(silent, TemplateJson.read(TemplateJson.write(silent)))
    }

    @Test
    fun aDamagedRecipeIsRefused() {
        assertNull(TemplateJson.read(""))
        assertNull(TemplateJson.read("{}"))
        assertNull(TemplateJson.read("""{"slots":[],"titles":[],"videoVolume":1}"""))
        val unknownLook = TemplateJson.write(Templates.recipe(edit)).replace("NEON", "SPARKLE")
        assertNull(TemplateJson.read(unknownLook))
    }
}
