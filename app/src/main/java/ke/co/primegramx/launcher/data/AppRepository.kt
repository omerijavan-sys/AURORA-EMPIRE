package ke.co.primegramx.launcher.data

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.ShortcutInfo
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.UserHandle
import android.os.UserManager
import android.provider.Settings
import android.telecom.TelecomManager
import java.text.Collator
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The installed apps, kept in memory. Android tells us when packages change,
 * so there is no polling and no background service.
 */
class AppRepository(
    private val context: Context,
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
            val activities: List<LauncherActivityInfo> =
                runCatching { launcherApps.getActivityList(null, user).toList() }.getOrDefault(emptyList())
            activities
                .filter { it.componentName.packageName != ownPackage }
                .map { info -> toAppInfo(info, user, serial) }
        }.sortedWith { a, b -> collator.compare(a.label, b.label) }
    }

    @Suppress("DEPRECATION") // FLAG_IS_GAME is how older games identify themselves.
    private fun toAppInfo(info: LauncherActivityInfo, user: UserHandle, serial: Long): AppInfo {
        val application = info.applicationInfo
        val label = info.label.toString()
        val packageName = info.componentName.packageName
        return AppInfo(
            key = "${info.componentName.flattenToString()}#$serial",
            label = label,
            component = info.componentName,
            user = user,
            isSystemApp = application.flags and ApplicationInfo.FLAG_SYSTEM != 0,
            category = Categorizer.categorize(
                packageName = packageName,
                label = label,
                androidCategory = application.category,
                isGame = application.flags and ApplicationInfo.FLAG_IS_GAME != 0,
            ),
            revision = revisions[packageName] ?: 0,
        )
    }

    /** The phone and settings apps, which Focus Mode and app limits must never block. */
    fun essentialPackages(): Set<String> = setOfNotNull(
        context.getSystemService(TelecomManager::class.java)?.defaultDialerPackage,
        context.packageManager.resolveActivity(Intent(Intent.ACTION_DIAL), 0)?.activityInfo?.packageName,
        context.packageManager.resolveActivity(Intent(Settings.ACTION_SETTINGS), 0)?.activityInfo?.packageName,
        "com.android.settings",
    )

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

    /** The app's quick actions. Android only shares them with the default home app. */
    suspend fun shortcuts(app: AppInfo): List<ShortcutInfo> = withContext(Dispatchers.IO) {
        runCatching {
            if (!launcherApps.hasShortcutHostPermission()) return@runCatching emptyList<ShortcutInfo>()
            val query = LauncherApps.ShortcutQuery()
                .setPackage(app.packageName)
                .setActivity(app.component)
                .setQueryFlags(
                    LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST or LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC,
                )
            launcherApps.getShortcuts(query, app.user).orEmpty()
                .filter { it.isEnabled }
                .sortedWith(compareBy<ShortcutInfo> { !it.isDeclaredInManifest }.thenBy { it.rank })
                .take(MAX_SHORTCUTS)
        }.getOrDefault(emptyList())
    }

    suspend fun shortcutIcon(shortcut: ShortcutInfo): Drawable? = withContext(Dispatchers.IO) {
        runCatching { launcherApps.getShortcutIconDrawable(shortcut, 0) }.getOrNull()
    }

    fun startShortcut(shortcut: ShortcutInfo): Boolean =
        runCatching { launcherApps.startShortcut(shortcut, null, null) }.isSuccess

    private companion object {
        const val MAX_SHORTCUTS = 4
    }
}
