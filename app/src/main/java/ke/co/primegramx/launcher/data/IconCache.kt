package ke.co.primegramx.launcher.data

import android.content.Context
import android.content.pm.LauncherApps
import android.graphics.Bitmap
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.graphics.drawable.toBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Icons are drawn once, off the main thread, and kept within an eighth of the app's memory. */
class IconCache(context: Context) {
    private val launcherApps = context.getSystemService(LauncherApps::class.java)

    private val cache = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 8 / 1024).toInt()) {
        override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount / 1024
    }

    private fun cacheKey(app: AppInfo, sizePx: Int) = "${app.key}@$sizePx"

    fun peek(app: AppInfo, sizePx: Int): ImageBitmap? = cache.get(cacheKey(app, sizePx))?.asImageBitmap()

    suspend fun load(app: AppInfo, sizePx: Int): ImageBitmap? = peek(app, sizePx) ?: withContext(Dispatchers.IO) {
        runCatching {
            launcherApps.getActivityList(app.packageName, app.user)
                .firstOrNull { it.componentName == app.component }
                ?.getBadgedIcon(0) // includes the work-profile badge
                ?.toBitmap(sizePx, sizePx)
                ?.also { cache.put(cacheKey(app, sizePx), it) }
                ?.asImageBitmap()
        }.getOrNull()
    }

    fun evict(packageName: String) {
        cache.snapshot().keys.filter { it.startsWith("$packageName/") }.forEach { cache.remove(it) }
    }
}
