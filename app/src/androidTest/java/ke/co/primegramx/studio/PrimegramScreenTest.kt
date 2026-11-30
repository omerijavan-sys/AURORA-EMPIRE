package ke.co.primegramx.studio

import android.graphics.Bitmap
import android.net.Uri
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.exoplayer.ExoPlayer
import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.data.StudioDatabase
import ke.co.primegramx.studio.data.TemplateRepository
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.primegram.PrimegramMusic
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Footage
import ke.co.primegramx.studio.ui.music.PrimegramLibrary
import ke.co.primegramx.studio.ui.music.PrimegramViewModel
import ke.co.primegramx.studio.ui.theme.StudioTheme
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URL
import kotlin.concurrent.thread

/** Primegram's songs on a real phone, with this test standing in for Primegram, and templates in a real database. */
@RunWith(AndroidJUnit4::class)
class PrimegramScreenTest {
    @get:Rule
    val rule = createComposeRule()

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val folder = File(context.cacheDir, "primegram-test")
    private val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
    private val address = "http://127.0.0.1:${socket.localPort}"

    private val song: ByteArray = instrumentation.context.assets.open("beat120.m4a").use { it.readBytes() }

    init {
        folder.deleteRecursively()
        thread(isDaemon = true) {
            while (!socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                thread(isDaemon = true) { runCatching { client.use(::answer) } }
            }
        }
    }

    private fun answer(client: java.net.Socket) {
        val input = client.getInputStream()
        fun line(): String {
            val text = StringBuilder()
            while (true) {
                val c = input.read()
                if (c < 0 || c == '\n'.code) return text.toString().trimEnd('\r')
                text.append(c.toChar())
            }
        }
        val first = line()
        val headers = generateSequence { line().ifEmpty { null } }.toList()
        var left = headers.firstOrNull { it.startsWith("Content-Length", true) }?.substringAfter(':')?.trim()?.toInt() ?: 0
        while (left > 0 && input.read() >= 0) left--
        val body = when {
            "studio_tracks" in first -> """[
                {"id":"one","title":"Morning in Nakuru","artist":"Example artist","audio_url":"$address/one.m4a","duration":20,"uploader":"example"},
                {"id":"two","title":"Second song","artist":null,"audio_url":"$address/two.m4a","duration":185,"uploader":"someone"}
            ]""".toByteArray()
            ".m4a" in first -> song
            else -> ByteArray(0)
        }
        client.getOutputStream().apply {
            write("HTTP/1.1 200 OK\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
            write(body)
            flush()
        }
    }

    @After
    fun stop() {
        socket.close()
        folder.deleteRecursively()
    }

    private val music = PrimegramMusic(folder, server = address, allowed = { it.host == "127.0.0.1" }, spare = 0)

    @Test
    fun aSharedSongIsListedFetchedAndReadable() {
        lateinit var library: PrimegramViewModel
        rule.runOnUiThread {
            library = PrimegramViewModel(music, { ExoPlayer.Builder(context).build() }, MainScope())
        }
        rule.setContent {
            StudioTheme {
                val state by library.state.collectAsStateWithLifecycle()
                PrimegramLibrary(state, library, {})
            }
        }
        rule.waitUntil(20_000) { library.state.value.answered }
        rule.onNodeWithText("Morning in Nakuru").assertExists()
        rule.onNodeWithText("Shared by @someone").assertExists()
        rule.onNodeWithText("Second song").assertExists()
        // A picture of the list, for the walk-through to collect.
        val picture = rule.onRoot().captureToImage().asAndroidBitmap()
        File(context.filesDir, "library.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }

        rule.onNodeWithContentDescription("Listen to Second song").performClick()
        rule.onNodeWithContentDescription("Stop Second song").assertExists()
        rule.onNodeWithContentDescription("Stop Second song").performClick()

        rule.onAllNodesWithText("Use")[0].performClick()
        rule.waitUntil(20_000) { library.state.value.chosen != null }
        val chosen = library.state.value.chosen!!
        assertEquals("Morning in Nakuru · Example artist", chosen.track.label)
        val read = runBlocking { MediaAccess(context).song(Uri.fromFile(chosen.file)) }
        assertNotNull(read)
        assertTrue("the song's length was read", read!!.durationMs > 1_000)
        rule.runOnUiThread { library.close() }
    }

    /** Only reports: whether the real Primegram can be reached depends on the network the phone is on. */
    @Test
    fun saysWhetherTheRealPrimegramAnswers() {
        val connection = runCatching {
            val open = URL(PrimegramMusic.SERVER).openConnection()
            open.connectTimeout = 20_000
            open.readTimeout = 20_000
            (open as java.net.HttpURLConnection).responseCode
        }
        connection.exceptionOrNull()?.let { Log.i("PrimegramReach", "connection failed", it) }
        val songs = runCatching { runBlocking { PrimegramMusic(folder).songs("", 0) } }
            .getOrElse { Log.i("PrimegramReach", "songs failed", it); "threw ${it.javaClass.name}" }
        Log.i("PrimegramReach", "connection: ${connection.fold({ "HTTP $it" }, { it.toString() })}; songs: $songs")
    }

    @Test
    fun aTemplateSavedFromAProjectMakesAnother() = runBlocking {
        val database = Room.inMemoryDatabaseBuilder(context, StudioDatabase::class.java).build()
        try {
            val projects = ProjectRepository(database.projects(), File(context.cacheDir, "template-pictures"))
            val templates = TemplateRepository(database.templates(), projects)
            val first = projects.create("Holiday", AspectRatio.SQUARE, null)
            val edit = Edit(
                clips = listOf(
                    Clip("a", first, 0, "content://v/1", 10_000, 0, 2_000),
                    Clip("b", first, 1, "content://v/2", 10_000, 0, 3_000),
                ),
                music = Music(first, "file:///songs/one.m4a", "One", 20_000, 0, 20_000),
                videoVolume = 0.5f,
            )
            projects.save(first, edit) { _, _ -> false }
            val template = templates.saveFrom(first, "Holiday")!!
            assertEquals(2, template.slots)
            assertEquals(5_000, template.durationMs)

            // The template keeps hold of its song when the project it came from is deleted.
            projects.delete(first)
            assertEquals(setOf("file:///songs/one.m4a"), projects.usedUris())

            val made = templates.make(template.id, listOf(Footage("content://v/9", 60_000))) { _, _ -> false }!!
            val project = projects.find(made.projectId)!!
            assertEquals(AspectRatio.SQUARE, project.aspect)
            assertEquals(5_000, project.durationMs)
            val contents = projects.contents(made.projectId)
            assertEquals(listOf("content://v/9", "content://v/9"), contents.clips.map { it.uri })
            assertEquals("One", contents.music?.title)
            assertEquals(0.5f, contents.videoVolume)

            templates.delete(template.id)
            projects.delete(made.projectId)
            assertTrue(projects.usedUris().isEmpty())
        } finally {
            database.close()
        }
    }
}
