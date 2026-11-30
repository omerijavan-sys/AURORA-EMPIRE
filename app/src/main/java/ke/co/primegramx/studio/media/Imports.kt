package ke.co.primegramx.studio.media

import android.content.Context
import android.net.Uri
import android.webkit.MimeTypeMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.UUID

/**
 * Videos another app shared to Studio. That app only lends them for a moment, so a copy is kept
 * inside Studio for as long as a project uses it. These copies are left out of the phone's backups.
 */
class Imports(private val context: Context) {
    private val folder: File get() = File(context.noBackupFilesDir, "shared")

    /** Copies being made or not yet in a project, which tidying must leave alone. */
    private val fresh = mutableSetOf<String>()

    sealed interface Result {
        data class Copied(val file: File) : Result
        data object NoRoom : Result
        data object Unreadable : Result
    }

    suspend fun copy(video: Uri): Result = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        folder.mkdirs()
        var file: File? = null
        var copied = false
        try {
            val kind = resolver.getType(video)?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) }
            val target = File(folder, "${UUID.randomUUID()}.${kind ?: "mp4"}")
            file = target
            synchronized(fresh) { fresh += target.name }
            val source = resolver.openInputStream(video) ?: return@withContext Result.Unreadable
            source.use { input ->
                target.outputStream().use { output ->
                    val buffer = ByteArray(PIECE)
                    while (true) {
                        val got = input.read(buffer)
                        if (got < 0) break
                        // Leaves the phone room to work.
                        if (folder.usableSpace < SPARE) return@withContext Result.NoRoom
                        output.write(buffer, 0, got)
                    }
                }
            }
            copied = true
            Result.Copied(target)
        } catch (failed: IOException) {
            if (folder.usableSpace < SPARE) Result.NoRoom else Result.Unreadable
        } catch (notAllowed: SecurityException) {
            Result.Unreadable
        } catch (unknown: IllegalArgumentException) {
            Result.Unreadable
        } finally {
            if (!copied) file?.delete()
        }
    }

    /** The copy is now part of a project, or has been given up. */
    fun settle(file: File) {
        synchronized(fresh) { fresh -= file.name }
    }

    /** Deletes the copies that no project uses. [used] holds the addresses projects remember. */
    suspend fun keepOnly(used: Set<String>) = withContext(Dispatchers.IO) {
        folder.listFiles()?.forEach { file ->
            val waiting = synchronized(fresh) { file.name in fresh }
            if (!waiting && Uri.fromFile(file).toString() !in used) file.delete()
        }
        Unit
    }

    private companion object {
        const val PIECE = 256 * 1024
        const val SPARE = 200L * 1024 * 1024
    }
}
