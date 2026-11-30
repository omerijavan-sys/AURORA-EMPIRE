package ke.co.primegramx.studio.media

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.SilenceMediaSource
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.Timeline
import kotlin.math.abs

/**
 * Plays the timeline without making a new file: each clip is a window into its original video,
 * played one after another at the clip's own speed. The song plays beside it from a second player
 * that follows the first. Use it from the main thread.
 */
@OptIn(UnstableApi::class)
class PreviewPlayer(context: Context) {
    val player: ExoPlayer = ExoPlayer.Builder(context)
        .setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build(),
            // Pauses other music, and stops for phone calls.
            true,
        )
        .setHandleAudioBecomingNoisy(true)
        .build()

    /** Plays only the project's song. It leaves audio focus to the video player. */
    private val song: ExoPlayer = ExoPlayer.Builder(context)
        .setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build(),
            false,
        )
        .build()

    private val sources = DefaultMediaSourceFactory(context)
    private var clips: List<Clip> = emptyList()
    private var music: Music? = null
    private var songUri: String? = null
    private var songMovedAt = 0L

    /** True while a single original video is shown to choose a trim point. */
    private var showingSource = false

    var onPlayingChanged: (Boolean) -> Unit = {}
    var onFailure: () -> Unit = {}

    init {
        player.addListener(object : Player.Listener {
            override fun onEvents(player: Player, events: Player.Events) {
                if (events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_POSITION_DISCONTINUITY)) {
                    applySpeed()
                }
                if (events.containsAny(Player.EVENT_PLAY_WHEN_READY_CHANGED, Player.EVENT_PLAYBACK_STATE_CHANGED)) {
                    if (!isPlaying) song.pause()
                    onPlayingChanged(isPlaying)
                }
            }

            override fun onPlayerError(error: PlaybackException) = onFailure()
        })
        song.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) = onFailure()
        })
    }

    /** True while the viewer expects pictures to be moving, including short waits for data. */
    val isPlaying: Boolean
        get() = player.playWhenReady &&
            player.playbackState != Player.STATE_ENDED &&
            player.playbackState != Player.STATE_IDLE

    /** Loads the timeline and shows the moment at [positionMs]. Videos in [missing] play as black. */
    fun show(timeline: List<Clip>, missing: Set<String>, positionMs: Long) {
        clips = timeline
        showingSource = false
        player.pause()
        player.setMediaSources(timeline.map { source(it, it.uri in missing) })
        seekTo(positionMs, exact = true)
        player.prepare()
    }

    /** Sets what is heard: the song, and how loud the videos' own sound is. Safe to call often. */
    fun sound(track: Music?, videoVolume: Float, missing: Set<String>) {
        player.volume = videoVolume.coerceIn(0f, 1f)
        val uri = track?.uri?.takeIf { it !in missing }
        if (uri != songUri) {
            songUri = uri
            song.pause()
            if (uri == null) {
                song.clearMediaItems()
            } else {
                song.setMediaItem(MediaItem.fromUri(Uri.parse(uri)))
                song.prepare()
            }
        } else if (track?.timing() != music?.timing()) {
            // Moved or trimmed: it finds its new place the next time it is followed.
            song.pause()
        }
        music = track
    }

    /**
     * Keeps the song in step with the picture. Called many times a second while playing,
     * with the moment on screen.
     */
    fun follow(timeMs: Long) {
        val track = music ?: return
        if (songUri == null) return
        val target = Layers.songTime(track, timeMs)
        // A call or another app borrowing the sound holds the video back; the song waits too.
        val held = player.playbackSuppressionReason != Player.PLAYBACK_SUPPRESSION_REASON_NONE
        if (target == null || showingSource || !isPlaying || held) {
            song.pause()
            return
        }
        song.volume = Layers.volumeAt(track, timeMs, Timeline.duration(clips))
        val now = SystemClock.elapsedRealtime()
        if (!song.playWhenReady) {
            if (player.playbackState != Player.STATE_READY) return
            song.seekTo(target)
            song.play()
            songMovedAt = now
        } else if (song.playbackState == Player.STATE_READY && now - songMovedAt > SETTLE_MS &&
            abs(song.currentPosition - target) > DRIFT_MS
        ) {
            song.seekTo(target)
            songMovedAt = now
        }
    }

    fun seekTo(positionMs: Long, exact: Boolean) {
        if (showingSource) return
        val spot = Timeline.locate(clips, positionMs) ?: return
        // While a finger is moving, nearby frames come up much faster than exact ones.
        player.setSeekParameters(if (exact) SeekParameters.EXACT else SeekParameters.CLOSEST_SYNC)
        player.seekTo(spot.index, spot.sourceOffsetMs)
        applySpeed(spot.index)
    }

    /** The timeline position now being shown. */
    fun positionMs(): Long? {
        if (showingSource || clips.isEmpty()) return null
        val index = player.currentMediaItemIndex
        val clip = clips.getOrNull(index) ?: return null
        val inside = (player.currentPosition / clip.speed.toDouble()).toLong()
        return Timeline.startOf(clips, index) + inside.coerceIn(0, Timeline.length(clip))
    }

    fun play() {
        if (player.playbackState == Player.STATE_IDLE) player.prepare()
        if (songUri != null && song.playbackState == Player.STATE_IDLE) song.prepare()
        player.play()
    }

    fun pause() {
        player.pause()
        song.pause()
    }

    /** Lets go of the phone's video and sound decoders. [show] takes them up again. */
    fun rest() {
        player.stop()
        song.stop()
    }

    /** Shows the whole original video, so any frame can be chosen while trimming. */
    fun showSource(uri: String, timeMs: Long) {
        showingSource = true
        pause()
        player.setPlaybackSpeed(1f)
        player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
        player.setMediaItem(MediaItem.fromUri(Uri.parse(uri)), timeMs)
        player.prepare()
    }

    fun seekSource(timeMs: Long) {
        if (showingSource) player.seekTo(timeMs)
    }

    fun release() {
        player.release()
        song.release()
    }

    /** Only where and which part plays; changing how loud it is needs no jump. */
    private fun Music.timing() = listOf(startMs, trimStartMs, trimEndMs)

    private fun applySpeed(index: Int = player.currentMediaItemIndex) {
        if (showingSource) return
        val speed = clips.getOrNull(index)?.speed ?: return
        if (player.playbackParameters.speed != speed) player.setPlaybackSpeed(speed)
    }

    private fun source(clip: Clip, missing: Boolean): MediaSource {
        if (missing) {
            return SilenceMediaSource((clip.trimEndMs - clip.trimStartMs) * 1000)
        }
        return sources.createMediaSource(
            MediaItem.Builder()
                .setUri(Uri.parse(clip.uri))
                .setClippingConfiguration(
                    MediaItem.ClippingConfiguration.Builder()
                        .setStartPositionMs(clip.trimStartMs)
                        .setEndPositionMs(clip.trimEndMs)
                        .build(),
                )
                .build(),
        )
    }

    private companion object {
        /** How far the song may stray from the picture before it is moved back. */
        const val DRIFT_MS = 220L

        /** Time given to a moved song before it is judged again. */
        const val SETTLE_MS = 1_000L
    }
}
