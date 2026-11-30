package ke.co.primegramx.studio.timeline

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt

/** The beat of a song: how fast it is and when each beat falls, in milliseconds. */
data class Beat(val bpm: Float, val moments: List<Long>) {
    companion object {
        val NONE = Beat(0f, emptyList())
    }
}

/**
 * Finds the beat in sound handed to it a piece at a time, so a whole song never sits in memory.
 *
 * It works in three stages. First it measures how suddenly the sound changes, many times a second.
 * Then it finds how far apart those changes usually come, which is the tempo. Last it picks the
 * run of moments that are both strong changes and evenly spaced (after D. Ellis, "Beat tracking
 * by dynamic programming", 2007).
 */
class BeatDetector(sampleRate: Int) {
    /** Neighbouring samples are averaged together, which is plenty of detail for a beat. */
    private val step = max(1, (sampleRate / TARGET_RATE.toFloat()).roundToInt())
    private val rate = sampleRate.toDouble() / step

    private var sum = 0f
    private var summed = 0

    private val frame = FloatArray(FRAME)
    private var filled = 0
    private val window = FloatArray(FRAME) { (0.5 - 0.5 * cos(2 * PI * it / (FRAME - 1))).toFloat() }
    private val real = FloatArray(FRAME)
    private val imaginary = FloatArray(FRAME)
    private var previous = FloatArray(FRAME / 2)
    private var changes = FloatArray(4096)
    private var count = 0

    /** Takes the next [length] samples of one channel of sound, between -1 and 1. */
    fun add(samples: FloatArray, length: Int = samples.size) {
        for (index in 0 until length) {
            sum += samples[index]
            if (++summed == step) {
                frame[filled++] = sum / step
                sum = 0f
                summed = 0
                if (filled == FRAME) {
                    measure()
                    frame.copyInto(frame, 0, HOP, FRAME)
                    filled = FRAME - HOP
                }
            }
        }
    }

    /** How much louder each pitch got since the frame before, added up. */
    private fun measure() {
        for (i in 0 until FRAME) {
            real[i] = frame[i] * window[i]
            imaginary[i] = 0f
        }
        transform(real, imaginary)
        var rise = 0f
        for (bin in 0 until FRAME / 2) {
            val strength = ln(1f + 10f * sqrt(real[bin] * real[bin] + imaginary[bin] * imaginary[bin]))
            if (count > 0) rise += max(0f, strength - previous[bin])
            previous[bin] = strength
        }
        if (count == changes.size) changes = changes.copyOf(count * 2)
        changes[count++] = rise
    }

    fun finish(): Beat {
        val perSecond = rate / HOP
        if (count < perSecond * MIN_SECONDS) return Beat.NONE
        val strength = sharpen(changes.copyOf(count), (perSecond * 0.2).toInt()) ?: return Beat.NONE
        val period = tempo(strength, perSecond)
        if (period <= 0) return Beat.NONE
        val frames = track(strength, period)
        if (frames.size < 2) return Beat.NONE
        val moments = frames.map { ((it * HOP + FRAME * CENTRE) / rate * 1000).roundToLong() }
        val gaps = moments.zipWithNext { a, b -> b - a }.sorted()
        // The average of the ordinary gaps, which is finer than any single one.
        val middle = gaps[gaps.size / 2]
        val ordinary = gaps.filter { abs(it - middle) <= middle / 5 }.average()
        return Beat((60_000.0 / ordinary).toFloat(), moments)
    }

    /** Keeps what stands out from its surroundings, scaled so loud and quiet songs compare. */
    private fun sharpen(raw: FloatArray, reach: Int): FloatArray? {
        val out = FloatArray(raw.size)
        var total = 0.0
        var width = 0
        for (i in 0 until min(reach, raw.size)) {
            total += raw[i]
            width++
        }
        for (i in raw.indices) {
            if (i + reach < raw.size) {
                total += raw[i + reach]
                width++
            }
            if (i - reach - 1 >= 0) {
                total -= raw[i - reach - 1]
                width--
            }
            out[i] = max(0.0, raw[i] - total / width).toFloat()
        }
        var squares = 0.0
        for (value in out) squares += value * value
        val spread = sqrt(squares / out.size)
        // Silence, or a single steady tone, has nothing to follow.
        if (spread < QUIET || raw.max() < SILENT) return null
        for (i in out.indices) out[i] = (out[i] / spread).toFloat()
        return out
    }

