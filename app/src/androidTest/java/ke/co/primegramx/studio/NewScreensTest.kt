package ke.co.primegramx.studio

import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.primegram.AuroraEditor
import ke.co.primegramx.studio.primegram.PrimegramAccount
import ke.co.primegramx.studio.primegram.PrimegramServer
import ke.co.primegramx.studio.primegram.SignIn
import ke.co.primegramx.studio.songs.CommonsMusic
import ke.co.primegramx.studio.songs.MadeSongs
import ke.co.primegramx.studio.timeline.AuroraEdit
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.ui.aurora.AuroraPanel
import ke.co.primegramx.studio.ui.aurora.AuroraViewModel
import ke.co.primegramx.studio.ui.music.ShelfWords
import ke.co.primegramx.studio.ui.music.SongLibrary
import ke.co.primegramx.studio.ui.music.SongMaker
import ke.co.primegramx.studio.ui.music.SongMakerViewModel
import ke.co.primegramx.studio.ui.music.SongsViewModel
import ke.co.primegramx.studio.ui.theme.Brand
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

/**
 * Free songs, the song maker and AI edit on a real phone, with this test standing in for the servers.
 * Each takes a picture of itself for the walk-through to collect.
 */
@RunWith(AndroidJUnit4::class)
class NewScreensTest {
    @get:Rule
    val rule = createComposeRule()

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val folder = File(context.cacheDir, "new-screens-test").apply { deleteRecursively() }
    private val song: ByteArray = instrumentation.context.assets.open("beat120.m4a").use { it.readBytes() }

    private val server: FakeServer = FakeServer { request ->
        when {
            "api.php" in request -> freeSongs().toByteArray()
            ".m4a" in request -> song
            "connect_exchange" in request -> """{"profile":{"display_name":"Example Person","username":"example",
                "is_verified":false},"token":"test-key","expires_at":"2035-01-01T00:00:00+00:00"}""".toByteArray()
            "studio-aurora-edit" in request -> """{"reply":"I slowed the first clip down and added your title.",
                "operations":[{"do":"speed","clip":"c1","speed":0.5},
                {"do":"title","text":"Weekend in Nakuru","from":0,"to":3,"position":"top"}]}""".toByteArray()
            else -> "{}".toByteArray()
        }
    }

    private fun freeSongs(): String {
        fun file(id: Int, title: String, licence: String, maker: String) = """{"pageid":$id,"index":$id,
            "title":"File:$title.m4a","imageinfo":[{"url":"${server.address}/$id.m4a","mime":"audio/mpeg",
            "size":${song.size},"duration":${60 + id * 37},"extmetadata":{"LicenseShortName":{"value":"$licence"},
            "ObjectName":{"value":"$title"},"Artist":{"value":"$maker"}}}]}"""
        return """{"query":{"pages":[
            ${file(1, "Example morning piano", "CC BY 4.0", "Example player")},
            ${file(2, "Example drum loop", "CC0", "Another player")}]}}"""
    }

    @After
    fun stop() {
        server.stop()
        folder.deleteRecursively()
    }

