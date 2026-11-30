package ke.co.primegramx.studio.songs

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

/** The kinds of song Aurora can make. [hits] mark which of a bar's sixteen steps each drum plays on. */
enum class SongStyle(
    val label: String,
    val bpm: Int,
    internal val kicks: IntArray,
    internal val snares: IntArray,
    internal val hats: IntArray,
    /** How late every second step plays, as a part of a step. */
    internal val swing: Double = 0.0,
) {
    AFROBEAT("Afrobeat", 104, intArrayOf(0, 6, 10), intArrayOf(4, 12), intArrayOf(0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15)),
    POP("Pop", 112, intArrayOf(0, 4, 8, 12), intArrayOf(4, 12), intArrayOf(2, 6, 10, 14)),
    LOFI("Lo-fi", 78, intArrayOf(0, 7, 10), intArrayOf(4, 12), intArrayOf(0, 2, 4, 6, 8, 10, 12, 14), 0.12),
    TRAP("Trap", 140, intArrayOf(0, 3, 10), intArrayOf(8), IntArray(16) { it }),
    RNB("R&B", 90, intArrayOf(0, 7, 11), intArrayOf(4, 12), intArrayOf(0, 2, 4, 6, 8, 10, 12, 14), 0.08),
    GOSPEL("Gospel", 96, intArrayOf(0, 8), intArrayOf(4, 12), intArrayOf(0, 4, 8, 12), 0.1),
    DANCE("Dance", 124, intArrayOf(0, 4, 8, 12), intArrayOf(4, 12), intArrayOf(2, 6, 10, 14)),
}

/** A song to make. The same description always makes the same song; another [seed] is another idea. */
data class SongIdea(
    val style: SongStyle,
    val happy: Boolean = true,
    val bpm: Int = style.bpm,
    val lengthMs: Long = 30_000,
    val seed: Int = 1,
)

/** Left and right, each between -1 and 1. */
class Sound(val left: FloatArray, val right: FloatArray, val rate: Int) {
    val lengthMs: Long get() = left.size * 1000L / rate
}

/**
 * Aurora's song maker: an original instrumental built from drums, bass, chords and a short tune, all
 * made from arithmetic on the phone. Nothing is downloaded and nothing is copied from another song.
 * The music has a simple electronic sound, and no singing.
 */
object Composer {
    const val RATE = 44_100
    const val MIN_BPM = 65
    const val MAX_BPM = 160
    const val MIN_LENGTH_MS = 6_000L
    const val MAX_LENGTH_MS = 90_000L

    private val MAJOR = intArrayOf(0, 2, 4, 5, 7, 9, 11)
    private val MINOR = intArrayOf(0, 2, 3, 5, 7, 8, 10)

    /** Chords by their step of the scale, four bars round. */
    private val HAPPY = listOf(listOf(1, 5, 6, 4), listOf(1, 4, 5, 4), listOf(6, 4, 1, 5), listOf(1, 6, 4, 5), listOf(2, 5, 1, 6))
    private val MOODY = listOf(listOf(1, 6, 3, 7), listOf(1, 4, 5, 1), listOf(1, 7, 6, 7), listOf(6, 7, 1, 1))

    private enum class Wave { SINE, TRIANGLE, SAW, SQUARE }

