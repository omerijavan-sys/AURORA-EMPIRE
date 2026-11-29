package ke.co.primegramx.studio.media

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

/**
 * Everything the app does with the phone's video files. Videos stay where they are:
 * the app keeps permission to read the ones the user picked and nothing else.
 */
class MediaAccess(private val context: Context) {
    private val resolver: ContentResolver get() = context.contentResolver

    /** Asks Android to let the app open this video again after a restart. */
    fun keep(uri: Uri) {
        try {
            resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (notOffered: SecurityException) {
            // Some pickers only lend a file while the app is open. It will show as missing later.
        }
    }

    /**
     * Gives back permission for videos no project uses any more. Android limits how many an app
     * may hold, and silently drops old ones when it is full.
     */
    fun releaseAllExcept(used: Set<String>) {
        resolver.persistedUriPermissions
            .filter { it.uri.toString() !in used }
            .forEach {
                try {
                    resolver.releasePersistableUriPermission(it.uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (alreadyGone: SecurityException) {
                    // Nothing to give back.
                }
            }
    }

    /** The video's length, or null when it cannot be read as a video. */
    suspend fun duration(uri: Uri): Long? = withContext(Dispatchers.IO) {
        read(uri) { retriever ->
            if (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) != "yes") {
                null
            } else {
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
            }
        }
    }

    suspend fun exists(uri: Uri): Boolean = withContext(Dispatchers.IO) {
        try {
            resolver.openAssetFileDescriptor(uri, "r")?.use { true } ?: false
        } catch (gone: IOException) {
            false
        } catch (notAllowed: SecurityException) {
            false
        } catch (unknown: IllegalArgumentException) {
            false
        }
    }

    /** Saves the frame at [timeMs] as the project's picture. */
    suspend fun savePicture(uri: Uri, timeMs: Long, target: File): Boolean = withContext(Dispatchers.IO) {
        val frame = read(uri) { it.frame(timeMs, PICTURE_SIZE, MediaMetadataRetriever.OPTION_CLOSEST) }
            ?: return@withContext false
        try {
            target.outputStream().use { frame.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        } catch (full: IOException) {
            target.delete()
            false
        }
    }

    private fun <T> read(uri: Uri, block: (MediaMetadataRetriever) -> T?): T? {
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(context, uri)
            block(retriever)
        } catch (unreadable: RuntimeException) {
            // The retriever reports every problem this way: missing file, no permission, bad data.
            null
        } finally {
            retriever.release()
        }
    }

    private companion object {
        const val PICTURE_SIZE = 540
    }
}

/** A frame scaled to fit inside a square of [size] pixels. */
fun MediaMetadataRetriever.frame(timeMs: Long, size: Int, option: Int): Bitmap? =
    getScaledFrameAtTime(timeMs * 1000, option, size, size)
