package ke.co.primegramx.launcher

import android.content.Context
import androidx.room.Room
import ke.co.primegramx.launcher.data.AppLibrary
import ke.co.primegramx.launcher.data.AppRepository
import ke.co.primegramx.launcher.data.DockRepository
import ke.co.primegramx.launcher.data.HomeRepository
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.data.IconPackRepository
import ke.co.primegramx.launcher.data.SettingsRepository
import ke.co.primegramx.launcher.data.db.LauncherDatabase
import ke.co.primegramx.launcher.search.DeviceSearch
import ke.co.primegramx.launcher.system.SystemActions
import ke.co.primegramx.launcher.usage.UsageRepository
import ke.co.primegramx.launcher.widgets.CalendarSource
import ke.co.primegramx.launcher.widgets.MediaControl
import ke.co.primegramx.launcher.widgets.PlaceFinder
import ke.co.primegramx.launcher.widgets.WeatherRepository
import ke.co.primegramx.launcher.widgets.WidgetHost
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** Hand-written dependency injection: one instance of everything, living as long as the process. */
class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    val database by lazy {
        Room.databaseBuilder(appContext, LauncherDatabase::class.java, "aurora.db")
            // Version 1 was only ever a development build.
            .fallbackToDestructiveMigrationFrom(1)
            .build()
    }

    val settings = SettingsRepository(appContext)
    val system = SystemActions(appContext)
    val iconPacks = IconPackRepository(appContext)
    val icons = IconCache(appContext, iconPacks)
    val search = DeviceSearch(appContext)
    val places = PlaceFinder(appContext)
    val media = MediaControl(appContext)
    val calendar = CalendarSource(appContext)
    val weather by lazy { WeatherRepository(appContext) }
    val widgets by lazy { WidgetHost(appContext) }
    val home by lazy { HomeRepository(database) }
    val usage by lazy { UsageRepository(appContext, database.limitDao()) }
    val apps = AppRepository(
        context = appContext,
        scope = scope,
        onPackageChanged = icons::evict,
        onPackageRemoved = { prefix, suffix -> scope.launch { home.removeMatching(prefix, suffix) } },
    )
    val library = AppLibrary(apps, settings, scope)
    val dock by lazy { DockRepository(appContext, library.visible, database.usageDao(), usage) }
}
