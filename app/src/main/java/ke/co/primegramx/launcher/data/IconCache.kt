package ke.co.primegramx.launcher.data

import android.content.Context
import android.content.pm.LauncherApps
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.os.Process
import android.util.LruCache
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.graphics.drawable.toBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Immutable
data class IconStyle(val pack: String = "", val shape: IconShape = IconShape.System, val rim: Boolean = false)

/** Icons are drawn once, off the main thread, and kept within an eighth of the app's memory. */
class IconCache(private val context: Context, private val packs: IconPackRepository) {
    private val launcherApps = context.getSystemService(LauncherApps::class.java)

    private val cache = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 8 / 1024).toInt()) {
        override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount / 1024
    }

    /** Compose state: changing it redraws every icon on screen. */
    var style by mutableStateOf(IconStyle())
        private set

    fun applyStyle(new: IconStyle) {
        if (new == style) return
        packs.forget()
        cache.evictAll()
        style = new
    }

    private fun cacheKey(app: AppInfo, sizePx: Int, style: IconStyle) =
        "${app.key}@$sizePx@${app.revision}@${style.shape}@${style.rim}@${style.pack}"

    fun peek(app: AppInfo, sizePx: Int, style: IconStyle): ImageBitmap? =
        cache.get(cacheKey(app, sizePx, style))?.asImageBitmap()

    suspend fun load(app: AppInfo, sizePx: Int, style: IconStyle): ImageBitmap? =
        peek(app, sizePx, style) ?: withContext(Dispatchers.IO) {
            runCatching {
                draw(app, sizePx, style)
                    ?.also { cache.put(cacheKey(app, sizePx, style), it) }
                    ?.asImageBitmap()
            }.getOrNull()
        }

    private fun draw(app: AppInfo, sizePx: Int, style: IconStyle): Bitmap? {
        val info = launcherApps.getActivityList(app.packageName, app.user)
            .firstOrNull { it.componentName == app.component } ?: return null
        val fromPack = if (style.pack.isEmpty()) null else packs.icon(style.pack, app.component)
        val icon = fromPack ?: info.getIcon(0)
        // A pack's icons already have their own shape.
        val bitmap = if (fromPack == null && style.shape != IconShape.System) {
            IconShapes.render(icon, style.shape, sizePx, style.rim)
        } else {
            icon.toBitmap(sizePx, sizePx)
        }
        if (app.user == Process.myUserHandle()) return bitmap
        // Adds the work-profile badge.
        return context.packageManager
            .getUserBadgedIcon(BitmapDrawable(context.resources, bitmap), app.user)
            .toBitmap(sizePx, sizePx)
    }

    fun evict(packageName: String) {
        packs.forget()
        cache.snapshot().keys.filter { it.startsWith("$packageName/") }.forEach { cache.remove(it) }
    }
}
