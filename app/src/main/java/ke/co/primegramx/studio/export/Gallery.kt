package ke.co.primegramx.studio.export

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.provider.MediaStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

/** Puts finished videos where the phone's gallery shows them. Adding your own needs no permission. */
class Gallery(private val context: Context) {

    suspend fun save(video: File, name: String): Uri = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, name)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, FOLDER)
            // Hidden from other apps until it is complete.
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val place = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val saved = resolver.insert(place, values) ?: throw IOException("The phone would not take the video")
        var complete = false
        try {
            val out = resolver.openOutputStream(saved) ?: throw IOException("The new video can't be written")
            out.use { target -> video.inputStream().use { it.copyTo(target) } }
            val done = ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
            resolver.update(saved, done, null, null)
            complete = true
            saved
        } finally {
            if (!complete) resolver.delete(saved, null, null)
        }
    }

    companion object {
        const val FOLDER = "Movies/Aurora Studio"
    }
}
