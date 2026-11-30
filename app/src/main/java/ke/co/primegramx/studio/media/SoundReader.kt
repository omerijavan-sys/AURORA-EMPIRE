package ke.co.primegramx.studio.media

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.SongBeats
import ke.co.primegramx.studio.timeline.BeatDetector
import ke.co.primegramx.studio.timeline.Speech
import ke.co.primegramx.studio.timeline.Timeline
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.IOException
import java.nio.ByteOrder
import kotlin.coroutines.coroutineContext

/** Listens to the sound inside a file, to find beats and talking. Nothing leaves the phone. */
class SoundReader(private val context: Context) {

    /** Where the beats fall in the first minutes of a song. Null when the file's sound can't be read. */
    suspend fun beats(uri: String, durationMs: Long): SongBeats? = withContext(Dispatchers.Default) {
        var detector: BeatDetector? = null
        var firstMs = 0L
        val heard = read(Uri.parse(uri), 0, durationMs.coerceAtMost(LONGEST_SONG_MS)) { samples, count, rate, timeMs ->
            val listening = detector ?: BeatDetector(rate).also {
                detector = it
                firstMs = timeMs
            }
            listening.add(samples, count)
        }
        if (!heard) return@withContext null
        val beat = detector?.finish() ?: return@withContext null
        SongBeats.of(uri, beat.bpm, beat.moments.map { it + firstMs })
    }

    /** The stretches of the timeline where the videos are clearly louder than usual: mostly talking. */
    suspend fun speech(clips: List<Clip>, missing: Set<String>): List<LongRange> = withContext(Dispatchers.Default) {
        val slots = (Timeline.duration(clips) / STEP_MS).toInt() + 1
        val squares = DoubleArray(slots)
        val counts = IntArray(slots)
        var start = 0L
        for (clip in clips) {
            if (clip.uri !in missing) {
                val clipStart = start
                read(Uri.parse(clip.uri), clip.trimStartMs, clip.trimEndMs) { samples, count, rate, timeMs ->
                    val perMs = rate / 1000.0
                    for (i in 0 until count) {
                        val inVideo = timeMs + i / perMs - clip.trimStartMs
                        if (inVideo < 0) continue
                        val slot = ((clipStart + inVideo / clip.speed) / STEP_MS).toInt()
                        if (slot >= slots) break
                        squares[slot] += (samples[i] * samples[i]).toDouble()
                        counts[slot]++
                    }
                }
            }
            start += Timeline.length(clip)
        }
        // Slowed-down video leaves some slots without a sample of their own; they take the one before.
        var last = Speech.decibels(0.0)
        val levels = FloatArray(slots) { slot ->
            if (counts[slot] > 0) last = Speech.decibels(squares[slot] / counts[slot])
            last
        }
        Speech.spans(levels, STEP_MS)
    }

    /**
     * Calls [heard] with the sound between [fromMs] and [toMs], mixed down to one channel,
     * a piece at a time. False when there is no sound that can be read.
     */
    private suspend fun read(
        uri: Uri,
        fromMs: Long,
        toMs: Long,
        heard: (samples: FloatArray, count: Int, sampleRate: Int, timeMs: Long) -> Unit,
    ): Boolean {
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        return try {
            extractor.setDataSource(context, uri, null)
            val track = (0 until extractor.trackCount).firstOrNull {
                extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
            } ?: return false
            extractor.selectTrack(track)
            val format = extractor.getTrackFormat(track)
            extractor.seekTo(fromMs * 1000, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            val codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
            decoder = codec
            codec.configure(format, null, null, 0)
            codec.start()
            decode(extractor, codec, format, fromMs, toMs, heard)
        } catch (unreadable: IOException) {
            false
        } catch (notAllowed: SecurityException) {
            false
        } catch (unsupported: IllegalArgumentException) {
            false
        } catch (failed: IllegalStateException) {
            // Includes MediaCodec.CodecException.
            false
        } finally {
            decoder?.release()
            extractor.release()
        }
    }

    private suspend fun decode(
        extractor: MediaExtractor,
        codec: MediaCodec,
        input: MediaFormat,
        fromMs: Long,
        toMs: Long,
        heard: (FloatArray, Int, Int, Long) -> Unit,
    ): Boolean {
        var shape = Shape(input)
        var samples = FloatArray(0)
        val info = MediaCodec.BufferInfo()
        var fed = false
        var any = false
        var waits = 0
        while (waits < PATIENCE) {
            coroutineContext.ensureActive()
            if (!fed) {
                val index = codec.dequeueInputBuffer(WAIT_US)
                if (index >= 0) {
                    val size = extractor.readSampleData(codec.getInputBuffer(index)!!, 0)
                    if (size < 0 || extractor.sampleTime > toMs * 1000) {
                        codec.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        fed = true
                    } else {
                        codec.queueInputBuffer(index, 0, size, extractor.sampleTime, 0)
                        extractor.advance()
                    }
                }
            }
            val index = codec.dequeueOutputBuffer(info, WAIT_US)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                shape = Shape(codec.outputFormat)
            } else if (index >= 0) {
                waits = 0
                val timeMs = info.presentationTimeUs / 1000
                if (info.size > 0 && timeMs < toMs) {
                    val buffer = codec.getOutputBuffer(index)!!.order(ByteOrder.nativeOrder())
                    buffer.position(info.offset)
                    buffer.limit(info.offset + info.size)
                    val frames = info.size / (shape.channels * if (shape.float) 4 else 2)
                    if (samples.size < frames) samples = FloatArray(frames)
                    if (shape.float) {
                        val values = buffer.asFloatBuffer()
                        for (i in 0 until frames) {
                            var sum = 0f
                            repeat(shape.channels) { sum += values.get() }
                            samples[i] = sum / shape.channels
                        }
                    } else {
                        val values = buffer.asShortBuffer()
                        for (i in 0 until frames) {
                            var sum = 0
                            repeat(shape.channels) { sum += values.get() }
                            samples[i] = sum / (shape.channels * 32768f)
                        }
                    }
                    // A little before the start comes along with the nearest place to begin reading.
                    if (timeMs + frames * 1000L / shape.rate > fromMs) {
                        heard(samples, frames, shape.rate, timeMs)
                        any = true
                    }
                }
                codec.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return any
            } else if (fed) {
                waits++
            }
        }
        return any
    }

    private class Shape(format: MediaFormat) {
        val rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
        val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceAtLeast(1)
        val float = format.containsKey(MediaFormat.KEY_PCM_ENCODING) &&
            format.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
    }

    private companion object {
        const val STEP_MS = 20L
        const val LONGEST_SONG_MS = 10 * 60_000L
        const val WAIT_US = 5_000L

        /** How many empty waits at the end before giving up on a decoder that never says it is done. */
        const val PATIENCE = 400
    }
}
