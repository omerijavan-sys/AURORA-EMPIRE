package ke.co.primegramx.studio.primegram

import android.net.Uri
import ke.co.primegramx.studio.songs.Download
import ke.co.primegramx.studio.songs.Page
import ke.co.primegramx.studio.songs.SongFolder
import ke.co.primegramx.studio.songs.SongShelf
import ke.co.primegramx.studio.songs.StudioTrack
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.URI
import java.net.URISyntaxException

/**
 * The songs of Primegram X that their owners let people use in Studio videos: asks for the list,
 * fetches the song that was chosen and counts one play for it. Nothing from the phone is sent,
 * apart from the words typed into the search.
 *
 * Chosen songs are kept inside Studio, in [folder], for as long as a project or template uses them.
 */
class PrimegramMusic(
    folder: File,
    server: String = PrimegramServer.ADDRESS,
    private val allowed: (URI) -> Boolean = ::fromPrimegram,
    largest: Long = SongFolder.LARGEST,
    spare: Long = SongFolder.SPARE,
    private val barred: () -> Boolean = ::refusesConnections,
) : SongShelf {
    private val primegram = PrimegramServer(server, barred)
    private val kept = SongFolder(folder, largest, spare, barred)

    override suspend fun songs(search: String, from: Int): Page = withContext(Dispatchers.IO) {
        val ask = JSONObject()
            .put("p_search", search.trim().take(SEARCH_LIMIT))
            .put("p_offset", from)
        try {
            val answer = primegram.call("studio_tracks", ask)
            if (!answer.ok) return@withContext Page.Unavailable
            val rows = JSONArray(answer.text)
            Page.Songs(
                tracks = (0 until rows.length()).mapNotNull { track(rows.getJSONObject(it)) },
                next = (from + PAGE).takeIf { rows.length() >= PAGE },
            )
        } catch (unreachable: IOException) {
            if (barred()) Page.Barred else Page.Offline
        } catch (unexpected: JSONException) {
            Page.Unavailable
        }
    }

    override fun address(track: StudioTrack): String? = checked(track.audioUrl)?.toString()

    override suspend fun fetch(track: StudioTrack, progress: (Float) -> Unit): Download {
        val source = checked(track.audioUrl) ?: return Download.Unavailable
        return kept.fetch(kept.nameFor(track.id, source), source, progress)
    }

    /** Tells Primegram the song was used, so its play count goes up. It doesn't matter if this fails. */
    override suspend fun used(track: StudioTrack) = withContext(Dispatchers.IO) {
        try {
            primegram.call("music_play", JSONObject().put("_id", track.id))
        } catch (unreachable: IOException) {
            // Only a count.
        }
        Unit
    }

    override fun settle(file: File) = kept.settle(file)

    override fun discard(file: File) = kept.discard(file)

    /** Deletes the songs that nothing uses. [used] holds the addresses projects and templates remember. */
    suspend fun keepOnly(used: Set<String>, addressOf: (File) -> String = { Uri.fromFile(it).toString() }) =
        kept.keepOnly(used, addressOf)

    private fun checked(address: String): URI? = try {
        URI(address.trim().replace(" ", "%20")).takeIf(allowed)
    } catch (broken: URISyntaxException) {
        null
    }

    private fun track(row: JSONObject): StudioTrack? {
        fun words(key: String) = if (row.isNull(key)) null else row.optString(key).trim().ifEmpty { null }
        val track = StudioTrack(
            id = words("id") ?: return null,
            title = words("title") ?: "Song",
            artist = words("artist"),
            audioUrl = words("audio_url") ?: return null,
            seconds = row.optInt("duration", 0).takeIf { it > 0 },
            sharedBy = words("uploader"),
        )
        // A song Studio can't fetch is not offered at all.
        return track.takeIf { checked(it.audioUrl) != null }
    }

    companion object {
        /** The most songs the server sends at once. */
        const val PAGE = 30
        private const val SEARCH_LIMIT = 60

        private const val FILES = "pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev"
        private const val STORAGE = "nrtvvddlnreqskzqksss.supabase.co"

        /** True for the two places Primegram keeps songs. */
        fun fromPrimegram(address: URI): Boolean {
            if (address.scheme != "https" || address.rawUserInfo != null) return false
            if (address.port != -1 && address.port != 443) return false
            return when (address.host) {
                FILES -> true
                STORAGE -> address.path.orEmpty().startsWith("/storage/v1/object/public/")
                else -> false
            }
        }
    }
}

