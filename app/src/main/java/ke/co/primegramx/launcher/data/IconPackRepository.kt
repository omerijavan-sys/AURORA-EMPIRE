package ke.co.primegramx.launcher.data

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Resources
import android.graphics.drawable.Drawable
import androidx.compose.runtime.Immutable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory

@Immutable
data class IconPack(val packageName: String, val label: String)

/** Reads icon packs made for ADW, Nova and similar launchers (the common appfilter.xml format). */
class IconPackRepository(private val context: Context) {

    private class Loaded(val packageName: String, val resources: Resources, val icons: Map<String, String>)

    private var loaded: Loaded? = null

    suspend fun installed(): List<IconPack> = withContext(Dispatchers.IO) {
        val intents = listOf(
            Intent("org.adw.launcher.THEMES"),
            Intent("com.novalauncher.THEME"),
            Intent("com.gau.go.launcherex.theme"),
        )
        intents.flatMap { context.packageManager.queryIntentActivities(it, 0) }
            .map { it.activityInfo.applicationInfo }
            .distinctBy { it.packageName }
            .map { IconPack(it.packageName, context.packageManager.getApplicationLabel(it).toString()) }
            .sortedBy { it.label.lowercase() }
    }

    /** The pack's icon for an app, or null if it has none. Call off the main thread. */
    @SuppressLint("DiscouragedApi") // Packs can only be read by resource name.
    @Synchronized
    fun icon(packageName: String, component: ComponentName): Drawable? = runCatching {
        val pack = loaded?.takeIf { it.packageName == packageName } ?: load(packageName).also { loaded = it }
        val name = pack.icons["${component.packageName}/${component.className}"] ?: return null
        val id = pack.resources.getIdentifier(name, "drawable", packageName)
        if (id == 0) null else pack.resources.getDrawable(id, null)
    }.getOrNull()

    @Synchronized
    fun forget() {
        loaded = null
    }

    @SuppressLint("DiscouragedApi")
    private fun load(packageName: String): Loaded {
        val resources = context.packageManager.getResourcesForApplication(packageName)
        val icons = HashMap<String, String>()
        val resourceId = resources.getIdentifier("appfilter", "xml", packageName)
        if (resourceId != 0) {
            resources.getXml(resourceId).use { read(it, icons) }
        } else {
            resources.assets.open("appfilter.xml").use { stream ->
                val parser = XmlPullParserFactory.newInstance().newPullParser()
                parser.setInput(stream, null)
                read(parser, icons)
            }
        }
        return Loaded(packageName, resources, icons)
    }

    private fun read(parser: XmlPullParser, into: MutableMap<String, String>) {
        var event = parser.eventType
        while (event != XmlPullParser.END_DOCUMENT) {
            if (event == XmlPullParser.START_TAG && parser.name == "item") {
                val component = parser.getAttributeValue(null, "component")
                val drawable = parser.getAttributeValue(null, "drawable")
                if (component != null && drawable != null && component.startsWith("ComponentInfo{")) {
                    val flat = component.removePrefix("ComponentInfo{").removeSuffix("}")
                    val owner = flat.substringBefore('/')
                    val name = flat.substringAfter('/', "")
                    val full = if (name.startsWith(".")) owner + name else name
                    into.putIfAbsent("$owner/$full", drawable)
                }
            }
            event = parser.next()
        }
    }
}
