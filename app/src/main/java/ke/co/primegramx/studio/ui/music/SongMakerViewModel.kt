package ke.co.primegramx.studio.ui.music

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import ke.co.primegramx.studio.StudioApp
import ke.co.primegramx.studio.songs.Composer
import ke.co.primegramx.studio.songs.MadeSongs
import ke.co.primegramx.studio.songs.SongIdea
import ke.co.primegramx.studio.songs.SongStyle
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File
import kotlin.random.Random

/** A song Aurora made, ready to be put on the timeline. */
data class MadeSong(val file: File, val label: String)

data class MakerState(
    val style: SongStyle = SongStyle.AFROBEAT,
    val happy: Boolean = true,
    val bpm: Int = SongStyle.AFROBEAT.bpm,
    /** Which idea this is: another number is another tune. */
    val idea: Int = 1,
    /** True while a song is being made. */
    val making: Boolean = false,
    val playing: Boolean = false,
    /** A short note, such as why a song couldn't be made. */
    val note: String? = null,
    val chosen: MadeSong? = null,
)

/** Aurora's song maker: choosing a kind of song, hearing it, and putting it in the project. */
class SongMakerViewModel(
    private val songs: MadeSongs,
    private val makePlayer: () -> ExoPlayer,
    private val newIdea: () -> Int = { Random.nextInt(1_000, 10_000) },
) : ViewModel() {
    private val mutableState = MutableStateFlow(MakerState(idea = newIdea()))
    val state: StateFlow<MakerState> = mutableState.asStateFlow()

    private var making: Job? = null
    private var player: ExoPlayer? = null

    /** Songs made on this visit that no project holds. */
    private val spare = mutableSetOf<File>()

    fun style(style: SongStyle) = change { it.copy(style = style, bpm = style.bpm) }

    fun mood(happy: Boolean) = change { it.copy(happy = happy) }

    fun speed(bpm: Int) = change { it.copy(bpm = bpm.coerceIn(Composer.MIN_BPM, Composer.MAX_BPM)) }

    fun another() = change { it.copy(idea = newIdea()) }

    /** A different description makes what was being made or heard out of date. */
    private fun change(to: (MakerState) -> MakerState) {
        val next = to(state.value)
        if (next == state.value) return
        making?.cancel()
        player?.stop()
        mutableState.value = next.copy(making = false, playing = false, note = null)
    }

    /** Plays the song, making it first. Stops it when it is playing. [videoMs] is how long the video is. */
    fun listen(videoMs: Long) {
        if (state.value.playing) return stopListening()
        make(videoMs) { song ->
            val current = player ?: makePlayer().also { made ->
                made.setAudioAttributes(
                    AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                    true,
                )
                made.addListener(listener)
                player = made
            }
            mutableState.update { it.copy(playing = true) }
            current.setMediaItem(MediaItem.fromUri(Uri.fromFile(song.file)))
            current.prepare()
            current.play()
        }
    }

    /** Makes the song so that it can be used. */
    fun use(videoMs: Long) {
        stopListening()
        make(videoMs) { song -> mutableState.update { it.copy(chosen = song) } }
    }

    private fun make(videoMs: Long, then: (MadeSong) -> Unit) {
        if (making?.isActive == true) return
        val asked = state.value
        mutableState.update { it.copy(making = true, note = null) }
        making = viewModelScope.launch {
            val file = songs.make(
                SongIdea(asked.style, asked.happy, asked.bpm, length(videoMs), asked.idea),
            )
            mutableState.update { it.copy(making = false) }
            if (file == null) {
                mutableState.update { it.copy(note = "There isn't enough free space on this phone.") }
            } else {
                spare += file
                then(MadeSong(file, "${asked.style.label} idea ${asked.idea} · Aurora"))
            }
        }
    }

    fun stopListening() {
        player?.stop()
        mutableState.update { it.copy(playing = false) }
    }

    private val listener = object : Player.Listener {
        override fun onPlaybackStateChanged(playbackState: Int) {
            if (playbackState == Player.STATE_ENDED) stopListening()
        }

        // Something else took over the sound, such as a phone call.
        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            if (!playWhenReady) stopListening()
        }

        override fun onPlayerError(error: PlaybackException) {
            mutableState.update { it.copy(playing = false, note = "That song couldn't be played.") }
        }
    }

    /** The editor has the chosen song now. */
    fun taken() {
        state.value.chosen?.let { spare -= it.file }
        mutableState.update { it.copy(chosen = null) }
    }

    /** The editor has finished with a made song: [readable] is false when it couldn't be opened. */
    fun placed(file: File, readable: Boolean) = if (readable) songs.settle(file) else songs.discard(file)

    /** Leaves the song maker: stops any sound and lets unused songs be tidied away. */
    fun close() {
        making?.cancel()
        player?.release()
        player = null
        spare.forEach(songs::settle)
        spare.clear()
        mutableState.update { it.copy(making = false, playing = false, note = null, chosen = null) }
    }

    override fun onCleared() = close()

    companion object {
        private const val WITHOUT_VIDEO_MS = 30_000L

        /** As long as the video, within what the song maker can do. */
        fun length(videoMs: Long): Long =
            if (videoMs <= 0) WITHOUT_VIDEO_MS else videoMs.coerceIn(Composer.MIN_LENGTH_MS, Composer.MAX_LENGTH_MS)

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                SongMakerViewModel(app.container.madeSongs, { ExoPlayer.Builder(app).build() })
            }
        }
    }
}
