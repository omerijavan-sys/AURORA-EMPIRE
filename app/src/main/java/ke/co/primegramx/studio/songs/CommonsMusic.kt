package ke.co.primegramx.studio.songs

import android.net.Uri
import ke.co.primegramx.studio.primegram.open
import ke.co.primegramx.studio.primegram.refusesConnections
import ke.co.primegramx.studio.primegram.upTo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.URI
import java.net.URISyntaxException
import java.net.URL
import java.net.URLEncoder
import kotlin.math.roundToInt

/**
 * Free songs from Wikimedia Commons, the library behind Wikipedia. Only songs anyone may put in a video
 * are listed: those with no conditions, and those that ask for their maker to be named. Nothing from the
 * phone is sent, apart from the words typed into the search.
 *
 * Chosen songs are kept inside Studio, in [folder], for as long as a project or template uses them.
 */
class CommonsMusic(
    folder: File,
    private val address: String = ADDRESS,
    private val allowed: (URI) -> Boolean = ::fromWikimedia,
    largest: Long = SongFolder.LARGEST,
    spare: Long = SongFolder.SPARE,
    private val barred: () -> Boolean = ::refusesConnections,
) : SongShelf {
    private val largestSong = largest
    private val kept = SongFolder(folder, largest, spare, barred, AGENT)

    override suspend fun songs(search: String, from: Int): Page = withContext(Dispatchers.IO) {
        val words = words(search)
        try {
            var page = batch(words, from) ?: return@withContext Page.Unavailable
            var asked = 1
            // A batch can hold nothing Studio may use, so a few more are looked through.
            while (page.tracks.isEmpty() && asked < MOST_ASKS) {
                val next = page.next ?: break
                page = batch(words, next) ?: return@withContext Page.Unavailable
                asked++
            }
            page
        } catch (unreachable: IOException) {
            if (barred()) Page.Barred else Page.Offline
        } catch (unexpected: JSONException) {
            Page.Unavailable
        }
    }

    /** One batch of the search's answers, or null when Commons wouldn't give it. */
    private fun batch(words: String, from: Int): Page.Songs? {
        val answer = ask(words, from) ?: return null
        val next = answer.optJSONObject("continue")?.optInt("gsroffset", 0)?.takeIf { it > from }
        return Page.Songs(read(answer), next)
    }

    override fun address(track: StudioTrack): String? = checked(track.audioUrl)?.toString()

    override suspend fun fetch(track: StudioTrack, progress: (Float) -> Unit): Download {
        val source = checked(track.audioUrl) ?: return Download.Unavailable
        return kept.fetch(kept.nameFor(track.id, source), source, progress)
    }

    override fun settle(file: File) = kept.settle(file)

    override fun discard(file: File) = kept.discard(file)

    /** Deletes the songs that nothing uses. [used] holds the addresses projects and templates remember. */
    suspend fun keepOnly(used: Set<String>, addressOf: (File) -> String = { Uri.fromFile(it).toString() }) =
        kept.keepOnly(used, addressOf)

    /** What is typed, without the marks the search would read as commands. */
    private fun words(search: String): String = search
        .map { if (it.isLetterOrDigit() || it == '\'' || it == '&') it else ' ' }
        .joinToString("")
        .replace(Regex(" +"), " ")
        .trim()
        .take(SEARCH_LIMIT)
        .ifEmpty { BEFORE_ANYTHING_IS_TYPED }

    private fun ask(words: String, from: Int): JSONObject? {
        val asking = listOf(
            "action" to "query",
            "format" to "json",
            "formatversion" to "2",
            "generator" to "search",
            "gsrsearch" to "$words filetype:audio filesize:>$SMALLEST_KB",
            "gsrnamespace" to "6",
            "gsrlimit" to BATCH.toString(),
            "gsroffset" to from.toString(),
            "prop" to "imageinfo",
            "iiprop" to "url|size|mime|extmetadata",
            "iiextmetadatafilter" to "LicenseShortName|Artist|Attribution|ObjectName|Restrictions|NonFree",
        ).joinToString("&") { (name, value) -> "$name=${URLEncoder.encode(value, "UTF-8")}" }
        val connection = open(URL("$address?$asking"))
        try {
            connection.setRequestProperty("User-Agent", AGENT)
            connection.setRequestProperty("Accept", "application/json")
            if (connection.responseCode != 200) return null
            val answer = connection.inputStream.use { String(it.upTo(LARGEST_ANSWER), Charsets.UTF_8) }
            return JSONObject(answer).takeUnless { it.has("error") }
        } finally {
            connection.disconnect()
        }
    }

    private fun read(answer: JSONObject): List<StudioTrack> {
        // With nothing found there is no list at all.
        val pages = answer.optJSONObject("query")?.optJSONArray("pages") ?: return emptyList()
        return (0 until pages.length())
            .map { pages.getJSONObject(it) }
            .sortedBy { it.optInt("index", Int.MAX_VALUE) }
            .mapNotNull(::track)
    }

    private fun track(page: JSONObject): StudioTrack? {
        val file = page.optJSONArray("imageinfo")?.optJSONObject(0) ?: return null
        val about = file.optJSONObject("extmetadata") ?: return null
        fun said(key: String): String? = about.optJSONObject(key)?.let { plain(it.optString("value")) }

        if (file.optString("mime") !in PLAYABLE) return null
        val seconds = file.optDouble("duration", 0.0)
        if (seconds.isNaN() || seconds < SHORTEST_SECONDS) return null
        if (file.optLong("size", 0) !in 1..largestSong) return null
        // Some works carry limits of their own beside the licence, such as a trademark.
        if (said("Restrictions") != null || said("NonFree")?.lowercase() == "true") return null
        val licence = said("LicenseShortName") ?: return null
        val terms = terms(licence) ?: return null
        val address = file.optString("url").substringBefore('?')
        if (checked(address) == null) return null
        val id = page.optLong("pageid", 0).takeIf { it > 0 } ?: return null

        val title = (said("ObjectName") ?: named(page.optString("title")))?.take(MOST_TITLE) ?: "Song"
        val maker = (said("Attribution") ?: said("Artist"))
            ?.takeUnless { it.lowercase().startsWith("unknown") }
            ?.take(MOST_MAKER)
        // A song that asks for its maker to be named can't be offered when nobody says who that is.
        if (terms == Terms.NAME_THE_MAKER && maker == null) return null
        return StudioTrack(
            id = "commons-$id",
            title = title,
            artist = maker,
            audioUrl = address,
            seconds = seconds.roundToInt(),
            licence = licence,
            credit = if (terms == Terms.NAME_THE_MAKER) "Music: “$title” by $maker ($licence)" else null,
        )
    }

    private fun checked(address: String): URI? = try {
        URI(address.trim().replace(" ", "%20")).takeIf(allowed)
    } catch (broken: URISyntaxException) {
        null
    }

    /** What a licence asks of someone who puts the song in a video. */
    enum class Terms { NOTHING, NAME_THE_MAKER }

    companion object {
        const val ADDRESS = "https://commons.wikimedia.org/w/api.php"

        /** Wikimedia asks every app to say what it is and how to reach whoever made it. */
        const val AGENT = "AuroraStudio/0.6 (https://aurora-empire.vercel.app/; support@primegramx.co.ke) Android"

        private const val FILES = "upload.wikimedia.org"
        private const val BATCH = 30
        private const val MOST_ASKS = 3
        private const val SMALLEST_KB = 300
        private const val SHORTEST_SECONDS = 20.0
        private const val SEARCH_LIMIT = 60

        /** "music" on its own also brings up interviews and talks about music. */
        private const val BEFORE_ANYTHING_IS_TYPED = "instrumental"
        private const val MOST_TITLE = 70
        private const val MOST_MAKER = 60
        private const val LARGEST_ANSWER = 3_000_000

        private val PLAYABLE = setOf(
            "audio/mpeg", "audio/ogg", "application/ogg", "audio/wav", "audio/x-wav", "audio/flac", "audio/x-flac",
        )

        private val NAMED = Regex("CC BY [1-4]\\.[0-9]( [a-z]{2,6})?", RegexOption.IGNORE_CASE)
        private val GIVEN = Regex("CC0( 1\\.0)?|Public domain", RegexOption.IGNORE_CASE)

        /**
         * What the licence called [name] asks for. Null for every other licence, including those that
         * forbid selling or changing the work or that the whole video would then have to be shared under.
         */
        fun terms(name: String): Terms? = when {
            GIVEN.matches(name) -> Terms.NOTHING
            NAMED.matches(name) -> Terms.NAME_THE_MAKER
            else -> null
        }

        /** True for the place Wikimedia keeps its files. */
        fun fromWikimedia(address: URI): Boolean =
            address.scheme == "https" && address.rawUserInfo == null &&
                (address.port == -1 || address.port == 443) && address.host == FILES

        private val HIDDEN = Regex(
            "<(\\w+)[^>]*display:\\s*none[^>]*>.*?</\\1>",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL),
        )
        private val UNSEEN = Regex(
            "<(style|script)\\b.*?</\\1>",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL),
        )
        private val TAG = Regex("<[^>]*>")
        private val ENTITY = Regex("&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,8});")
        private val SPACE = Regex("[\\s\\p{Cc}\\u00A0\\u2028\\u2029]+")
        private val NAMES = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ")

        /** The words of a piece of web page, or null when there are none. */
        fun plain(html: String): String? {
            val words = html.replace(HIDDEN, " ").replace(UNSEEN, " ").replace(TAG, " ")
                .replace(ENTITY) { found ->
                    val name = found.groupValues[1]
                    val code = when {
                        name.startsWith("#x") -> name.drop(2).toIntOrNull(16)
                        name.startsWith("#") -> name.drop(1).toIntOrNull()
                        else -> null
                    }
                    when {
                        code != null && Character.isValidCodePoint(code) -> String(Character.toChars(code))
                        else -> NAMES[name] ?: found.value
                    }
                }
            return words.replace(SPACE, " ").trim().ifEmpty { null }
        }

        /** A file's own name as a title: without "File:" and the ending. */
        private fun named(file: String): String? =
            file.removePrefix("File:").substringBeforeLast('.').replace('_', ' ').trim().ifEmpty { null }
    }
}