    /** Makes the song. [cancelled] is asked between bars, so a song nobody wants is given up. */
    fun make(idea: SongIdea, cancelled: () -> Boolean = { false }): Sound? {
        val length = idea.lengthMs.coerceIn(MIN_LENGTH_MS, MAX_LENGTH_MS)
        val bpm = idea.bpm.coerceIn(MIN_BPM, MAX_BPM)
        val style = idea.style
        // Rounded up, so the song is never a moment shorter than asked for.
        val samples = ((length * RATE + 999) / 1000).toInt()
        val mix = Mix(FloatArray(samples), FloatArray(samples))
        val random = Random(idea.seed * 31 + style.ordinal)
        val step = 60.0 / bpm / 4
        val bar = step * 16
        val bars = ceil(length / 1000.0 / bar).toInt()

        // A key between C and A, and a round of chords that suits the mood.
        val root = 48 + intArrayOf(0, 2, 4, 5, 7, 9)[random.nextInt(6)]
        val scale = if (idea.happy) MAJOR else MINOR
        val chords = (if (idea.happy) HAPPY else MOODY).random(random)
        fun note(degree: Int, octave: Int = 0): Int {
            val at = degree - 1
            return root + scale[Math.floorMod(at, 7)] + 12 * (Math.floorDiv(at, 7) + octave)
        }
        val noise = FloatArray(RATE) { random.nextFloat() * 2 - 1 }
        // A two-bar tune that keeps coming back.
        val tune = IntArray(16) { i ->
            if ((i % 2 == 0 || random.nextFloat() < 0.35f) && random.nextFloat() < 0.78f) random.nextInt(5) else -1
        }
        var last = 3
        // Only a song with room for it starts quietly.
        val intro = if (bars >= 8) 2 else 0
        val trap = style == SongStyle.TRAP

        for (b in 0 until bars) {
            if (cancelled()) return null
            val chord = chords[b % chords.size]
            val start = b * bar
            val quiet = b < intro
            val breakdown = !quiet && b % 8 >= 6 && b < bars - 2
            if (!(breakdown && trap)) {
                val wave = if (style == SongStyle.LOFI || style == SongStyle.RNB) Wave.TRIANGLE else Wave.SAW
                val bright = if (style == SongStyle.DANCE) 2_400.0 else 1_300.0
                intArrayOf(0, 2, 4).forEachIndexed { voice, above ->
                    mix.tone(start, bar * 0.98, note(chord + above, 1), wave, 0.05, bright, 0.08, (voice - 1) * 0.35)
                }
            }
            for (s in 0 until 16) {
                val at = start + s * step + if (s % 2 == 1) step * style.swing else 0.0
                // The drums come in for the last bar of the introduction.
                if (!quiet || b == intro - 1) {
                    if (s in style.kicks) mix.kick(at, if (trap) 1.1 else 0.9, if (trap) 0.5 else 0.28)
                    if (s in style.snares) {
                        mix.noise(at, 0.16, noise, random.nextInt(RATE / 2), Filter.bandPass(1_800.0), 0.5)
                        mix.tone(at, 0.1, 55, Wave.TRIANGLE, 0.2, 800.0)
                    }
                    if (s in style.hats) {
                        val loud = if (s % 4 == 0) 0.22 else 0.12
                        mix.noise(at, if (trap) 0.03 else 0.05, noise, random.nextInt(RATE / 2), Filter.highPass(7_000.0), loud)
                    }
                }
                // The bass follows the kick, with a few notes of its own in Afrobeat.
                if (!quiet && (s in style.kicks || (style == SongStyle.AFROBEAT && s % 4 == 2))) {
                    mix.tone(
                        at, step * if (trap) 6.0 else 2.4, note(chord, if (trap) -2 else -1),
                        if (trap) Wave.SINE else Wave.SAW, if (trap) 0.5 else 0.22, 420.0, 0.005,
                    )
                }
                val picked = tune[(b % 2) * 8 + s / 2]
                if (s % 2 == 0 && picked >= 0 && !quiet && !breakdown) {
                    var degree = chord + intArrayOf(0, 2, 4, 7, 1)[picked]
                    // Big leaps are brought an octave closer.
                    if (abs(degree - last) > 4) degree += if (degree > last) -7 else 7
                    last = degree
                    mix.tone(
                        at, step * 1.8, note(degree, 1),
                        if (style == SongStyle.DANCE) Wave.SQUARE else Wave.TRIANGLE, 0.09, 3_200.0, 0.012, 0.25,
                    )
                }
            }
        }
        if (cancelled()) return null
        master(mix.left, mix.right)
        return Sound(mix.left, mix.right, RATE)
    }

    /** Evens out the loud moments, brings the whole song to a full but unclipped level and fades its end. */
    private fun master(left: FloatArray, right: FloatArray) {
        val attack = exp(-1.0 / (RATE * 0.003))
        val release = exp(-1.0 / (RATE * 0.25))
        var level = 0.0
        var peak = 0f
        for (i in left.indices) {
            val now = max(abs(left[i]), abs(right[i])).toDouble()
            level = now + (level - now) * if (now > level) attack else release
            // Above the threshold, three parts in four of the extra loudness are taken away.
            val gain = if (level > THRESHOLD) (THRESHOLD / level).pow(0.75) else 1.0
            left[i] = (left[i] * gain).toFloat()
            right[i] = (right[i] * gain).toFloat()
            peak = max(peak, max(abs(left[i]), abs(right[i])))
        }
        val lift = if (peak > 0f) 0.89f / peak else 1f
        val fade = min(left.size, (RATE * 0.8).toInt())
        for (i in left.indices) {
            val remaining = left.size - 1 - i
            val gain = if (remaining < fade) lift * remaining / fade else lift
            left[i] *= gain
            right[i] *= gain
        }
    }

    private const val THRESHOLD = 0.35

    /** A two-pole filter, as described in Robert Bristow-Johnson's "Audio EQ Cookbook". */
    private class Filter(private val b0: Double, private val b1: Double, private val b2: Double, private val a1: Double, private val a2: Double) {
        private var x1 = 0.0
        private var x2 = 0.0
        private var y1 = 0.0
        private var y2 = 0.0

