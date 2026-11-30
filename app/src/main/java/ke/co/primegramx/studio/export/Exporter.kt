package ke.co.primegramx.studio.export

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.SpeedChangeEffect
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.ExportPlan
import ke.co.primegramx.studio.timeline.ExportQuality
import ke.co.primegramx.studio.timeline.FrameSize
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.SongPart
import ke.co.primegramx.studio.timeline.Timeline
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** The most pictures a second a sped-up clip keeps. */
private const val FRAME_RATE = 30f

/** How long the writer waits for the next piece before giving up. Slow phones need longer than usual. */
private const val PATIENCE_MS = 30_000L

private const val PROGRESS_MS = 250L

/**
 * Makes the finished video: the clips one after another, each trimmed and at its speed, fitted into
 * the project's shape, with the words drawn on top and the song mixed underneath. The result is an
 * H.264 and AAC MP4. The original files are only read.
 */
@OptIn(UnstableApi::class)
class Exporter(private val context: Context) {

    /** Writes [edit] into [target]. Cancelling the coroutine stops the work. */
    suspend fun export(
        edit: Edit,
        size: FrameSize,
        quality: ExportQuality,
        target: File,
        onProgress: (Int) -> Unit = {},
    ): Unit = withContext(Dispatchers.Main) {
        suspendCancellableCoroutine<Unit> { waiting ->
            val settings = VideoEncoderSettings.Builder().setBitrate(quality.bitrate).build()
            val transformer = Transformer.Builder(context)
                .setVideoMimeType(MimeTypes.VIDEO_H264)
                .setAudioMimeType(MimeTypes.AUDIO_AAC)
                .setEncoderFactory(
                    DefaultEncoderFactory.Builder(context).setRequestedVideoEncoderSettings(settings).build(),
                )
                .setMaxDelayBetweenMuxerSamplesMs(PATIENCE_MS)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                        if (waiting.isActive) waiting.resume(Unit)
                    }

                    override fun onError(
                        composition: Composition,
                        exportResult: ExportResult,
                        exportException: ExportException,
                    ) {
                        if (waiting.isActive) waiting.resumeWithException(exportException)
                    }
                })
                .build()
            val main = Handler(Looper.getMainLooper())
            val holder = ProgressHolder()
            val watch = object : Runnable {
                override fun run() {
                    if (!waiting.isActive) return
                    if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
                        onProgress(holder.progress)
                    }
                    main.postDelayed(this, PROGRESS_MS)
                }
            }
            waiting.invokeOnCancellation {
                val stop = Runnable { transformer.cancel() }
                if (Looper.myLooper() == Looper.getMainLooper()) stop.run() else main.post(stop)
            }
            transformer.start(composition(edit, size), target.path)
            main.post(watch)
        }
    }

    private fun composition(edit: Edit, size: FrameSize): Composition {
        var start = 0L
        val video = edit.clips.map { clip ->
            val end = start + Timeline.length(clip)
            video(clip, edit, size, start, end).also { start = end }
        }
        val sequences = mutableListOf(EditedMediaItemSequence.Builder(video).build())
        val music = edit.music
        if (music != null) {
            ExportPlan.song(music, edit.durationMs)?.let { sequences += song(music, it, edit.durationMs) }
        }
        return Composition.Builder(sequences)
            // A video with no sound of its own gets silence, so the song and later clips fit in.
            .experimentalSetForceAudioTrack(true)
            // Brings the brighter colours of HDR phone videos into the range every screen shows.
            .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
            .build()
    }

    private fun video(clip: Clip, edit: Edit, size: FrameSize, fromMs: Long, toMs: Long): EditedMediaItem {
        val pictures = mutableListOf<Effect>()
        if (clip.speed != 1f) pictures += SpeedChangeEffect(clip.speed)
        if (clip.speed > 1f) pictures += FrameDropEffect.createDefaultFrameDropEffect(FRAME_RATE)
        pictures += Presentation.createForWidthAndHeight(size.width, size.height, Presentation.LAYOUT_SCALE_TO_FIT)
        // Comes after the speed change, so the words are timed by the finished video.
        if (ExportPlan.hasText(edit.texts, fromMs, toMs)) {
            pictures += OverlayEffect(listOf<TextureOverlay>(TextBurn(edit.texts, size)))
        }
        val volume = edit.videoVolume.coerceIn(0f, 1f)
        val sound = soundFor(clip.speed, if (volume < 1f) ({ _: Long -> volume }) else null)
        return EditedMediaItem.Builder(piece(clip.uri, clip.trimStartMs, clip.trimEndMs))
            .setEffects(Effects(sound, pictures))
            .build()
    }

    private fun song(music: Music, part: SongPart, durationMs: Long): EditedMediaItemSequence {
        // The same loudness and fades as the preview.
        val loudness = { sinceMs: Long -> Layers.volumeAt(music, part.gapMs + sinceMs, durationMs) }
        val item = EditedMediaItem.Builder(piece(music.uri, part.fromMs, part.toMs))
            // Some song files carry a cover picture, which must not become a second video.
            .setRemoveVideo(true)
            .setEffects(Effects(soundFor(1f, loudness), emptyList()))
            .build()
        val sequence = EditedMediaItemSequence.Builder(emptyList<EditedMediaItem>())
        if (part.gapMs > 0) sequence.addGap(part.gapMs * 1000)
        return sequence.addItem(item).build()
    }

    private fun piece(uri: String, fromMs: Long, toMs: Long): MediaItem =
        MediaItem.Builder()
            .setUri(Uri.parse(uri))
            .setClippingConfiguration(
                MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(fromMs)
                    .setEndPositionMs(toMs)
                    .build(),
            )
            .build()
}
