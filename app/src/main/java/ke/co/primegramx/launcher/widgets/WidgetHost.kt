package ke.co.primegramx.launcher.widgets

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.Context
import android.content.Intent
import android.os.Build
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Hosts ordinary Android widgets inside the widget stack. */
class WidgetHost(private val context: Context) {
    private val host = AppWidgetHost(context.applicationContext, HOST_ID)
    private val manager = AppWidgetManager.getInstance(context)

    fun startListening() {
        runCatching { host.startListening() }
    }

    fun stopListening() {
        runCatching { host.stopListening() }
    }

    suspend fun providers(): List<AppWidgetProviderInfo> = withContext(Dispatchers.IO) {
        manager.installedProviders.sortedBy { it.loadLabel(context.packageManager).lowercase() }
    }

    fun info(id: Int): AppWidgetProviderInfo? = manager.getAppWidgetInfo(id)

    fun allocate(): Int = host.allocateAppWidgetId()

    /** True if Android lets us use the widget without asking the user. */
    fun bind(id: Int, provider: AppWidgetProviderInfo): Boolean =
        manager.bindAppWidgetIdIfAllowed(id, provider.profile, provider.provider, null)

    fun bindRequest(id: Int, provider: AppWidgetProviderInfo): Intent =
        Intent(AppWidgetManager.ACTION_APPWIDGET_BIND)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, provider.provider)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER_PROFILE, provider.profile)

    fun needsSetup(info: AppWidgetProviderInfo): Boolean {
        if (info.configure == null) return false
        val optional = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            info.widgetFeatures and AppWidgetProviderInfo.WIDGET_FEATURE_CONFIGURATION_OPTIONAL != 0
        return !optional
    }

    /** Opens the widget's own setup screen; the result arrives in the activity. False if it can't open. */
    fun startSetup(activity: Activity, id: Int, requestCode: Int): Boolean = runCatching {
        host.startAppWidgetConfigureActivityForResult(activity, id, 0, requestCode, null)
    }.isSuccess

    fun createView(activity: Context, id: Int): AppWidgetHostView? {
        val info = info(id) ?: return null
        return runCatching { host.createView(activity, id, info) }.getOrNull()
    }

    fun delete(id: Int) = host.deleteAppWidgetId(id)

    private companion object {
        const val HOST_ID = 0x4155 // "AU"
    }
}
