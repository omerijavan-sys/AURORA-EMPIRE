package ke.co.primegramx.launcher.home

import android.graphics.Rect
import android.os.Bundle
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
import ke.co.primegramx.launcher.data.DockState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@Immutable
data class HomeIcon(val app: AppInfo, val cell: Int)

@Immutable
data class HomeUiState(
    val isLoaded: Boolean = false,
    val icons: List<HomeIcon> = emptyList(),
    val apps: List<AppInfo> = emptyList(),
    val dock: List<AppInfo> = emptyList(),
    val showUsageHint: Boolean = false,
)

class HomeViewModel(private val container: AppContainer) : ViewModel() {

    private val messageChannel = Channel<String>(Channel.BUFFERED)

    /** One-off messages to show to the user. */
    val messages = messageChannel.receiveAsFlow()

    // Lazily, not WhileSubscribed: nothing here polls, and the screen is ready when you come back.
    val state: StateFlow<HomeUiState> = combine(
        container.apps.apps,
        container.home.items,
        // The dock can take a moment; the icons must not wait for it.
        container.dock.dock.map<DockState, DockState?> { it }.onStart { emit(null) },
        container.settings.isUsageHintDismissed,
    ) { apps, items, dock, hintDismissed ->
        val byKey = apps.associateBy { it.key }
        HomeUiState(
            isLoaded = apps.isNotEmpty(),
            icons = items.mapNotNull { item -> byKey[item.appKey]?.let { HomeIcon(it, item.cell) } },
            apps = apps,
            dock = dock?.apps.orEmpty(),
            showUsageHint = dock != null && !dock.hasUsageAccess && !hintDismissed,
        )
    }
        .flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.Lazily, HomeUiState())

    fun launch(app: AppInfo, bounds: Rect?, options: Bundle?) {
        if (container.apps.launch(app, bounds, options)) {
            viewModelScope.launch { container.usage.recordLaunch(app.key, System.currentTimeMillis()) }
        } else {
            messageChannel.trySend("Couldn't open ${app.label}")
        }
    }

    fun addToHome(app: AppInfo) {
        viewModelScope.launch {
            val added = container.home.add(app.key)
            messageChannel.send(
                if (added) "${app.label} is on your home screen" else "Home screen is full. Remove an icon first.",
            )
        }
    }

    fun move(app: AppInfo, cell: Int) {
        viewModelScope.launch { container.home.move(app.key, cell) }
    }

    fun remove(app: AppInfo) {
        viewModelScope.launch { container.home.remove(app.key) }
    }

    fun dismissUsageHint() {
        viewModelScope.launch { container.settings.dismissUsageHint() }
    }

    fun refreshDock() = container.dock.refresh()

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { HomeViewModel((this[APPLICATION_KEY] as AuroraApp).container) }
        }
    }
}