        fun next(x: Double): Double {
            val y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x; y2 = y1; y1 = y
            return y
        }

        companion object {
            private fun make(frequency: Double, shape: (cos: Double, alpha: Double) -> DoubleArray): Filter {
                val w = 2 * PI * frequency / RATE
                val alpha = sin(w) / 2
                val (b0, b1, b2) = shape(cos(w), alpha)
                val a0 = 1 + alpha
                return Filter(b0 / a0, b1 / a0, b2 / a0, -2 * cos(w) / a0, (1 - alpha) / a0)
            }

            fun lowPass(f: Double) = make(f) { c, _ -> doubleArrayOf((1 - c) / 2, 1 - c, (1 - c) / 2) }
            fun highPass(f: Double) = make(f) { c, _ -> doubleArrayOf((1 + c) / 2, -(1 + c), (1 + c) / 2) }
            fun bandPass(f: Double) = make(f) { _, a -> doubleArrayOf(a, 0.0, -a) }
        }
    }

    private class Mix(val left: FloatArray, val right: FloatArray) {
        private fun first(seconds: Double) = (seconds * RATE).toInt().coerceAtLeast(0)

        /** A held note that swells for [attack] seconds and dies away by [seconds]. */
        fun tone(
            at: Double,
            seconds: Double,
            midi: Int,
            wave: Wave,
            loud: Double,
            cutoff: Double,
            attack: Double = 0.01,
            pan: Double = 0.0,
        ) {
            val from = first(at)
            val count = min(first(seconds), left.size - from)
            if (count <= 0) return
            val turn = 440.0 * 2.0.pow((midi - 69) / 12.0) / RATE
            val filter = Filter.lowPass(cutoff)
            val rise = min(first(attack).coerceAtLeast(1), first(seconds))
            val whole = first(seconds)
            // Each sample of the dying away is this much quieter than the one before.
            val fall = exp(ln(0.0001 / loud) / max(1, whole - rise))
            val angle = (pan + 1) / 2 * PI / 2
            val toLeft = cos(angle)
            val toRight = sin(angle)
            var phase = 0.0
            var gain = 0.0
            for (i in 0 until count) {
                gain = if (i < rise) loud * (i + 1) / rise else gain * fall
                val raw = when (wave) {
                    Wave.SINE -> sin(2 * PI * phase)
                    Wave.TRIANGLE -> 1 - 4 * abs(phase - 0.5)
                    Wave.SAW -> 2 * phase - 1 - smooth(phase, turn)
                    Wave.SQUARE -> (if (phase < 0.5) 1.0 else -1.0) + smooth(phase, turn) - smooth((phase + 0.5) % 1.0, turn)
                }
                val value = filter.next(raw) * gain
                left[from + i] += (value * toLeft).toFloat()
                right[from + i] += (value * toRight).toFloat()
                phase += turn
                if (phase >= 1) phase -= 1
            }
        }

        /** Takes the edge off a wave's jump, which would otherwise sound as a harsh whistle (PolyBLEP). */
        private fun smooth(phase: Double, turn: Double): Double = when {
            phase < turn -> (phase / turn).let { it + it - it * it - 1 }
            phase > 1 - turn -> ((phase - 1) / turn).let { it * it + it + it + 1 }
            else -> 0.0
        }

        /** A drum: a low note that falls quickly. */
        fun kick(at: Double, loud: Double, seconds: Double) {
            val from = first(at)
            val count = min(first(seconds), left.size - from)
            var phase = 0.0
            val fall = exp(ln(0.001 / loud) / first(seconds))
            var gain = loud
            for (i in 0 until count) {
                val t = i.toDouble() / RATE
                val pitch = if (t < 0.12) 150.0 * (45.0 / 150.0).pow(t / 0.12) else 45.0
                val value = (sin(2 * PI * phase) * gain).toFloat()
                left[from + i] += value
                right[from + i] += value
                phase += pitch / RATE
                gain *= fall
            }
        }

        /** A snare or a cymbal: filtered hiss that dies away. */
        fun noise(at: Double, seconds: Double, hiss: FloatArray, offset: Int, filter: Filter, loud: Double) {
            val from = first(at)
            val count = min(first(seconds), left.size - from)
            val fall = exp(ln(0.001 / loud) / first(seconds))
            var gain = loud
            for (i in 0 until count) {
                val value = (filter.next(hiss[(offset + i) % hiss.size].toDouble()) * gain).toFloat()
                left[from + i] += value
                right[from + i] += value
                gain *= fall
            }
        }
    }
}
