package ke.co.primegramx.studio.media

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * The small pictures along a clip on the timeline.
 * One video is read at a time, so loading them never competes with playback for the decoder.
 */
class FrameStrip(private val context: Context) {
    private val cache = object : LruCache<String, Bitmap>(CACHE_KB) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount / 1024
    }
    private val lock = Mutex()
    private var retriever: MediaMetadataRetriever? = null
    private var open: String? = null

    fun cached(uri: String, timeMs: Long): Bitmap? = cache.get(key(uri, timeMs))

    suspend fun load(uri: String, timeMs: Long): Bitmap? {
        cached(uri, timeMs)?.let { return it }
        return lock.withLock {
            cached(uri, timeMs) ?: withContext(Dispatchers.IO) {
                try {
                    retrieverFor(uri)
                        .frame(timeMs, FRAME_SIZE, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        ?.also { cache.put(key(uri, timeMs), it) }
                } catch (unreadable: RuntimeException) {
                    close()
                    null
                }
            }
        }
    }

    /** Frees the open video. The pictures already made are kept. */
    suspend fun release() = lock.withLock { close() }

    private fun retrieverFor(uri: String): MediaMetadataRetriever {
        retriever?.let { if (open == uri) return it }
        close()
        return MediaMetadataRetriever().also {
            retriever = it
            it.setDataSource(context, Uri.parse(uri))
            open = uri
        }
    }

    private fun close() {
        retriever?.release()
        retriever = null
        open = null
    }

    private fun key(uri: String, timeMs: Long) = "$uri@$timeMs"

    private companion object {
        const val CACHE_KB = 24 * 1024
        const val FRAME_SIZE = 160
    }
}
