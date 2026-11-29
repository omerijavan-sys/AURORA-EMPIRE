package ke.co.primegramx.launcher

import android.content.Context
import androidx.room.Room
import ke.co.primegramx.launcher.data.AppRepository
import ke.co.primegramx.launcher.data.DockRepository
import ke.co.primegramx.launcher.data.HomeRepository
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.data.SettingsRepository
import ke.co.primegramx.launcher.data.db.LauncherDatabase
import ke.co.primegramx.launcher.system.SystemActions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** Hand-written dependency injection: one instance of everything, living as long as the process. */
class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val database by lazy {
        Room.databaseBuilder(appContext, LauncherDatabase::class.java, "aurora.db").build()
    }

    val icons = IconCache(appContext)
    val settings = SettingsRepository(appContext)
    val system = SystemActions(appContext)
    val home by lazy { HomeRepository(database) }
    val usage by lazy { database.usageDao() }
    val apps = AppRepository(
        context = appContext,
        scope = scope,
        onPackageChanged = icons::evict,
        onPackageRemoved = { prefix, suffix -> scope.launch { home.removeMatching(prefix, suffix) } },
    )
    val dock by lazy { DockRepository(appContext, apps, usage) }
}
