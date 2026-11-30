package ke.co.primegramx.studio.ui.music

import android.content.Context
import androidx.annotation.OptIn
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import ke.co.primegramx.studio.AppContainer
import ke.co.primegramx.studio.StudioApp
import ke.co.primegramx.studio.songs.CommonsMusic
import ke.co.primegramx.studio.songs.Download
import ke.co.primegramx.studio.songs.Page
import ke.co.primegramx.studio.songs.SongShelf
import ke.co.primegramx.studio.songs.StudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

/** What a list of songs calls itself, and what it says when there is nothing to show. */
data class ShelfWords(
    val title: String,
    val search: String,
    /** Said when there are no songs and nothing was searched for. */
    val empty: String,
    val offline: String,
    val unavailable: String,
) {
    companion object {
        val PRIMEGRAM = ShelfWords(
            title = "Primegram music",
            search = "Search songs or people",
            empty = "No songs to use yet. On Primegram X, share a song in Sounds and tick " +
                "\"Let people use this in Aurora Studio videos\".",
            offline = "Couldn't reach Primegram. Check your internet.",
            unavailable = "Primegram music isn't available right now. Try again later.",
        )
        val FREE = ShelfWords(
            title = "Free songs",
            search = "Search free songs",
            empty = "No free songs to show. Try searching for a kind of music, such as piano.",
            offline = "Couldn't reach Wikimedia Commons. Check your internet.",
            unavailable = "Free songs aren't available right now. Try again later.",
        )
    }
}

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

/** A list of songs online: searching it, listening, and fetching the one chosen. */
class SongsViewModel(
    private val music: SongShelf,
    val words: ShelfWords,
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
                        next = page.next,
                        answered = true,
                        loading = false,
                    )
                    Page.Offline -> it.failed(from, words.offline)
                    Page.Barred -> it.failed(from, RESTART)
                    Page.Unavailable -> it.failed(from, words.unavailable)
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
            if (got is Download.Ready) appScope.launch { music.used(track) }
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

        val Primegram = factory(ShelfWords.PRIMEGRAM, { it.primegram }) { ExoPlayer.Builder(it).build() }

        val Free = factory(ShelfWords.FREE, { it.freeSongs }, ::namedPlayer)

        /** Wikimedia asks every app that fetches its files to say what it is. */
        @OptIn(UnstableApi::class)
        private fun namedPlayer(context: Context): ExoPlayer {
            val named = DefaultHttpDataSource.Factory().setUserAgent(CommonsMusic.AGENT)
            return ExoPlayer.Builder(context)
                .setMediaSourceFactory(DefaultMediaSourceFactory(context).setDataSourceFactory(named))
                .build()
        }

        private fun factory(
            words: ShelfWords,
            shelf: (AppContainer) -> SongShelf,
            player: (Context) -> ExoPlayer,
        ): ViewModelProvider.Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                SongsViewModel(
                    music = shelf(app.container),
                    words = words,
                    makePlayer = { player(app) },
                    appScope = app.container.scope,
                )
            }
        }
    }
}
