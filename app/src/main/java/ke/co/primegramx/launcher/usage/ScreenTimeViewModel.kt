package ke.co.primegramx.launcher.usage

import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ke.co.primegramx.launcher.AppContainer
import ke.co.primegramx.launcher.AuroraApp
import ke.co.primegramx.launcher.data.AppInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@Immutable
data class ScreenTimeRow(
    val app: AppInfo,
    val millis: Long,
    val limitMinutes: Int?,
    /** The phone and settings apps can't be limited. */
    val canLimit: Boolean,
)

@Immutable
data class ScreenTimeState(
    val isLoaded: Boolean = false,
    val hasAccess: Boolean = false,
    val totalMillis: Long = 0,
    val rows: List<ScreenTimeRow> = emptyList(),
)

class ScreenTimeViewModel(private val container: AppContainer) : ViewModel() {

    private data class Today(val hasAccess: Boolean, val millis: Map<String, Long>)

    private val today = MutableStateFlow<Today?>(null)

    val state: StateFlow<ScreenTimeState> = combine(
        today,
        container.library.all,
        container.usage.limits,
        container.settings.settings,
    ) { today, apps, limits, settings ->
        if (today == null) return@combine ScreenTimeState()
        // Usage is counted per package, so apps with two icons appear once.
        val byPackage = apps.distinctBy { it.packageName }
        val essentials = container.apps.essentialPackages()
        val rows = byPackage
            // Hidden apps stay hidden here too.
            .filter { it.key !in settings.hiddenApps }
            .map { app ->
                ScreenTimeRow(
                    app = app,
                    millis = today.millis[app.packageName] ?: 0L,
                    limitMinutes = limits[app.packageName],
                    canLimit = app.packageName !in essentials,
                )
            }
            .filter { it.millis >= 1_000 || it.limitMinutes != null }
            .sortedByDescending { it.millis }
        ScreenTimeState(
            isLoaded = true,
            hasAccess = today.hasAccess,
            totalMillis = byPackage.sumOf { today.millis[it.packageName] ?: 0L },
            rows = rows,
        )
    }
        .flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(1_000), ScreenTimeState())

    /** Reads today's usage again. Called each time the screen appears; nothing polls. */
    fun refresh() {
        viewModelScope.launch {
            today.value = Today(container.usage.hasAccess(), container.usage.today())
        }
    }

    fun setLimit(app: AppInfo, minutes: Int?) {
        viewModelScope.launch { container.usage.setLimit(app.packageName, minutes) }
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { ScreenTimeViewModel((this[APPLICATION_KEY] as AuroraApp).container) }
        }
    }
}