    /** The usual distance between beats, in frames. Leans towards ordinary speeds, near 120 a minute. */
    private fun tempo(strength: FloatArray, perSecond: Double): Double {
        val shortest = (perSecond * 60 / MAX_BPM).toInt()
        val longest = min((perSecond * 60 / MIN_BPM).toInt() + 1, strength.size / 2)
        if (longest <= shortest) return 0.0
        fun alike(lag: Int): Double {
            var total = 0.0
            for (i in lag until strength.size) total += strength[i] * strength[i - lag]
            return total / (strength.size - lag)
        }
        // A little blur, because a beat rarely falls on exactly the same fraction of a frame.
        val raw = DoubleArray(longest + 2) { if (it >= shortest - 1) alike(it) else 0.0 }
        fun smooth(lag: Int) = 0.25 * raw[lag - 1] + 0.5 * raw[lag] + 0.25 * raw[lag + 1]
        var best = 0
        var bestScore = 0.0
        for (lag in shortest..longest) {
            val bpm = 60 * perSecond / lag
            val octaves = ln(bpm / 120.0) / ln(2.0)
            val score = smooth(lag) * exp(-0.5 * (octaves / 0.9) * (octaves / 0.9))
            if (score > bestScore) {
                best = lag
                bestScore = score
            }
        }
        if (best == 0) return 0.0
        // Fits a curve through the peak to place it between frames.
        val before = smooth(max(best - 1, shortest))
        val here = smooth(best)
        val after = smooth(min(best + 1, longest))
        val bend = before - 2 * here + after
        val shift = if (bend < 0) (0.5 * (before - after) / bend).coerceIn(-0.5, 0.5) else 0.0
        return best + shift
    }

    private fun track(strength: FloatArray, period: Double): List<Int> {
        val total = DoubleArray(strength.size)
        val from = IntArray(strength.size) { -1 }
        val near = max(1, (period / 2).roundToInt())
        val far = (period * 2).roundToInt()
        for (now in strength.indices) {
            var best = 0.0
            var source = -1
            for (before in max(0, now - far)..now - near) {
                val off = ln((now - before) / period)
                val score = total[before] - TIGHTNESS * off * off
                if (score > best) {
                    best = score
                    source = before
                }
            }
            total[now] = strength[now] + best
            from[now] = source
        }
        var at = strength.lastIndex
        for (i in max(0, strength.size - far)..strength.lastIndex) if (total[i] > total[at]) at = i
        val beats = ArrayDeque<Int>()
        while (at >= 0) {
            beats.addFirst(at)
            at = from[at]
        }
        // Beats counted through a quiet start or ending are left out.
        fun peak(i: Int) = (max(0, i - 2)..min(strength.lastIndex, i + 2)).maxOf { abs(strength[it]) }
        val typical = sqrt(beats.sumOf { (peak(it) * peak(it)).toDouble() } / beats.size)
        while (beats.isNotEmpty() && peak(beats.first()) < typical * WEAK) beats.removeFirst()
        while (beats.isNotEmpty() && peak(beats.last()) < typical * WEAK) beats.removeLast()
        return beats.toList()
    }

    /** A fast Fourier transform, in place. The length must be a power of two. */
    private fun transform(re: FloatArray, im: FloatArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j or bit
            if (i < j) {
                re[i] = re[j].also { re[j] = re[i] }
                im[i] = im[j].also { im[j] = im[i] }
            }
        }
        var size = 2
        while (size <= n) {
            val angle = -2 * PI / size
            val stepRe = cos(angle).toFloat()
            val stepIm = sin(angle).toFloat()
            for (start in 0 until n step size) {
                var wRe = 1f
                var wIm = 0f
                for (k in 0 until size / 2) {
                    val low = start + k
                    val high = low + size / 2
                    val tRe = re[high] * wRe - im[high] * wIm
                    val tIm = re[high] * wIm + im[high] * wRe
                    re[high] = re[low] - tRe
                    im[high] = im[low] - tIm
                    re[low] += tRe
                    im[low] += tIm
                    val next = wRe * stepRe - wIm * stepIm
                    wIm = wRe * stepIm + wIm * stepRe
                    wRe = next
                }
            }
            size *= 2
        }
    }

    private companion object {
        const val TARGET_RATE = 11_025
        const val FRAME = 512
        const val HOP = 128

        /** Where in a frame a sudden sound is noticed: calibrated by the tests. */
        const val CENTRE = 0.75
        const val MIN_BPM = 60.0
        const val MAX_BPM = 200.0
        const val MIN_SECONDS = 3

        /** How strongly beats are held to an even spacing. */
        const val TIGHTNESS = 100.0
        const val WEAK = 0.3
        const val QUIET = 1e-3
        const val SILENT = 0.5f
    }
}
