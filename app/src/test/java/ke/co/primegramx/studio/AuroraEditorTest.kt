package ke.co.primegramx.studio

import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.primegram.AuroraAnswer
import ke.co.primegramx.studio.primegram.AuroraEditor
import ke.co.primegramx.studio.primegram.PrimegramServer
import ke.co.primegramx.studio.timeline.AuroraEdit
import ke.co.primegramx.studio.timeline.AuroraOp
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Place
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AuroraEditorTest {
    private val server = Server()
    private val editor = AuroraEditor(PrimegramServer(server.address) { false })

    private val edit = Edit(
        clips = listOf(
            Clip("secret-a", 7, 0, "content://media/private/holiday.mp4", 10_000, 0, 4_000),
            Clip("secret-b", 7, 1, "content://media/private/dog.mp4", 8_000, 2_000, 8_000, speed = 2f),
        ),
        texts = listOf(TextItem("secret-t", 7, TextKind.TITLE, "Hello", 500, 2_500)),
        music = Music(7, "file:///data/song.mp3", "Chora · Kip", 60_000, 0, 60_000, volume = 0.5f),
    )
    private val brief = AuroraEdit.brief(edit)

    private fun reply(status: Int, body: String) {
        server.answer = { Server.Answer(status, body.toByteArray()) }
    }

    private fun ask() = runBlocking { editor.ask("my-key", "  Make it punchy  ", brief, "9:16", 104.2f) }

    @After
    fun stop() = server.stop()

    @Test
    fun sendsTheWordsAndAnOutlineButNothingFromThePhone() {
        reply(200, """{"reply":"Done.","operations":[]}""")
        assertEquals(AuroraAnswer.Plan("Done.", emptyList()), ask())
        val request = server.asked.single()
        assertTrue(request.line.startsWith("POST /functions/v1/studio-aurora-edit "))
        for (private in listOf("content:", "file:", "secret", "holiday", "projectId")) assertFalse(private, private in request.body)
        val sent = JSONObject(request.body)
        assertEquals("my-key", sent.getString("token"))
        assertEquals("Make it punchy", sent.getString("request"))
        val project = sent.getJSONObject("project")
        assertEquals("9:16", project.getString("aspect"))
        val second = project.getJSONArray("clips").getJSONObject(1)
        assertEquals("c2", second.getString("id"))
        assertEquals(4.0, second.getDouble("from"), 0.0)
        assertEquals(7.0, second.getDouble("to"), 0.0)
        assertEquals(2.0, second.getDouble("speed"), 0.0)
        assertEquals(8.0, second.getDouble("sourceSeconds"), 0.0)
        val text = project.getJSONArray("texts").getJSONObject(0)
        assertEquals("t1", text.getString("id"))
        assertEquals(0.5, text.getDouble("from"), 0.0)
        assertEquals("Chora · Kip", project.getJSONObject("music").getString("title"))
        assertEquals(104.2, project.getJSONObject("music").getDouble("bpm"), 0.01)
    }

    @Test
    fun saysWhenThereIsNoSong() {
        val quiet = AuroraEditor.describe(AuroraEdit.brief(edit.copy(music = null)), "1:1", null)
        assertTrue(quiet.isNull("music"))
    }

    @Test
    fun readsEveryKindOfChange() {
        reply(
            200,
            """{"reply":" Here you go. ","operations":[
              {"do":"cut","from":1.25,"to":2},{"do":"remove","clip":"c1"},{"do":"speed","clip":"c2","speed":0.5},
              {"do":"order","clips":["c2","c1"]},{"do":"cutToBeat"},
              {"do":"title","text":"Kisumu","from":0,"to":3,"position":"top","style":"NEON","motion":"POP","color":"#FFCC00"},
              {"do":"removeText","text":"t1"},{"do":"videoVolume","volume":0.2},{"do":"music","fadeOut":2},
              {"do":"explode"},{"do":"cut","from":"1"},{"do":"title","from":0,"to":1},7]}""",
        )
        val plan = ask() as AuroraAnswer.Plan
        assertEquals("Here you go.", plan.reply)
        assertEquals(
            listOf(
                AuroraOp.Cut(1_250, 2_000),
                AuroraOp.Remove("c1"),
                AuroraOp.Speed("c2", 0.5f),
                AuroraOp.Order(listOf("c2", "c1")),
                AuroraOp.CutToBeat,
                AuroraOp.Title("Kisumu", 0, 3_000, Place.TOP, TextLook.NEON, TextMotion.POP, 0xFFFFCC00.toInt()),
                AuroraOp.RemoveText("t1"),
                AuroraOp.VideoVolume(0.2f),
                AuroraOp.SongSound(fadeOutMs = 2_000),
            ),
            plan.ops,
        )
    }

    @Test
    fun passesOnWhyTheServerWillNot() {
        reply(401, """{"error":"Sign in with Primegram again."}""")
        assertEquals(AuroraAnswer.SignedOut, ask())
        reply(429, """{"error":"You've used today's Aurora edits. They come back tomorrow."}""")
        assertEquals(AuroraAnswer.Refused("You've used today's Aurora edits. They come back tomorrow."), ask())
        reply(404, "not found")
        assertEquals(AuroraAnswer.Unavailable, ask())
        reply(429, "slow down")
        assertEquals(AuroraAnswer.Unavailable, ask())
        reply(200, "<html>")
        assertEquals(AuroraAnswer.Unavailable, ask())
        reply(200, """{"reply":"no list"}""")
        assertEquals(AuroraAnswer.Unavailable, ask())
    }

    @Test
    fun saysWhenItCannotBeReached() = runBlocking {
        val nobody = java.net.ServerSocket(0).use { it.localPort }
        val away = AuroraEditor(PrimegramServer("http://127.0.0.1:$nobody") { false })
        assertEquals(AuroraAnswer.Offline, away.ask("k", "x", brief, "9:16", null))
        val shut = AuroraEditor(PrimegramServer("http://127.0.0.1:$nobody") { true })
        assertEquals(AuroraAnswer.Barred, shut.ask("k", "x", brief, "9:16", null))
    }
}
