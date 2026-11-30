package ke.co.primegramx.studio.ui.music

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
import ke.co.primegramx.studio.primegram.Download
import ke.co.primegramx.studio.primegram.Page
import ke.co.primegramx.studio.primegram.PrimegramMusic
import ke.co.primegramx.studio.primegram.StudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

/** A fetched song, ready to be put on the timeline. */
data class Chosen(val track: StudioTrack, val file: File)

data class LibraryState(
    val search: String = "",
    val tracks: List<StudioTrack> = emptyList(),
    /** True once the server has answered at least once. */
    val answered: Boolean = false,
    val loading: Boolean = false,
    /** Why the songs couldn't be listed. */
    val problem: String? = null,
    /** Where the next page starts, or null when this is all of them. */
    val next: Int? = null,
    /** The song being fetched, and how far along it is. */
    val fetching: String? = null,
    val fetched: Float = 0f,
    /** The song being listened to. */
    val playing: String? = null,
    /** A short note, such as why a song couldn't be fetched. */
    val note: String? = null,
    val chosen: Chosen? = null,
)

/** The list of songs shared on Primegram: searching it, listening, and fetching the one chosen. */
class PrimegramViewModel(
    private val music: PrimegramMusic,
    private val makePlayer: () -> ExoPlayer,
    private val appScope: CoroutineScope,
) : ViewModel() {
    private val mutableState = MutableStateFlow(LibraryState())
    val state: StateFlow<LibraryState> = mutableState.asStateFlow()

    private var listing: Job? = null
    private var fetching: Job? = null
    private var player: ExoPlayer? = null

    /** Asks for the first songs, unless they are here or on their way. */
    fun show() {
        if (!state.value.answered && listing?.isActive != true) load()
    }

    fun search(words: String) {
        if (words == state.value.search) return
        mutableState.update { it.copy(search = words) }
        // Waits for a pause in the typing before asking.
        load(after = TYPING_MS)
    }

    fun retry() = load()

    /** The next page, added below the songs already listed. */
    fun more() {
        val from = state.value.next ?: return
        if (listing?.isActive == true) return
        load(from = from)
    }

    private fun load(from: Int = 0, after: Long = 0) {
        listing?.cancel()
        listing = viewModelScope.launch {
            delay(after)
            mutableState.update { it.copy(loading = true, problem = null) }
            val page = music.songs(state.value.search, from)
            mutableState.update {
                when (page) {
                    is Page.Songs -> it.copy(
                        tracks = if (from == 0) page.tracks else (it.tracks + page.tracks).distinctBy(StudioTrack::id),
                        next = (from + PrimegramMusic.PAGE).takeIf { page.more },
                        answered = true,
                        loading = false,
                    )
                    Page.Offline -> it.failed(from, "Couldn't reach Primegram. Check your internet.")
                    Page.Barred -> it.failed(from, RESTART)
                    Page.Unavailable -> it.failed(from, "Primegram music isn't available right now. Try again later.")
                }
            }
        }
    }

    private fun LibraryState.failed(from: Int, why: String) =
        // A first page that failed leaves nothing to show. A later page keeps what is there.
        if (from == 0) copy(tracks = emptyList(), next = null, loading = false, problem = why)
        else copy(loading = false, note = why)

    /** Plays the song, or stops it when it is the one playing. */
    fun listen(track: StudioTrack) {
        if (state.value.playing == track.id) return stopListening()
        val address = music.address(track) ?: return
        val current = player ?: makePlayer().also { made ->
            made.setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                true,
            )
            made.addListener(listener)
            player = made
        }
        mutableState.update { it.copy(playing = track.id, note = null) }
        current.setMediaItem(MediaItem.fromUri(address))
        current.prepare()
        current.play()
    }

    fun stopListening() {
        player?.stop()
        mutableState.update { it.copy(playing = null) }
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
            mutableState.update { it.copy(playing = null, note = "That song couldn't be played.") }
        }
    }

    /** Fetches the song so that it can be used. */
    fun use(track: StudioTrack) {
        if (fetching?.isActive == true) return
        stopListening()
        mutableState.update { it.copy(fetching = track.id, fetched = 0f, note = null) }
        fetching = viewModelScope.launch {
            val got = music.fetch(track) { part -> mutableState.update { it.copy(fetched = part) } }
            mutableState.update {
                val done = it.copy(fetching = null)
                when (got) {
                    is Download.Ready -> done.copy(chosen = Chosen(track, got.file))
                    Download.TooBig -> done.copy(note = "That song is too big to use. The limit is 25 MB.")
                    Download.NoRoom -> done.copy(note = "There isn't enough free space on this phone.")
                    Download.Offline -> done.copy(note = "The song didn't arrive. Check your internet and try again.")
                    Download.Barred -> done.copy(note = RESTART)
                    Download.Unavailable -> done.copy(note = "That song isn't available any more.")
                }
            }
            if (got is Download.Ready) appScope.launch { music.countPlay(track) }
        }
    }

    /** The editor has the chosen song now. */
    fun taken() = mutableState.update { it.copy(chosen = null) }

    /** The editor has finished with a fetched song: [readable] is false when it wasn't a song after all. */
    fun placed(file: File, readable: Boolean) = if (readable) music.settle(file) else music.discard(file)

    /** Leaves the list: stops any sound and any fetching. */
    fun close() {
        listing?.cancel()
        fetching?.cancel()
        player?.release()
        player = null
        mutableState.value = LibraryState()
    }

    override fun onCleared() = close()

    companion object {
        private const val TYPING_MS = 400L
        private const val RESTART =
            "Your phone isn't letting Studio use the internet yet. Restart the phone once, then try again."

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                PrimegramViewModel(
                    music = app.container.primegram,
                    makePlayer = { ExoPlayer.Builder(app).build() },
                    appScope = app.container.scope,
                )
            }
        }
    }
}
