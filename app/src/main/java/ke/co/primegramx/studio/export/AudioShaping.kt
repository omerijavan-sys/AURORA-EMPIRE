package ke.co.primegramx.studio.export

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.util.UnstableApi
import ke.co.primegramx.studio.timeline.ExportPlan
import java.nio.ByteBuffer
import kotlin.math.roundToInt

private const val SAMPLE_RATE = 48_000

/**
 * What happens to one piece of sound on its way into the file: it becomes stereo at one rate,
 * plays at [speed] without changing its pitch, and is made as loud as [gain] says for each moment,
 * measured from where the piece starts in the finished video.
 */
@OptIn(UnstableApi::class)
internal fun soundFor(speed: Float, gain: ((Long) -> Float)?): List<AudioProcessor> {
    val stereo = ChannelMixingAudioProcessor()
    stereo.putChannelMixingMatrix(ChannelMixingMatrix.create(1, 2))
    stereo.putChannelMixingMatrix(ChannelMixingMatrix.create(2, 2))
    for (channels in 3..8) {
        stereo.putChannelMixingMatrix(ChannelMixingMatrix(channels, 2, ExportPlan.toStereo(channels)))
    }
    val timing = SonicAudioProcessor()
    timing.setOutputSampleRateHz(SAMPLE_RATE)
    if (speed != 1f) timing.setSpeed(speed)
    return listOfNotNull(stereo, timing, gain?.let { GainProcessor(it) })
}

/** Turns the sound up or down, moment by moment. */
@OptIn(UnstableApi::class)
internal class GainProcessor(private val gain: (Long) -> Float) : BaseAudioProcessor() {
    private var frames = 0L

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) {
            throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
        }
        return inputAudioFormat
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val channels = inputAudioFormat.channelCount
        val frameBytes = channels * 2
        val whole = inputBuffer.remaining() / frameBytes
        if (whole == 0) return
        val output = replaceOutputBuffer(whole * frameBytes)
        repeat(whole) {
            val level = gain(frames * 1000 / inputAudioFormat.sampleRate)
            repeat(channels) {
                val sample = (inputBuffer.short * level).roundToInt()
                output.putShort(sample.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort())
            }
            frames++
        }
        output.flip()
    }

    override fun onFlush() {
        frames = 0
    }

    override fun onReset() {
        frames = 0
    }
}
