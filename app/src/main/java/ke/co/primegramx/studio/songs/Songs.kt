package ke.co.primegramx.studio.songs

import java.io.File

/** A song in one of the online lists: shared on Primegram X, or free to use from Wikimedia Commons. */
data class StudioTrack(
    val id: String,
    val title: String,
    val artist: String?,
    val audioUrl: String,
    val seconds: Int?,
    /** The Primegram username of the person who shared it. */
    val sharedBy: String? = null,
    /** The licence a free song is offered under, such as "CC BY 4.0". */
    val licence: String? = null,
    /** The words the licence asks to be shown with the song. Null when it asks for none. */
    val credit: String? = null,
) {
    /** What the project calls the song. */
    val label: String get() = if (artist == null) title else "$title · $artist"
}

sealed interface Page {
    /** [next] is where asking again from further on starts, or null when this is all of them. */
    data class Songs(val tracks: List<StudioTrack>, val next: Int?) : Page
    data object Offline : Page
    /** The phone refuses Studio any connection at all, which lasts until it is restarted. */
    data object Barred : Page
    data object Unavailable : Page
}

sealed interface Download {
    data class Ready(val file: File) : Download
    data object TooBig : Download
    data object NoRoom : Download
    data object Offline : Download
    data object Barred : Download
    data object Unavailable : Download
}

/** Somewhere songs can be searched, heard and fetched. */
interface SongShelf {
    suspend fun songs(search: String, from: Int): Page

    /** Where [track] can be heard, or null when it is kept somewhere Studio doesn't fetch from. */
    fun address(track: StudioTrack): String?

    /** Fetches the song, or hands back the copy already here. [progress] goes from 0 to 1. */
    suspend fun fetch(track: StudioTrack, progress: (Float) -> Unit = {}): Download

    /** The song was put in a project. */
    suspend fun used(track: StudioTrack) {}

    /** The song is now part of a project, or has been given up. */
    fun settle(file: File)

    /** Deletes a fetched file that turned out not to be a song. */
    fun discard(file: File)
}
