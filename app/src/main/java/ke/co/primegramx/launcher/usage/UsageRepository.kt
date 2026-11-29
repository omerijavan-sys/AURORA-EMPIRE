package ke.co.primegramx.launcher.usage

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Process
import ke.co.primegramx.launcher.data.db.AppLimitEntity
import ke.co.primegramx.launcher.data.db.LimitDao
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

/** Screen time and daily app limits. Everything stays on the phone. */
class UsageRepository(private val context: Context, private val dao: LimitDao) {
    private val manager = context.getSystemService(UsageStatsManager::class.java)

    /** Package name to minutes allowed each day. */
    val limits: Flow<Map<String, Int>> = dao.observeAll().map { list -> list.associate { it.packageName to it.minutes } }

    suspend fun setLimit(packageName: String, minutes: Int?) {
        if (minutes == null) dao.delete(packageName) else dao.upsert(AppLimitEntity(packageName, minutes))
    }

    fun hasAccess(): Boolean {
        val appOps = context.getSystemService(AppOpsManager::class.java)
        val mode = appOps.unsafeCheckOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName,
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }

    /** Time on screen since midnight, per package. */
    suspend fun today(): Map<String, Long> = withContext(Dispatchers.IO) {
        if (!hasAccess()) return@withContext emptyMap<String, Long>()
        val now = System.currentTimeMillis()
        val midnight = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        // Reach back so an app that was already open at midnight is counted.
        UsageCalculator.totals(events(midnight - TimeUnit.HOURS.toMillis(6), now), midnight, now)
    }

    /** The app now on screen, as far as Android's usage log knows. */
    suspend fun foregroundPackage(): String? = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        events(now - TimeUnit.HOURS.toMillis(12), now)
            .lastOrNull { it.type == UsageCalculator.Type.Resumed }
            ?.packageName
    }

    /** Time on screen over the last week, per package. Used to fill the dock. */
    fun lastWeek(): Map<String, Long> {
        val now = System.currentTimeMillis()
        return manager.queryAndAggregateUsageStats(now - TimeUnit.DAYS.toMillis(7), now)
            .mapValues { it.value.totalTimeInForeground }
    }

    private fun events(start: Long, end: Long): List<UsageCalculator.Event> {
        val result = ArrayList<UsageCalculator.Event>()
        val log = manager.queryEvents(start, end) ?: return result
        val event = UsageEvents.Event()
        while (log.getNextEvent(event)) {
            val type = when (event.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> UsageCalculator.Type.Resumed
                UsageEvents.Event.ACTIVITY_PAUSED,
                UsageEvents.Event.ACTIVITY_STOPPED,
                -> UsageCalculator.Type.Left

                UsageEvents.Event.SCREEN_NON_INTERACTIVE,
                UsageEvents.Event.DEVICE_SHUTDOWN,
                -> UsageCalculator.Type.ScreenOff

                else -> continue
            }
            result += UsageCalculator.Event(event.packageName, event.className.orEmpty(), type, event.timeStamp)
        }
        return result
    }
}
