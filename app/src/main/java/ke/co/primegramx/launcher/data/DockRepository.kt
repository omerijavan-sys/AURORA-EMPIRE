package ke.co.primegramx.launcher.data

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Process
import android.provider.MediaStore
import ke.co.primegramx.launcher.data.db.UsageDao
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.update

data class DockState(val apps: List<AppInfo> = emptyList(), val hasUsageAccess: Boolean = false)

class DockRepository(
    private val context: Context,
    apps: AppRepository,
    usageDao: UsageDao,
) {
    private val refreshes = MutableStateFlow(0)

    /** Recalculated when apps change, after a launch, and when the home screen returns. */
    val dock: Flow<DockState> = combine(apps.apps, usageDao.observeAll(), refreshes) { installed, counts, _ ->
        val allowed = hasUsageAccess()
        val time = if (allowed) screenTimeByPackage() else emptyMap()
        val launches = counts.associate { it.appKey to it.count }
        val ownUser = Process.myUserHandle()
        DockState(
            apps = DockRanker.pick(
                apps = installed,
                // Usage statistics only cover the personal profile.
                screenTimeMillis = { if (it.user == ownUser) time[it.packageName] ?: 0L else 0L },
                launchCount = { launches[it.key] ?: 0 },
                defaults = defaultApps(installed),
            ),
            hasUsageAccess = allowed,
        )
    }.flowOn(Dispatchers.IO)

    fun refresh() = refreshes.update { it + 1 }

    private fun hasUsageAccess(): Boolean {
        val appOps = context.getSystemService(AppOpsManager::class.java)
        val mode = appOps.unsafeCheckOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName,
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun screenTimeByPackage(): Map<String, Long> {
        val manager = context.getSystemService(UsageStatsManager::class.java)
        val now = System.currentTimeMillis()
        return manager.queryAndAggregateUsageStats(now - TimeUnit.DAYS.toMillis(7), now)
            .mapValues { it.value.totalTimeInForeground }
    }

    private fun defaultApps(installed: List<AppInfo>): List<AppInfo> {
        val intents = listOf(
            Intent(Intent.ACTION_DIAL),
            Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")),
            Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")),
            Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA),
        )
        return intents.mapNotNull { intent ->
            val name = context.packageManager
                .resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
            installed.firstOrNull { it.packageName == name }
        }
    }
}
