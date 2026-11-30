package ke.co.primegramx.studio

import ke.co.primegramx.studio.songs.Composer
import ke.co.primegramx.studio.songs.Sound
import ke.co.primegramx.studio.songs.SongIdea
import ke.co.primegramx.studio.songs.SongStyle
import ke.co.primegramx.studio.songs.writeWav
import ke.co.primegramx.studio.timeline.BeatDetector
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.sqrt

class ComposerTest {
    private fun make(idea: SongIdea): Sound = Composer.make(idea)!!

    private fun loudness(samples: FloatArray, from: Int = 0, to: Int = samples.size): Double {
        var sum = 0.0
        for (i in from until to) sum += samples[i].toDouble() * samples[i]
        return sqrt(sum / (to - from))
    }

    @Test
    fun everyStyleMakesAFullSongThatNeverClips() {
        for (style in SongStyle.entries) {
            for (happy in listOf(true, false)) {
                val song = make(SongIdea(style, happy, lengthMs = 20_000, seed = 5))
                assertEquals(20_000L, song.lengthMs)
                val peak = maxOf(song.left.maxOf { abs(it) }, song.right.maxOf { abs(it) })
                assertTrue("$style peak $peak", peak in 0.85f..0.9f)
                assertTrue("$style is silent", loudness(song.left) > 0.05)
                assertTrue(song.left.none { it.isNaN() })
                // Both sides differ, and the end fades to nothing.
                assertFalse(song.left.contentEquals(song.right))
                assertEquals(0f, song.left.last(), 0f)
                assertTrue(loudness(song.left, song.left.size - 2_000, song.left.size) < 0.02)
            }
        }
    }

    @Test
    fun theSameIdeaIsTheSameSongAndANewSeedIsANewOne() {
        val idea = SongIdea(SongStyle.POP, lengthMs = 8_000, seed = 9)
        assertArrayEquals(make(idea).left, make(idea).left, 0f)
        assertFalse(make(idea).left.contentEquals(make(idea.copy(seed = 10)).left))
        assertFalse(make(idea).left.contentEquals(make(idea.copy(happy = false)).left))
    }

    @Test
    fun theBeatCanBeFoundSoTheVideoCanBeCutToIt() {
        for ((style, bpm) in listOf(SongStyle.POP to 112, SongStyle.DANCE to 124, SongStyle.AFROBEAT to 104, SongStyle.LOFI to 78)) {
            val song = make(SongIdea(style, bpm = bpm, lengthMs = 40_000, seed = 3))
            val detector = BeatDetector(song.rate)
            detector.add(FloatArray(song.left.size) { (song.left[it] + song.right[it]) / 2 })
            val found = detector.finish().bpm
            // Half or double the speed lines up with the same beats.
            assertTrue("$style at $bpm sounded like $found", listOf(0.5f, 1f, 2f).any { abs(found - bpm * it) < 2f })
        }
    }

    @Test
    fun lengthAndSpeedStayWithinLimits() {
        assertEquals(Composer.MIN_LENGTH_MS, make(SongIdea(SongStyle.TRAP, lengthMs = 1)).lengthMs)
        assertEquals(Composer.MAX_LENGTH_MS, make(SongIdea(SongStyle.GOSPEL, bpm = 9_000, lengthMs = 900_000)).lengthMs)
        assertEquals(7_345L, make(SongIdea(SongStyle.RNB, bpm = 1, lengthMs = 7_345)).lengthMs)
    }

    @Test
    fun aSongNobodyWantsIsGivenUp() {
        var asked = 0
        assertNull(Composer.make(SongIdea(SongStyle.POP, lengthMs = 60_000)) { ++asked > 2 })
        assertEquals(3, asked)
    }

    @Test
    fun writesAnOrdinaryWavFile() {
        val sound = Sound(floatArrayOf(0f, 1f, -2f), floatArrayOf(0.5f, -1f, 0f), 44_100)
        val bytes = ByteArrayOutputStream().also { writeWav(sound, it) }.toByteArray()
        assertEquals(44 + 12, bytes.size)
        val read = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals("RIFF", String(bytes, 0, 4))
        assertEquals("WAVE", String(bytes, 8, 4))
        assertEquals(48, read.getInt(4))
        assertEquals(2, read.getShort(22).toInt())
        assertEquals(44_100, read.getInt(24))
        assertEquals(12, read.getInt(40))
        assertEquals(listOf(0, 16_384, 32_767, -32_767, -32_767, 0), (0 until 6).map { read.getShort(44 + it * 2).toInt() })
        // Longer than one block of writing.
        val long = ByteArrayOutputStream().also { writeWav(Sound(FloatArray(10_000), FloatArray(10_000), 44_100), it) }
        assertEquals(44 + 40_000, long.size())
    }
}
