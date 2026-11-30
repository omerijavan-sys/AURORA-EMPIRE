package ke.co.primegramx.studio

import ke.co.primegramx.studio.songs.CommonsMusic
import ke.co.primegramx.studio.songs.Download
import ke.co.primegramx.studio.songs.Page
import ke.co.primegramx.studio.songs.StudioTrack
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.URI
import java.net.URLDecoder

class CommonsMusicTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val server = Server()
    private val folder: File by lazy { File(temporary.root, "free") }

    private fun commons() = CommonsMusic(
        folder = folder,
        address = "${server.address}/w/api.php",
        allowed = { it.host == "127.0.0.1" },
        largest = 1_000_000,
        spare = 0,
    )

    @After
    fun stop() = server.stop()

    /** One file as Commons describes it. */
    private fun file(
        id: Int,
        licence: String? = "CC BY 4.0",
        maker: String? = "<a href=\"//commons.wikimedia.org/wiki/User:Kip\" title=\"User:Kip\">Kip</a>",
        mime: String = "application/ogg",
        seconds: Double? = 61.4,
        size: Long = 5_000,
        address: String = "${server.address}/a/$id.ogg",
        title: String? = "Song $id",
        more: Map<String, String> = emptyMap(),
    ): JSONObject {
        val about = JSONObject()
        fun say(key: String, value: String?) {
            if (value != null) about.put(key, JSONObject().put("value", value))
        }
        say("LicenseShortName", licence)
        say("Artist", maker)
        say("ObjectName", title)
        more.forEach { (key, value) -> say(key, value) }
        val info = JSONObject().put("url", address).put("mime", mime).put("size", size).put("extmetadata", about)
        if (seconds != null) info.put("duration", seconds)
        return JSONObject().put("pageid", id).put("index", id).put("title", "File:Own_name $id.ogg")
            .put("imageinfo", JSONArray().put(info))
    }

    private fun reply(vararg files: JSONObject, next: Int? = null): Server.Answer {
        val answer = JSONObject().put("batchcomplete", true)
        if (files.isNotEmpty()) {
            val pages = JSONArray()
            files.forEach { pages.put(it) }
            answer.put("query", JSONObject().put("pages", pages))
        }
        if (next != null) answer.put("continue", JSONObject().put("gsroffset", next).put("continue", "gsroffset||"))
        return Server.Answer(200, answer.toString().toByteArray())
    }

    private fun asked(index: Int = 0): Map<String, String> = server.asked[index].line
        .substringAfter('?').substringBefore(' ').split('&')
        .associate { it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8") }

    private fun tracks(vararg files: JSONObject): List<StudioTrack> = runBlocking {
        server.answer = { reply(*files) }
        (commons().songs("piano", 0) as Page.Songs).tracks
    }

    @Test
    fun onlyLicencesThatLetASongGoInAVideoAreTaken() {
        val nothing = CommonsMusic.Terms.NOTHING
        val name = CommonsMusic.Terms.NAME_THE_MAKER
        assertEquals(nothing, CommonsMusic.terms("CC0"))
        assertEquals(nothing, CommonsMusic.terms("CC0 1.0"))
        assertEquals(nothing, CommonsMusic.terms("Public domain"))
        assertEquals(name, CommonsMusic.terms("CC BY 4.0"))
        assertEquals(name, CommonsMusic.terms("CC BY 2.5"))
        assertEquals(name, CommonsMusic.terms("CC BY 3.0 de"))
        listOf(
            "CC BY-SA 4.0", "CC BY-NC 3.0", "CC BY-ND 2.0", "CC BY-NC-SA 4.0", "CC SA 1.0", "GFDL", "GPL",
            "Copyrighted free use", "Attribution", "CC BY", "No restrictions", "",
        ).forEach { assertNull(it, CommonsMusic.terms(it)) }
    }

    @Test
    fun onlyWikimediasFilesAreFetchedFrom() {
        fun ok(address: String) = CommonsMusic.fromWikimedia(URI(address))
        assertTrue(ok("https://upload.wikimedia.org/wikipedia/commons/a/ab/One.ogg"))
        assertFalse(ok("http://upload.wikimedia.org/wikipedia/commons/a/ab/One.ogg"))
        assertFalse(ok("https://upload.wikimedia.org.example.com/One.ogg"))
        assertFalse(ok("https://upload.wikimedia.org@example.com/One.ogg"))
        assertFalse(ok("https://upload.wikimedia.org:8443/One.ogg"))
        assertFalse(ok("https://commons.wikimedia.org/wiki/File:One.ogg"))
        assertFalse(ok("file:///etc/hosts"))
    }

    @Test
    fun theSearchAsksCommonsForSoundsAndSaysWhoIsAsking() = runBlocking {
        server.answer = { reply(file(1)) }
        commons().songs("  piano:  \"calm\" -x insource:y ", 0)
        assertTrue(server.asked[0].line.startsWith("GET /w/api.php?"))
        assertEquals("piano calm x insource y filetype:audio filesize:>300", asked()["gsrsearch"])
        assertEquals("6", asked()["gsrnamespace"])
        assertEquals("0", asked()["gsroffset"])
        assertTrue(server.asked[0].headers.any { it.startsWith("User-Agent: AuroraStudio/") && "@" in it })
        commons().songs("", 60)
        assertEquals("instrumental filetype:audio filesize:>300", asked(1)["gsrsearch"])
        assertEquals("60", asked(1)["gsroffset"])
    }

    @Test
    fun aSongIsReadWithItsCredit() {
        val track = tracks(file(7, maker = "<p>Kip &amp; the&#160;<b>Band</b></p>", title = "Morning &quot;One&quot;")).single()
        assertEquals("commons-7", track.id)
        assertEquals("Morning \"One\"", track.title)
        assertEquals("Kip & the Band", track.artist)
        assertEquals(61, track.seconds)
        assertEquals("CC BY 4.0", track.licence)
        assertEquals("Music: “Morning \"One\"” by Kip & the Band (CC BY 4.0)", track.credit)
        assertNull(track.sharedBy)
    }

    @Test
    fun theMakersOwnWordingIsUsedWhenTheyAsk() {
        val track = tracks(file(1, more = mapOf("Attribution" to "Kip of Eldoret"))).single()
        assertEquals("Kip of Eldoret", track.artist)
    }

    @Test
    fun aSongWithNoConditionsNeedsNoCreditAndNoMaker() {
        val unknown = "<span class=\"x\">Unknown author</span><span style=\"display: none;\">Unknown author</span>"
        val track = tracks(file(1, licence = "CC0", maker = unknown, title = null)).single()
        assertNull(track.credit)
        assertNull(track.artist)
        assertEquals("Own name 1", track.title)
        assertEquals("Own name 1", track.label)
    }

    @Test
    fun songsThatCannotBeUsedAreLeftOut() {
        val found = tracks(
            file(1),
            file(2, licence = "CC BY-SA 4.0"),
            file(3, licence = null),
            // Asks for its maker to be named, and nobody says who that is.
            file(4, maker = null),
            file(5, maker = "Unknown artist"),
            file(6, mime = "audio/midi"),
            file(7, seconds = 4.0),
            file(8, seconds = null),
            file(9, size = 2_000_000),
            file(10, address = "https://example.com/10.ogg"),
            file(11, more = mapOf("Restrictions" to "trademarked")),
            file(12, more = mapOf("NonFree" to "true")),
            JSONObject().put("pageid", 13).put("index", 13).put("title", "File:Bare.ogg"),
            file(14, licence = "Public domain", maker = null),
        )
        assertEquals(listOf("commons-1", "commons-14"), found.map { it.id })
    }

    @Test
    fun songsComeInTheSearchsOrderAndTrackingWordsAreDropped() {
        val found = tracks(
            file(3),
            file(1, address = "${server.address}/a/1.ogg?utm_source=commons.wikimedia.org"),
        )
        assertEquals(listOf("commons-1", "commons-3"), found.map { it.id })
        assertEquals("${server.address}/a/1.ogg", found[0].audioUrl)
    }

    @Test
    fun aBatchWithNothingUsableIsPassedOver() = runBlocking {
        server.answer = { request ->
            if ("gsroffset=0" in request.line) reply(file(1, licence = "GFDL"), next = 30) else reply(file(2), next = 60)
        }
        val page = commons().songs("piano", 0) as Page.Songs
        assertEquals(listOf("commons-2"), page.tracks.map { it.id })
        assertEquals(60, page.next)
        assertEquals(2, server.asked.size)
    }

    @Test
    fun itGivesUpLookingAfterAFewBatches() = runBlocking {
        server.answer = { request ->
            val from = request.line.substringAfter("gsroffset=").substringBefore('&').toInt()
            reply(file(from + 1, licence = "GFDL"), next = from + 30)
        }
        val page = commons().songs("piano", 0) as Page.Songs
        assertEquals(emptyList<StudioTrack>(), page.tracks)
        assertEquals(90, page.next)
        assertEquals(3, server.asked.size)
    }

    @Test
    fun nothingFoundIsAnEmptyList() = runBlocking {
        server.answer = { reply() }
        assertEquals(Page.Songs(emptyList(), null), commons().songs("zzzz", 0))
    }

    @Test
    fun problemsAreToldApart() = runBlocking {
        server.answer = { Server.Answer(429, "slow down".toByteArray()) }
        assertEquals(Page.Unavailable, commons().songs("", 0))
        server.answer = { Server.Answer(200, "<html>".toByteArray()) }
        assertEquals(Page.Unavailable, commons().songs("", 0))
        server.answer = { Server.Answer(200, """{"error":{"code":"x"}}""".toByteArray()) }
        assertEquals(Page.Unavailable, commons().songs("", 0))
        server.stop()
        val shut = CommonsMusic(folder, address = "http://127.0.0.1:1/w/api.php", spare = 0, barred = { true })
        assertEquals(Page.Barred, shut.songs("", 0))
    }

    @Test
    fun aSongIsFetchedWithStudiosName() = runBlocking {
        val sound = ByteArray(500) { it.toByte() }
        val track = tracks(file(1)).single()
        server.answer = { Server.Answer(200, sound) }
        val got = commons().fetch(track) as Download.Ready
        assertArrayEquals(sound, got.file.readBytes())
        assertEquals("ogg", got.file.extension)
        assertTrue(got.file.name.startsWith("commons-1-"))
        assertTrue(server.asked.last().headers.any { it.startsWith("User-Agent: AuroraStudio/") })
        assertEquals(Download.Unavailable, commons().fetch(track.copy(audioUrl = "https://example.com/a.ogg")))
    }
}
