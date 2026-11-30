package ke.co.primegramx.studio

import ke.co.primegramx.studio.timeline.Beat
import ke.co.primegramx.studio.timeline.BeatDetector
import ke.co.primegramx.studio.timeline.Captions
import ke.co.primegramx.studio.timeline.Cue
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.Speech
import ke.co.primegramx.studio.timeline.Srt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

class SoundTest {
    /** A drum-like thud on every beat, over a held note and a little hiss. */
    private fun song(bpm: Double, seconds: Int, rate: Int, firstMs: Int = 250, offbeats: Boolean = false): FloatArray {
        val random = Random(7)
        val sound = FloatArray(seconds * rate) {
            (0.08 * sin(2 * PI * 220 * it / rate) + 0.01 * (random.nextDouble() - 0.5)).toFloat()
        }
        fun hit(atSeconds: Double, loudness: Double, pitch: Double) {
            val start = (atSeconds * rate).toInt()
            for (i in 0 until rate / 8) {
                if (start + i >= sound.size) break
                val fade = exp(-i / (rate * 0.025))
                sound[start + i] += (loudness * fade * (sin(2 * PI * pitch * i / rate) + (random.nextDouble() - 0.5))).toFloat()
            }
        }
        var at = firstMs / 1000.0
        while (at < seconds - 0.2) {
            hit(at, 0.5, 90.0)
            if (offbeats) hit(at + 30 / bpm, 0.15, 3_000.0)
            at += 60 / bpm
        }
        return sound
    }

    private fun detect(sound: FloatArray, rate: Int, piece: Int = 1_000): Beat {
        val detector = BeatDetector(rate)
        var at = 0
        while (at < sound.size) {
            val length = minOf(piece, sound.size - at)
            detector.add(sound.copyOfRange(at, at + length))
            at += length
        }
        return detector.finish()
    }

    private fun check(bpm: Double, rate: Int, offbeats: Boolean = false) {
        val beat = detect(song(bpm, 30, rate, offbeats = offbeats), rate)
        assertEquals("speed of a $bpm song at $rate", bpm, beat.bpm.toDouble(), bpm * 0.025)
        val gap = 60_000 / bpm
        val errors = beat.moments.map { moment ->
            val nearest = Math.round((moment - 250) / gap) * gap + 250
            moment - nearest
        }
        val mean = errors.average()
        println("bpm $bpm rate $rate found ${beat.bpm}, ${beat.moments.size} beats, mean error ${"%.1f".format(mean)} ms, worst ${errors.maxOf { abs(it) }}")
        assertTrue("beats off by $mean on average", abs(mean) < 20)
        assertTrue("a beat is off by ${errors.maxOf { abs(it) }}", errors.all { abs(it) < 60 })
        // Nearly every beat of the thirty seconds is found.
        assertTrue("only ${beat.moments.size} beats", beat.moments.size >= (29_500 / gap).toInt() - 2)
    }

    @Test
    fun findsCommonSpeeds() {
        for (bpm in listOf(75.0, 90.0, 100.0, 120.0, 128.0, 140.0, 160.0)) check(bpm, 44_100)
    }

    @Test
    fun worksAtOtherSampleRates() {
        check(120.0, 48_000)
        check(120.0, 22_050)
        check(96.0, 8_000)
    }

    @Test
    fun quieterSoundsBetweenBeatsDoNotConfuseIt() {
        check(100.0, 44_100, offbeats = true)
    }

    @Test
    fun silenceAndShortSoundsHaveNoBeat() {
        assertEquals(Beat.NONE, detect(FloatArray(44_100 * 10), 44_100))
        val tone = FloatArray(44_100 * 10) { (0.5 * sin(2 * PI * 440 * it / 44_100)).toFloat() }
        assertEquals(Beat.NONE, detect(tone, 44_100))
        assertEquals(Beat.NONE, detect(song(120.0, 2, 44_100), 44_100))
    }

    // Captions

    @Test
    fun scriptsBecomeShortLines() {
        val lines = Captions.lines("Welcome to my channel. Today we are going to build something really special!\n\nLet's go")
        assertEquals("Welcome to my channel.", lines.first())
        assertEquals("Let's go", lines.last())
        assertTrue(lines.toString(), lines.all { it.length <= 40 })
        assertEquals(
            "Welcome to my channel. Today we are going to build something really special! Let's go",
            lines.joinToString(" "),
        )
        assertEquals(emptyList<String>(), Captions.lines("  \n "))
    }

    @Test
    fun aShortLastWordIsNotLeftAlone() {
        assertEquals(listOf("the quick brown", "fox jumps over it"), Captions.lines("the quick brown fox jumps over it", 15))
    }

    @Test
    fun captionsShareTheTimeByLength() {
        val times = Captions.time(listOf("aaaaaaaaaa", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), listOf(0L..8_000L))
        assertEquals(listOf(0L..2_000L, 2_000L..8_000L), times)
    }

    @Test
    fun captionsSkipThePauses() {
        val times = Captions.time(listOf("one two", "six ten"), listOf(1_000L..3_000L, 6_000L..8_000L))
        assertEquals(listOf(1_000L..3_000L, 6_000L..8_000L), times)
    }

    @Test
    fun everyCaptionLastsLongEnoughToExist() {
        val times = Captions.time(List(20) { "word" }, listOf(0L..1_000L))
        assertTrue(times.all { it.last - it.first >= Layers.MIN_ITEM_MS })
    }

    @Test
    fun talkingIsFoundAboveTheQuiet() {
        val levels = FloatArray(200) { if (it in 20..59 || it in 70..79 || it in 140..179) -20f else -60f }
        // The short gap at 60..69 is a breath; the long one is a pause.
        assertEquals(listOf(320L..1_680L, 2_720L..3_680L), Speech.spans(levels, 20))
        assertEquals(emptyList<LongRange>(), Speech.spans(FloatArray(100) { -30f }, 20))
        assertEquals(emptyList<LongRange>(), Speech.spans(FloatArray(100) { -100f }, 20))
        assertEquals(emptyList<LongRange>(), Speech.spans(FloatArray(0), 20))
        assertEquals(-100f, Speech.decibels(0.0), 0.01f)
    }

    // Subtitle files

    @Test
    fun readsSubtitles() {
        val file = "\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i> there\r\nfriend\r\n\r\n" +
            "2\r\n00:01:00.5 --> 01:00:00.000 position:50%\r\n{\\an8}Later\r\n"
        assertEquals(
            listOf(Cue(1_000, 2_500, "Hello there\nfriend"), Cue(60_500, 3_600_000, "Later")),
            Srt.parse(file),
        )
    }

    @Test
    fun copesWithUntidyFiles() {
        val file = "1\n00:00:05,000 --> 00:00:06,000\nSecond\n2\n00:00:01,000 --> 00:00:02,000\nFirst\n\n" +
            "3\n00:00:09,000 --> 00:00:09,000\nNo time\n\n4\n00:00:10,000 --> 00:00:11,000\n\n"
        assertEquals(listOf("First", "Second"), Srt.parse(file).map { it.text })
        assertEquals(emptyList<Cue>(), Srt.parse("just some words"))
    }
}
