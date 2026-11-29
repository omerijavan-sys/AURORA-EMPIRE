package ke.co.primegramx.launcher.data

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherApps
import android.graphics.Rect
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.UserHandle
import android.os.UserManager
import java.text.Collator
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * The installed apps, kept in memory. Android tells us when packages change,
 * so there is no polling and no background service.
 */
class AppRepository(
    context: Context,
    scope: CoroutineScope,
    private val onPackageChanged: (packageName: String) -> Unit,
    private val onPackageRemoved: (keyPrefix: String, keySuffix: String) -> Unit,
) {
    private val ownPackage = context.packageName
    private val launcherApps = context.getSystemService(LauncherApps::class.java)
    private val userManager = context.getSystemService(UserManager::class.java)
    private val revisions = ConcurrentHashMap<String, Int>()
    private val reloadRequests = Channel<Unit>(Channel.CONFLATED)

    private val _apps = MutableStateFlow<List<AppInfo>>(emptyList())
    val apps: StateFlow<List<AppInfo>> = _apps.asStateFlow()

    private val callback = object : LauncherApps.Callback() {
        override fun onPackageAdded(packageName: String, user: UserHandle) = changed(packageName)

        override fun onPackageChanged(packageName: String, user: UserHandle) = changed(packageName)

        // Not called for updates, only for real uninstalls.
        override fun onPackageRemoved(packageName: String, user: UserHandle) {
            val serial = userManager.getSerialNumberForUser(user)
            this@AppRepository.onPackageRemoved("$packageName/", "#$serial")
            changed(packageName)
        }

        override fun onPackagesAvailable(packageNames: Array<out String>, user: UserHandle, replacing: Boolean) =
            packageNames.forEach { changed(it) }

        override fun onPackagesUnavailable(packageNames: Array<out String>, user: UserHandle, replacing: Boolean) =
            packageNames.forEach { changed(it) }
    }

    init {
        launcherApps.registerCallback(callback, Handler(Looper.getMainLooper()))
        scope.launch(Dispatchers.IO) {
            // Many change events in a row collapse into one reload.
            for (request in reloadRequests) _apps.value = load()
        }
        reloadRequests.trySend(Unit)
    }

    private fun changed(packageName: String) {
        revisions.merge(packageName, 1) { old, add -> old + add }
        onPackageChanged(packageName)
        reloadRequests.trySend(Unit)
    }

    private fun load(): List<AppInfo> {
        val collator = Collator.getInstance()
        return userManager.userProfiles.flatMap { user ->
            val serial = userManager.getSerialNumberForUser(user)
            // A locked work profile can refuse the query; show the rest.
            runCatching { launcherApps.getActivityList(null, user) }.getOrDefault(emptyList())
                .filter { it.componentName.packageName != ownPackage }
                .map { info ->
                    AppInfo(
                        key = "${info.componentName.flattenToString()}#$serial",
                        label = info.label.toString(),
                        component = info.componentName,
                        user = user,
                        isSystemApp = info.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM != 0,
                        revision = revisions[info.componentName.packageName] ?: 0,
                    )
                }
        }.sortedWith { a, b -> collator.compare(a.label, b.label) }
    }

    /** Returns false if the app disappeared or may not be started. */
    fun launch(app: AppInfo, sourceBounds: Rect?, options: Bundle?): Boolean = try {
        launcherApps.startMainActivity(app.component, app.user, sourceBounds, options)
        true
    } catch (e: ActivityNotFoundException) {
        false
    } catch (e: SecurityException) {
        false
    }

    fun openAppInfo(app: AppInfo) {
        runCatching { launcherApps.startAppDetailsActivity(app.component, app.user, null, null) }
    }
}
