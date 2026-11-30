package ke.co.primegramx.studio.media

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.timeline.ExportPlan
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

/**
 * Everything the app does with the phone's files. Videos and songs stay where they are:
 * the app keeps permission to read the ones the user picked and nothing else.
 */
class MediaAccess(private val context: Context) {
    private val resolver: ContentResolver get() = context.contentResolver

    /** Asks Android to let the app open this file again after a restart. */
    fun keep(uri: Uri) {
        try {
            resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (notOffered: SecurityException) {
            // Some pickers only lend a file while the app is open. It will show as missing later.
        }
    }

    /**
     * Gives back permission for files no project uses any more. Android limits how many an app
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

    /** The project shape that suits this video, as it is seen when playing. */
    suspend fun shape(uri: Uri): AspectRatio = withContext(Dispatchers.IO) {
        read(uri) { retriever ->
            val number = { key: Int -> retriever.extractMetadata(key)?.toIntOrNull() ?: 0 }
            val width = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)
            val height = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)
            val turned = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) % 180 != 0
            if (turned) ExportPlan.shapeFor(height, width) else ExportPlan.shapeFor(width, height)
        } ?: AspectRatio.PORTRAIT
    }

    /** A song's name and length, or null when it cannot be read as sound. */
    suspend fun song(uri: Uri): Song? = withContext(Dispatchers.IO) {
        val length = read(uri) { retriever ->
            if (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) != "yes") {
                null
            } else {
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()
            }
        } ?: return@withContext null
        Song(fileName(uri)?.substringBeforeLast('.')?.takeIf { it.isNotBlank() } ?: "Song", length)
    }

    /** The words in a small text file, such as subtitles. Null when it can't be read or is far too big. */
    suspend fun text(uri: Uri): String? = withContext(Dispatchers.IO) {
        try {
            resolver.openInputStream(uri)?.use { stream ->
                val bytes = ByteArray(LARGEST_TEXT + 1)
                var length = 0
                while (length < bytes.size) {
                    val got = stream.read(bytes, length, bytes.size - length)
                    if (got < 0) break
                    length += got
                }
                if (length > LARGEST_TEXT) null else decode(bytes.copyOf(length))
            }
        } catch (gone: IOException) {
            null
        } catch (notAllowed: SecurityException) {
            null
        }
    }

    /** Most files are UTF-8; subtitle tools on Windows sometimes write UTF-16. */
    private fun decode(bytes: ByteArray): String {
        val utf16 = bytes.size >= 2 &&
            ((bytes[0] == 0xFF.toByte() && bytes[1] == 0xFE.toByte()) ||
                (bytes[0] == 0xFE.toByte() && bytes[1] == 0xFF.toByte()))
        return String(bytes, if (utf16) Charsets.UTF_16 else Charsets.UTF_8)
    }

    private fun fileName(uri: Uri): String? = try {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }
    } catch (notAllowed: SecurityException) {
        null
    } catch (unknown: IllegalArgumentException) {
        null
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
        const val LARGEST_TEXT = 1_000_000
    }
}

data class Song(val title: String, val durationMs: Long)

/** A frame scaled to fit inside a square of [size] pixels. */
fun MediaMetadataRetriever.frame(timeMs: Long, size: Int, option: Int): Bitmap? =
    getScaledFrameAtTime(timeMs * 1000, option, size, size)
