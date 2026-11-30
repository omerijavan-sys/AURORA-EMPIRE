package ke.co.primegramx.studio.songs

import android.net.Uri
import ke.co.primegramx.studio.primegram.open
import ke.co.primegramx.studio.primegram.refusesConnections
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

/**
 * A folder inside Studio for songs that were fetched or made there. Each one is kept for as long as a
 * project or template uses it.
 */
class SongFolder(
    private val folder: File,
    private val largest: Long = LARGEST,
    private val spare: Long = SPARE,
    private val barred: () -> Boolean = ::refusesConnections,
    /** How Studio names itself to the server, where that is asked of apps. */
    private val agent: String? = null,
) {
    /** Songs just brought here that no project holds yet, which tidying must leave alone. */
    private val fresh = mutableSetOf<String>()

    private fun hold(name: String) = synchronized(fresh) { fresh += name }

    private fun release(name: String) = synchronized(fresh) { fresh -= name }

    /** A file name for the song [id] kept at [source]. */
    fun nameFor(id: String, source: URI): String {
        val safe = id.filter { it.isLetterOrDigit() || it == '-' }.take(64)
        val ending = source.path.orEmpty().substringAfterLast('.', "").lowercase()
            .takeIf { it.length in 2..4 && it.all(Char::isLetterOrDigit) }
        // The address is part of the name, so a song that was replaced is fetched again.
        return "$safe-${Integer.toHexString(source.toString().hashCode())}.${ending ?: "mp3"}"
    }

    /** Fetches [source] into the file [name], or hands back the copy already here. */
    suspend fun fetch(name: String, source: URI, progress: (Float) -> Unit): Download = withContext(Dispatchers.IO) {
        val target = File(folder, name)
        hold(name)
        if (target.length() > 0) return@withContext Download.Ready(target)
        folder.mkdirs()
        val part = File(folder, "$name$PART")
        hold(part.name)
        var connection: HttpURLConnection? = null
        try {
            connection = open(URL(source.toASCIIString()))
            if (agent != null) connection.setRequestProperty("User-Agent", agent)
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
            release(part.name)
        }
    }

    /**
     * Makes the file [name] with [write], or hands back the copy already here. Null when it couldn't
     * be written, for instance because the phone is full.
     */
    suspend fun create(name: String, size: Long, write: (File) -> Unit): File? = withContext(Dispatchers.IO) {
        val target = File(folder, name)
        hold(name)
        if (target.length() > 0) return@withContext target
        folder.mkdirs()
        if (folder.usableSpace < spare + size) return@withContext null
        val part = File(folder, "$name$PART")
        hold(part.name)
        try {
            write(part)
            target.takeIf { part.renameTo(it) }
        } catch (failed: IOException) {
            null
        } finally {
            part.delete()
            release(part.name)
        }
    }

    /** The song is now part of a project, or has been given up. */
    fun settle(file: File) {
        release(file.name)
    }

    /** Deletes a file that turned out not to be a song. */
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

    companion object {
        const val LARGEST = 25L * 1024 * 1024
        const val SPARE = 100L * 1024 * 1024
        private const val PIECE = 64 * 1024
        private const val PART = ".part"
    }
}
