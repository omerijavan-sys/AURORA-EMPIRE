package ke.co.primegramx.studio

import ke.co.primegramx.studio.primegram.PrimegramMusic
import ke.co.primegramx.studio.songs.Download
import ke.co.primegramx.studio.songs.Page
import ke.co.primegramx.studio.songs.StudioTrack
import kotlinx.coroutines.runBlocking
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
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URI

class PrimegramMusicTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val server = Server()
    private val folder: File by lazy { File(temporary.root, "primegram") }

    private fun music(largest: Long = 1_000) = PrimegramMusic(
        folder = folder,
        server = server.address,
        allowed = { it.host == "127.0.0.1" },
        largest = largest,
        spare = 0,
    )

    private fun track(path: String = "/songs/one.mp3", id: String = "11111111-1111-1111-1111-111111111111") =
        StudioTrack(id, "One", "Kip", server.address + path, 61, "java")

    @After
    fun stop() = server.stop()

    @Test
    fun onlyPrimegramsOwnPlacesAreFetchedFrom() {
        fun ok(address: String) = PrimegramMusic.fromPrimegram(URI(address))
        assertTrue(ok("https://pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev/music/a.mp3"))
        assertTrue(ok("https://nrtvvddlnreqskzqksss.supabase.co/storage/v1/object/public/music/a.mp3"))
        assertFalse(ok("http://pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev/a.mp3"))
        assertFalse(ok("https://pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev.example.com/a.mp3"))
        assertFalse(ok("https://pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev@example.com/a.mp3"))
        assertFalse(ok("https://pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev:8443/a.mp3"))
        assertFalse(ok("https://nrtvvddlnreqskzqksss.supabase.co/rest/v1/profiles"))
        assertFalse(ok("https://example.com/a.mp3"))
        assertFalse(ok("file:///etc/hosts"))
    }

    @Test
    fun theListIsAskedForAndRead() = runBlocking {
        server.answer = {
            Server.Answer(
                200,
                """[
                  {"id":"a","title":"One","artist":"Kip","audio_url":"${server.address}/a.mp3","duration":61,"plays":2,"uploader":"java"},
                  {"id":"b","title":"Two","artist":null,"audio_url":"${server.address}/b b.m4a","duration":null,"plays":0,"uploader":null},
                  {"id":"c","title":"Elsewhere","artist":"","audio_url":"https://example.com/c.mp3","duration":5,"plays":0,"uploader":"x"}
                ]""".toByteArray(),
            )
        }
        val page = music().songs("  kip ", 30) as Page.Songs
        assertEquals(listOf("a", "b"), page.tracks.map { it.id })
        assertEquals("One · Kip", page.tracks[0].label)
        assertEquals(StudioTrack("b", "Two", null, "${server.address}/b b.m4a", null, null), page.tracks[1])
        assertNull(page.next)
        val asked = server.asked.single()
        assertEquals("POST /rest/v1/rpc/studio_tracks HTTP/1.1", asked.line)
        assertTrue(asked.headers.any { it.startsWith("apikey: sb_publishable_") })
        assertFalse(asked.headers.any { it.startsWith("Authorization", true) })
        assertTrue(asked.body, asked.body.contains("\"p_search\":\"kip\"") && asked.body.contains("\"p_offset\":30"))
    }

    @Test
    fun aFullPageMeansThereMayBeMore() = runBlocking {
        val rows = (1..PrimegramMusic.PAGE).joinToString(",", "[", "]") {
            """{"id":"$it","title":"S$it","audio_url":"${server.address}/$it.mp3"}"""
        }
        server.answer = { Server.Answer(200, rows.toByteArray()) }
        assertEquals(PrimegramMusic.PAGE, (music().songs("", 0) as Page.Songs).next)
    }

    @Test
    fun problemsAreToldApart() = runBlocking {
        server.answer = { Server.Answer(404, "{}".toByteArray()) }
        assertEquals(Page.Unavailable, music().songs("", 0))
        server.answer = { Server.Answer(200, "<html>".toByteArray()) }
        assertEquals(Page.Unavailable, music().songs("", 0))
        // A port with nothing listening. Stopping the stand-in server is not enough: for a moment it
        // can still answer.
        val nobody = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
        val alone = PrimegramMusic(folder, server = "http://127.0.0.1:$nobody", spare = 0)
        assertEquals(Page.Offline, alone.songs("", 0))
        // A phone that refuses every connection is told apart, because only a restart ends it.
        val shut = PrimegramMusic(
            folder, server = "http://127.0.0.1:$nobody", allowed = { it.host == "127.0.0.1" },
            spare = 0, barred = { true },
        )
        assertEquals(Page.Barred, shut.songs("", 0))
        assertEquals(Download.Barred, shut.fetch(track().copy(audioUrl = "http://127.0.0.1:$nobody/a.mp3")))
    }

    @Test
    fun aSongIsFetchedOnceAndKept() = runBlocking {
        val sound = ByteArray(700) { it.toByte() }
        server.answer = { Server.Answer(200, sound) }
        val client = music()
        val progress = mutableListOf<Float>()
        val first = client.fetch(track()) { progress += it } as Download.Ready
        assertArrayEquals(sound, first.file.readBytes())
        assertEquals("mp3", first.file.extension)
        assertEquals(folder, first.file.parentFile)
        assertEquals(1f, progress.last())
        assertEquals(first, client.fetch(track()))
        assertEquals(1, server.asked.size)
        assertEquals(listOf(first.file.name), folder.list()?.toList())
    }

    @Test
    fun nothingHalfFetchedIsLeftBehind() = runBlocking {
        server.answer = { Server.Answer(200, ByteArray(2_000)) }
        assertEquals(Download.TooBig, music().fetch(track()))
        // The connection drops before the song is whole.
        server.answer = { Server.Answer(200, ByteArray(100), claimed = 500) }
        assertEquals(Download.Offline, music().fetch(track()))
        server.answer = { Server.Answer(200, ByteArray(0)) }
        assertEquals(Download.Offline, music().fetch(track()))
        server.answer = { Server.Answer(404, "gone".toByteArray()) }
        assertEquals(Download.Unavailable, music().fetch(track()))
        assertEquals(emptyList<String>(), folder.list().orEmpty().toList())
    }

    @Test
    fun beingSentElsewhereIsRefused() = runBlocking {
        server.answer = { Server.Answer(302, ByteArray(0), extra = "Location: ${server.address}/other.mp3\r\n") }
        assertEquals(Download.Unavailable, music().fetch(track()))
        assertEquals(1, server.asked.size)
        assertEquals(Download.Unavailable, music().fetch(track().copy(audioUrl = "https://example.com/a.mp3")))
        assertEquals(1, server.asked.size)
    }

    @Test
    fun aSongsIdCannotChooseWhereItIsSaved() = runBlocking {
        server.answer = { Server.Answer(200, ByteArray(10)) }
        val got = music().fetch(track("/x.%2F..%2Fevil", id = "../../escape")) as Download.Ready
        assertEquals(folder, got.file.parentFile)
        assertFalse(got.file.name.contains(".."))
        assertEquals("mp3", got.file.extension)
    }

    @Test
    fun songsNothingUsesAreDeleted() = runBlocking {
        server.answer = { Server.Answer(200, ByteArray(10)) }
        val client = music()
        val used = (client.fetch(track("/a.mp3", "a")) as Download.Ready).file
        val unused = (client.fetch(track("/b.mp3", "b")) as Download.Ready).file
        val address = { file: File -> file.path }
        // Just fetched, so neither is touched yet.
        client.keepOnly(emptySet(), address)
        assertTrue(used.exists() && unused.exists())
        client.settle(used)
        client.settle(unused)
        client.keepOnly(setOf(used.path), address)
        assertTrue(used.exists())
        assertFalse(unused.exists())
    }

    @Test
    fun theUseIsCounted() = runBlocking {
        server.answer = { Server.Answer(204, ByteArray(0)) }
        music().used(track())
        val asked = server.asked.single()
        assertEquals("POST /rest/v1/rpc/music_play HTTP/1.1", asked.line)
        assertEquals("""{"_id":"11111111-1111-1111-1111-111111111111"}""", asked.body)
    }
}
