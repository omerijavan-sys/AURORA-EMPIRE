package ke.co.primegramx.studio.primegram

import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.SocketException
import java.net.URI
import java.net.URISyntaxException
import java.net.URL

/** A song someone shared on Primegram X and let Studio use. */
data class StudioTrack(
    val id: String,
    val title: String,
    val artist: String?,
    val audioUrl: String,
    val seconds: Int?,
    /** The Primegram username of the person who shared it. */
    val sharedBy: String?,
) {
    /** What the project calls the song. */
    val label: String get() = if (artist == null) title else "$title · $artist"
}

sealed interface Page {
    /** [more] is true when asking again from further on may bring more songs. */
    data class Songs(val tracks: List<StudioTrack>, val more: Boolean) : Page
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

/**
 * The songs of Primegram X that their owners let people use in Studio videos. This is the only part of
 * Studio that uses the internet: it asks for the list, fetches the song that was chosen and counts
 * one play for it. Nothing from the phone is sent, apart from the words typed into the search.
 *
 * Chosen songs are kept inside Studio, in [folder], for as long as a project or template uses them.
 */
class PrimegramMusic(
    private val folder: File,
    private val server: String = SERVER,
    private val allowed: (URI) -> Boolean = ::fromPrimegram,
    private val largest: Long = LARGEST,
    private val spare: Long = SPARE,
    private val barred: () -> Boolean = ::refusesConnections,
) {
    /** Songs just fetched that no project holds yet, which tidying must leave alone. */
    private val fresh = mutableSetOf<String>()

    suspend fun songs(search: String, from: Int): Page = withContext(Dispatchers.IO) {
        val ask = JSONObject()
            .put("p_search", search.trim().take(SEARCH_LIMIT))
            .put("p_offset", from)
        try {
            val (status, answer) = call("studio_tracks", ask)
            if (status !in 200..299) return@withContext Page.Unavailable
            val rows = JSONArray(answer)
            Page.Songs(
                tracks = (0 until rows.length()).mapNotNull { track(rows.getJSONObject(it)) },
                more = rows.length() >= PAGE,
            )
        } catch (unreachable: IOException) {
            if (barred()) Page.Barred else Page.Offline
        } catch (unexpected: JSONException) {
            Page.Unavailable
        }
    }

    /** Where [track] can be heard, or null when it is kept somewhere Studio doesn't fetch from. */
    fun address(track: StudioTrack): String? = checked(track.audioUrl)?.toString()

    /** Fetches the song, or hands back the copy already here. [progress] goes from 0 to 1. */
    suspend fun fetch(track: StudioTrack, progress: (Float) -> Unit = {}): Download = withContext(Dispatchers.IO) {
        val source = checked(track.audioUrl) ?: return@withContext Download.Unavailable
        val name = fileName(track, source)
        val target = File(folder, name)
        synchronized(fresh) { fresh += name }
        if (target.length() > 0) return@withContext Download.Ready(target)
        folder.mkdirs()
        val part = File(folder, "$name$PART")
        synchronized(fresh) { fresh += part.name }
        var connection: HttpURLConnection? = null
        try {
            connection = open(URL(source.toASCIIString()))
            if (connection.responseCode != 200) return@withContext Download.Unavailable
            val expected = connection.contentLengthLong
            if (expected > largest) return@withContext Download.TooBig
            var got = 0L
            connection.inputStream.use { input ->
                part.outputStream().use { output ->
                    val buffer = ByteArray(PIECE)
                    while (true) {
                        ensureActive()
                        val read = input.read(buffer)
                        if (read < 0) break
                        got += read
                        if (got > largest) return@withContext Download.TooBig
                        // Leaves the phone room to work.
                        if (folder.usableSpace < spare) return@withContext Download.NoRoom
                        output.write(buffer, 0, read)
                        if (expected > 0) progress((got.toFloat() / expected).coerceAtMost(1f))
                    }
                }
            }
            if (got == 0L || (expected > 0 && got != expected)) return@withContext Download.Offline
            if (!part.renameTo(target)) return@withContext Download.NoRoom
            Download.Ready(target)
        } catch (failed: IOException) {
            when {
                folder.usableSpace < spare -> Download.NoRoom
                barred() -> Download.Barred
                else -> Download.Offline
            }
        } finally {
            connection?.disconnect()
            part.delete()
            synchronized(fresh) { fresh -= part.name }
        }
    }

    /** Tells Primegram the song was used, so its play count goes up. It doesn't matter if this fails. */
    suspend fun countPlay(track: StudioTrack) = withContext(Dispatchers.IO) {
        try {
            call("music_play", JSONObject().put("_id", track.id))
        } catch (unreachable: IOException) {
            // Only a count.
        }
        Unit
    }

    /** The song is now part of a project, or has been given up. */
    fun settle(file: File) {
        synchronized(fresh) { fresh -= file.name }
    }

    /** Deletes a fetched file that turned out not to be a song. */
    fun discard(file: File) {
        file.delete()
        settle(file)
    }

    /** Deletes the songs that nothing uses. [used] holds the addresses projects and templates remember. */
    suspend fun keepOnly(
        used: Set<String>,
        addressOf: (File) -> String = { Uri.fromFile(it).toString() },
    ) = withContext(Dispatchers.IO) {
        folder.listFiles()?.forEach { file ->
            val waiting = synchronized(fresh) { file.name in fresh }
            if (!waiting && addressOf(file) !in used) file.delete()
        }
        Unit
    }

    private fun checked(address: String): URI? = try {
        URI(address.trim().replace(" ", "%20")).takeIf(allowed)
    } catch (broken: URISyntaxException) {
        null
    }

    private fun fileName(track: StudioTrack, source: URI): String {
        val id = track.id.filter { it.isLetterOrDigit() || it == '-' }.take(64)
        val ending = source.path.orEmpty().substringAfterLast('.', "").lowercase()
            .takeIf { it.length in 2..4 && it.all(Char::isLetterOrDigit) }
        // The address is part of the name, so a song that was replaced is fetched again.
        return "$id-${Integer.toHexString(source.toString().hashCode())}.${ending ?: "mp3"}"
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

    private fun call(name: String, body: JSONObject): Pair<Int, String> {
        val connection = open(URL("$server/rest/v1/rpc/$name"))
        try {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("apikey", KEY)
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "application/json")
            connection.outputStream.use { it.write(body.toString().toByteArray()) }
            val status = connection.responseCode
            if (status !in 200..299) return status to ""
            return status to connection.inputStream.use { String(it.upTo(LARGEST_ANSWER), Charsets.UTF_8) }
        } finally {
            connection.disconnect()
        }
    }

    private fun open(url: URL) = (url.openConnection() as HttpURLConnection).apply {
        connectTimeout = WAIT_MS
        readTimeout = WAIT_MS
        // Songs are only fetched from the places checked above, so nothing may send Studio elsewhere.
        instanceFollowRedirects = false
    }

    companion object {
        const val SERVER = "https://nrtvvddlnreqskzqksss.supabase.co"

        /** Primegram's public key. Every Primegram app carries it; what it may do is decided by the server. */
        private const val KEY = "sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI"

        /** The most songs the server sends at once. */
        const val PAGE = 30
        private const val SEARCH_LIMIT = 60
        private const val PIECE = 64 * 1024
        private const val WAIT_MS = 20_000
        private const val LARGEST_ANSWER = 1_000_000
        private const val LARGEST = 25L * 1024 * 1024
        private const val SPARE = 100L * 1024 * 1024
        private const val PART = ".part"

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

/**
 * True when the phone won't let Studio open any connection. Android 10 does that after an update which
 * first asks for the internet, until the phone is restarted. Opening a socket sends nothing.
 */
private fun refusesConnections(): Boolean = try {
    DatagramSocket().close()
    false
} catch (refused: SocketException) {
    refused.message.orEmpty().let { "EPERM" in it || "EACCES" in it }
}

/** The whole answer, unless it is longer than [limit], which no list of songs is. */
private fun InputStream.upTo(limit: Int): ByteArray {
    val all = ByteArrayOutputStream()
    val buffer = ByteArray(8 * 1024)
    while (true) {
        val read = read(buffer)
        if (read < 0) return all.toByteArray()
        all.write(buffer, 0, read)
        if (all.size() > limit) throw IOException("The answer is too long")
    }
}