    private fun picture(name: String) {
        val taken = rule.onRoot().captureToImage().asAndroidBitmap()
        File(context.filesDir, "$name.png").outputStream().use { taken.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun readable(file: File) = runBlocking { MediaAccess(context).song(Uri.fromFile(file)) }

    @Test
    fun aFreeSongIsListedAndFetchedWithItsCredit() {
        val commons = CommonsMusic(
            File(folder, "free"), address = "${server.address}/w/api.php",
            allowed = { it.host == "127.0.0.1" }, spare = 0,
        )
        lateinit var library: SongsViewModel
        rule.runOnUiThread {
            library = SongsViewModel(commons, ShelfWords.FREE, { ExoPlayer.Builder(context).build() }, MainScope())
        }
        rule.setContent {
            StudioTheme {
                val state by library.state.collectAsStateWithLifecycle()
                SongLibrary(state, library, {})
            }
        }
        rule.waitUntil(20_000) { library.state.value.answered }
        rule.onNodeWithText("CC BY 4.0 · credit added for you").assertExists()
        rule.onNodeWithText("CC0 · free to use").assertExists()
        picture("free")
        rule.onAllNodesWithText("Use")[0].performClick()
        rule.waitUntil(20_000) { library.state.value.chosen != null }
        val chosen = library.state.value.chosen!!
        assertEquals("Music: “Example morning piano” by Example player (CC BY 4.0)", chosen.track.credit)
        assertNotNull(readable(chosen.file))
        rule.runOnUiThread { library.close() }
    }

    @Test
    fun aurorasSongIsMadeAndReadable() {
        lateinit var maker: SongMakerViewModel
        rule.runOnUiThread {
            maker = SongMakerViewModel(MadeSongs(File(folder, "made"), spare = 0), { ExoPlayer.Builder(context).build() }, { 4821 })
        }
        rule.setContent {
            StudioTheme {
                val state by maker.state.collectAsStateWithLifecycle()
                SongMaker(state, maker, 12_000, {})
            }
        }
        rule.onNodeWithText("Gospel").performScrollTo().performClick()
        picture("maker")
        val began = System.currentTimeMillis()
        rule.onNodeWithText("Use this song").performScrollTo().performClick()
        rule.waitUntil(90_000) { maker.state.value.chosen != null }
        android.util.Log.i("SongMaker", "12 s of music took ${System.currentTimeMillis() - began} ms")
        val chosen = maker.state.value.chosen!!
        assertEquals("Gospel idea 4821 · Aurora", chosen.label)
        val read = readable(chosen.file)
        assertNotNull(read)
        assertTrue("about 12 seconds long", read!!.durationMs in 11_900..12_100)
        rule.runOnUiThread { maker.close() }
    }

    @Test
    fun auroraEditsTheTimelineAfterSigningIn() {
        val primegram = PrimegramServer(server.address)
        val account = PrimegramAccount(File(folder.apply { mkdirs() }, "account.json"), primegram)
        val state = Uri.parse(account.begin()).getQueryParameter("state")
        val signed = runBlocking { account.finish("aurorastudio://signin?code=test-code&state=$state") }
        assertTrue("$signed", signed is SignIn.Done)

        lateinit var aurora: AuroraViewModel
        rule.runOnUiThread { aurora = AuroraViewModel(account, AuroraEditor(primegram), MainScope()) }
        var edit by mutableStateOf(
            Edit(
                clips = listOf(
                    Clip("a", 1, 0, "content://v/1", 6_000, 0, 6_000),
                    Clip("b", 1, 1, "content://v/2", 4_000, 0, 4_000),
                ),
            ),
        )
        rule.setContent {
            StudioTheme {
                val shown by aurora.state.collectAsStateWithLifecycle()
                val person by aurora.person.collectAsStateWithLifecycle()
                Box(Modifier.fillMaxSize().background(Brand.Black), contentAlignment = Alignment.BottomCenter) {
                    AuroraPanel(
                        state = shown, person = person, edit = edit, onWords = aurora::type,
                        onAsk = { aurora.ask(1, edit, "9:16", null) }, onUndo = {}, onSignIn = {},
                        onSignOut = {}, onTyping = {}, onDone = {},
                    )
                }
            }
        }
        rule.runOnUiThread { aurora.type("Slow down the first clip and call it Weekend in Nakuru") }
        rule.onNodeWithText("Ask Aurora").performScrollTo().performClick()
        rule.waitUntil(20_000) { aurora.state.value.waiting != null || aurora.state.value.problem != null }
        rule.runOnUiThread {
            val waiting = aurora.state.value.waiting!!
            val result = AuroraEdit.apply(waiting.brief, waiting.plan.ops, 1)
            edit = result.edit
            aurora.applied(result)
        }
        rule.onNodeWithText("I slowed the first clip down and added your title.").assertExists()
        assertEquals(0.5f, edit.clips[0].speed)
        assertEquals("Weekend in Nakuru", edit.texts.single().text)
        picture("aurora")
    }
}
