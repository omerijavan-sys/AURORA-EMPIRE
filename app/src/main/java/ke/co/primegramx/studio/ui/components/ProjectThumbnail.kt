package ke.co.primegramx.studio.ui.components

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import ke.co.primegramx.studio.data.Project
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Keeps recently shown pictures in memory, so scrolling the list never reads the same file twice. */
private object ThumbnailCache {
    private const val TARGET_SIDE = 480
    private val memory = object : LruCache<String, ImageBitmap>(16 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.asAndroidBitmap().allocationByteCount
    }

    fun get(path: String): ImageBitmap? = memory.get(path)

    suspend fun load(path: String): ImageBitmap? = get(path) ?: withContext(Dispatchers.IO) {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= TARGET_SIDE) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        BitmapFactory.decodeFile(path, options)?.asImageBitmap()?.also { memory.put(path, it) }
    }
}

/** The project's picture, or its template artwork while it has none. */
// Lint misreads this: the value is assigned inside produceState.
@Suppress("ProduceStateDoesNotAssignValue")
@Composable
fun ProjectThumbnail(project: Project, modifier: Modifier = Modifier) {
    val path = project.thumbnailPath
    val picture by produceState(initialValue = path?.let(ThumbnailCache::get), path) {
        value = path?.let { ThumbnailCache.load(it) }
    }
    Box(modifier) {
        val shown = picture
        if (shown != null) {
            Image(shown, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        } else {
            TemplateArt(project.template, Modifier.fillMaxSize())
        }
    }
}
