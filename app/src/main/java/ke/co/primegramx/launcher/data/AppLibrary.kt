package ke.co.primegramx.launcher.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/** The apps as the user has arranged them: their folder choices, hidden apps and Focus Mode. */
class AppLibrary(repository: AppRepository, settings: SettingsRepository, scope: CoroutineScope) {

    private val essentials by lazy { repository.essentialPackages() }

    /** Every app, including hidden ones. */
    val all: StateFlow<List<AppInfo>> = combine(
        repository.apps,
        settings.settings.map { it.folderChoices }.distinctUntilChanged(),
    ) { apps, choices ->
        apps.map { app -> choices[app.key]?.let { app.copy(category = it) } ?: app }
    }
        .flowOn(Dispatchers.Default)
        .stateIn(scope, SharingStarted.Eagerly, emptyList())

    /** What the home screen, dock, drawer and search may show. */
    val visible: StateFlow<List<AppInfo>> = combine(
        all,
        settings.settings.map { it.hiddenApps to it.focusMode }.distinctUntilChanged(),
    ) { apps, (hidden, focus) ->
        AppFilter.visible(
            apps = apps,
            key = { it.key },
            packageName = { it.packageName },
            category = { it.category },
            hidden = hidden,
            focus = focus,
            essentials = essentials,
        )
    }
        .flowOn(Dispatchers.Default)
        .stateIn(scope, SharingStarted.Eagerly, emptyList())
}
