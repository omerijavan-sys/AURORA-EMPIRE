package ke.co.primegramx.studio

import android.graphics.Bitmap
import android.graphics.Color
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.MediaStore
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.export.Exporter
import ke.co.primegramx.studio.export.Gallery
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.ExportQuality
import ke.co.primegramx.studio.timeline.FrameSize
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.sqrt

/** Makes real videos on the phone, then reads them back: their size, length, pictures and sound. */
@RunWith(AndroidJUnit4::class)
class ExporterTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val exporter = Exporter(context)

    /** Copies a test file out of the test app, and gives its address. */
    private fun media(name: String): String {
        val file = File(context.cacheDir, name)
        instrumentation.context.assets.open(name).use { from -> file.outputStream().use { from.copyTo(it) } }
        return Uri.fromFile(file).toString()
    }

    private fun clip(name: String, from: Long, to: Long, length: Long, speed: Float = 1f) =
        Clip(name + from, 1, 0, media(name), length, from, to, speed)

    private fun make(name: String, edit: Edit, size: FrameSize): File {
        val target = File(context.cacheDir, "$name.mp4")
        target.delete()
        var furthest = 0
        runBlocking {
            withTimeout(180_000) {
                exporter.export(edit, size, ExportQuality.SMALL, target) { furthest = maxOf(furthest, it) }
            }
        }
        Log.i("ExporterTest", "$name: ${target.length()} bytes, progress seen up to $furthest")
        assertTrue("$name was written", target.length() > 10_000)
        return target
    }

    private class Facts(val width: Int, val height: Int, val durationMs: Long, val hasSound: Boolean)

    private fun <T> read(video: File, block: (MediaMetadataRetriever) -> T): T {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(video.path)
            block(retriever)
        } finally {
            retriever.release()
        }
    }

    /** The size as the video is seen, so turned if the file says to turn it. */
    private fun facts(video: File): Facts = read(video) { retriever ->
        fun text(key: Int) = retriever.extractMetadata(key)
        val width = text(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)!!.toInt()
        val height = text(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)!!.toInt()
        val turned = (text(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toInt() ?: 0) % 180 != 0
        Facts(
            width = if (turned) height else width,
            height = if (turned) width else height,
            durationMs = text(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong(),
            hasSound = text(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes",
        )
    }

    private fun frame(video: File, timeMs: Long): Bitmap = read(video) {
        it.getFrameAtTime(timeMs * 1000, MediaMetadataRetriever.OPTION_CLOSEST)!!
    }

    /** The share of sampled points in a part of the picture for which [matches] is true. */
    private fun share(picture: Bitmap, left: Float, top: Float, right: Float, bottom: Float, matches: (Int) -> Boolean): Float {
        var hits = 0
        for (row in 0 until 20) {
            for (column in 0 until 20) {
                val x = ((left + (right - left) * (column + 0.5f) / 20) * picture.width).toInt()
                val y = ((top + (bottom - top) * (row + 0.5f) / 20) * picture.height).toInt()
                if (matches(picture.getPixel(x, y))) hits++
            }
        }
        return hits / 400f
    }

    private val black = { c: Int -> Color.red(c) < 45 && Color.green(c) < 45 && Color.blue(c) < 45 }
    private val magenta = { c: Int -> Color.red(c) > 170 && Color.green(c) < 100 && Color.blue(c) > 170 }

    /** How loud the sound is between two moments, from 0 (silent) to 1. */
    private fun loudness(video: File, fromMs: Long, toMs: Long): Float {
        val extractor = MediaExtractor()
        extractor.setDataSource(video.path)
        val track = (0 until extractor.trackCount).first {
            extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith("audio/")
        }
        val format = extractor.getTrackFormat(track)
        extractor.selectTrack(track)
        val decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
        decoder.configure(format, null, null, 0)
        decoder.start()
        var sum = 0.0
        var count = 0L
        var fed = false
        val info = MediaCodec.BufferInfo()
        val deadline = System.currentTimeMillis() + 60_000
        while (System.currentTimeMillis() < deadline) {
            if (!fed) {
                val slot = decoder.dequeueInputBuffer(10_000)
                if (slot >= 0) {
                    val size = extractor.readSampleData(decoder.getInputBuffer(slot)!!, 0)
                    if (size < 0) {
                        decoder.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        fed = true
                    } else {
                        decoder.queueInputBuffer(slot, 0, size, extractor.sampleTime, 0)
                        extractor.advance()
                    }
                }
            }
            val slot = decoder.dequeueOutputBuffer(info, 10_000)
            if (slot >= 0) {
                val at = info.presentationTimeUs / 1000
                if (at in fromMs until toMs) {
                    val samples = decoder.getOutputBuffer(slot)!!.order(ByteOrder.nativeOrder()).asShortBuffer()
                    while (samples.hasRemaining()) {
                        val value = samples.get() / 32768.0
                        sum += value * value
                        count++
                    }
                }
                decoder.releaseOutputBuffer(slot, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
            }
        }
        decoder.stop()
        decoder.release()
        extractor.release()
        val level = if (count == 0L) 0f else sqrt(sum / count).toFloat()
        Log.i("ExporterTest", "loudness ${video.name} $fromMs-$toMs: $level over $count samples")
        return level
    }

    private fun near(expected: Long, actual: Long, slack: Long = 250) =
        assertTrue("lasts about $expected ms, not $actual", abs(expected - actual) <= slack)

    @Test
    fun clipsSpeedWordsAndSongEndUpInTheFile() {
        // Two seconds of a wide video with no sound, then two seconds of an upright one at double speed.
        val edit = Edit(
            clips = listOf(
                clip("wide_silent.mp4", 0, 2_000, 2_000),
                clip("alpha.mp4", 1_000, 3_000, 4_000, speed = 2f),
            ),
            texts = listOf(
                TextItem(
                    "title", 1, TextKind.TITLE, "HELLO PRIMEGRAM", 0, 2_500,
                    y = 0.15f, size = 0.09f, look = TextLook.BOX, color = Color.MAGENTA,
                ),
            ),
            music = Music(1, media("beat120.m4a"), "Song", 20_000, 0, 20_000, startMs = 1_000, volume = 1f, fadeOutMs = 0),
        )
        val video = make("mixed", edit, FrameSize(720, 1280))

        val facts = facts(video)
        assertEquals(720 to 1280, facts.width to facts.height)
        near(3_000, facts.durationMs)
        assertTrue("it has sound", facts.hasSound)

        val early = frame(video, 500)
        assertTrue("the words are drawn over the black bar", share(early, 0.3f, 0.13f, 0.7f, 0.17f, magenta) > 0.25f)
        assertTrue("the wide video has a bar below it", share(early, 0.1f, 0.85f, 0.9f, 0.95f, black) > 0.95f)
        assertTrue("and a picture in the middle", share(early, 0.1f, 0.42f, 0.9f, 0.58f, black) < 0.5f)

        val second = frame(video, 2_200)
        assertTrue("the words stay on over the second clip", share(second, 0.3f, 0.13f, 0.7f, 0.17f, magenta) > 0.25f)
        assertTrue("which fills the frame", share(second, 0.1f, 0.85f, 0.9f, 0.95f, black) < 0.5f)
        val late = frame(video, 2_800)
        // The test clip has a magenta bar of its own here, about a twelfth of this strip.
        assertTrue("then leave on time", share(late, 0.3f, 0.13f, 0.7f, 0.17f, magenta) < 0.15f)

        assertTrue("the silent video is silent before the song", loudness(video, 100, 800) < 0.005f)
        assertTrue("the song starts at one second", loudness(video, 1_100, 1_900) > 0.01f)
        assertTrue("the second clip and song are heard", loudness(video, 2_100, 2_900) > 0.02f)
    }

    @Test
    fun slowMotionIsLongerAndMutedVideosAreQuiet() {
        val edit = Edit(
            clips = listOf(clip("alpha.mp4", 0, 1_000, 4_000, speed = 0.5f), clip("bravo.mp4", 0, 1_000, 6_000)),
            videoVolume = 0f,
        )
        val video = make("slow", edit, FrameSize(1280, 720))

        val facts = facts(video)
        assertEquals(1280 to 720, facts.width to facts.height)
        near(3_000, facts.durationMs)
        assertTrue("there is still a sound track", facts.hasSound)
        assertTrue("which is silent", loudness(video, 100, 2_800) < 0.005f)
        val picture = frame(video, 1_000)
        assertTrue("an upright video has bars at the sides", share(picture, 0.02f, 0.1f, 0.2f, 0.9f, black) > 0.95f)
        assertTrue("with the picture between them", share(picture, 0.4f, 0.1f, 0.6f, 0.9f, black) < 0.5f)
    }

    @Test
    fun aSongFromTheStartPlaysOverTheVideosSound() {
        val edit = Edit(
            clips = listOf(clip("alpha.mp4", 0, 2_000, 4_000), clip("wide_silent.mp4", 0, 1_000, 2_000)),
            music = Music(1, media("beat120.m4a"), "Song", 20_000, 2_000, 20_000, volume = 0.8f, fadeOutMs = 0),
        )
        val video = make("song", edit, FrameSize(720, 720))

        val facts = facts(video)
        assertEquals(720 to 720, facts.width to facts.height)
        near(3_000, facts.durationMs)
        assertTrue("sound from the first moment", loudness(video, 100, 900) > 0.02f)
        assertTrue("the song carries on over a silent video", loudness(video, 2_100, 2_900) > 0.01f)
    }

    @Test
    fun aFinishedVideoAppearsInTheGallery() {
        val video = make("gallery", Edit(clips = listOf(clip("charlie.mp4", 0, 1_000, 5_000))), FrameSize(720, 1280))
        val name = "Aurora test ${System.currentTimeMillis()}.mp4"
        val saved = runBlocking { Gallery(context).save(video, name) }
        try {
            val columns = arrayOf(MediaStore.Video.Media.DISPLAY_NAME, MediaStore.Video.Media.RELATIVE_PATH)
            context.contentResolver.query(saved, columns, null, null, null)!!.use {
                assertTrue(it.moveToFirst())
                assertEquals(name, it.getString(0))
                assertEquals("${Gallery.FOLDER}/", it.getString(1))
            }
            val size = context.contentResolver.openAssetFileDescriptor(saved, "r")!!.use { it.length }
            assertEquals(video.length(), size)
        } finally {
            context.contentResolver.delete(saved, null, null)
        }
    }
}
