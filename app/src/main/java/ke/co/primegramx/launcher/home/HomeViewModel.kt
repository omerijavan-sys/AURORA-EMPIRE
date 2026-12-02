package ke.co.primegramx.launcher.home

import android.content.pm.ShortcutInfo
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
import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.DockState
import ke.co.primegramx.launcher.data.IconStyle
import ke.co.primegramx.launcher.ui.theme.lookSpec
import ke.co.primegramx.launcher.data.LauncherSettings
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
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
    val settings: LauncherSettings = LauncherSettings(),
    val icons: List<HomeIcon> = emptyList(),
    /** The apps that may be shown: not hidden, and allowed by Focus Mode. */
    val apps: List<AppInfo> = emptyList(),
    val allApps: List<AppInfo> = emptyList(),
    val dock: List<AppInfo> = emptyList(),
    val showUsageHint: Boolean = false,
)

class HomeViewModel(private val container: AppContainer) : ViewModel() {

    private val messageChannel = Channel<String>(Channel.BUFFERED)

    /** One-off messages to show to the user. */
    val messages = messageChannel.receiveAsFlow()

    private val _screen = MutableStateFlow(Screen.Home)
    val screen: StateFlow<Screen> = _screen.asStateFlow()

    // Lazily, not WhileSubscribed: nothing here polls, and the screen is ready when you come back.
    val state: StateFlow<HomeUiState> = combine(
        combine(container.library.visible, container.library.all) { visible, all -> visible to all },
        container.home.items,
        // The dock can take a moment; the icons must not wait for it.
        container.dock.dock.map<DockState, DockState?> { it }.onStart { emit(null) },
        container.settings.settings,
    ) { (visible, all), items, dock, settings ->
        val byKey = visible.associateBy { it.key }
        HomeUiState(
            isLoaded = all.isNotEmpty(),
            settings = settings,
            icons = items.mapNotNull { item -> byKey[item.appKey]?.let { HomeIcon(it, item.cell) } },
            apps = visible,
            allApps = all,
            dock = dock?.apps.orEmpty(),
            showUsageHint = dock != null && !dock.hasUsageAccess && !settings.usageHintDismissed,
        )
    }
        .stateIn(viewModelScope, SharingStarted.Lazily, HomeUiState())

    private val limits = container.usage.limits.stateIn(viewModelScope, SharingStarted.Eagerly, emptyMap())

    init {
        viewModelScope.launch {
            container.settings.settings
                .map { settings ->
                    val spec = lookSpec(settings.look)
                    IconStyle(settings.iconPack, spec.iconShape ?: settings.iconShape, spec.iconRim)
                }
                .distinctUntilChanged()
                .collect { container.icons.applyStyle(it) }
        }
    }

    fun show(screen: Screen) {
        _screen.value = screen
    }

    /**
     * Opens an app unless it has used up its time for today, in which case [onLimit]
     * gets the number of minutes allowed.
     */
    fun launch(app: AppInfo, bounds: Rect?, options: Bundle?, onLimit: (minutes: Int) -> Unit) {
        val limit = limits.value[app.packageName]
        if (limit == null) {
            start(app, bounds, options)
            return
        }
        viewModelScope.launch {
            val used = container.usage.today()[app.packageName] ?: 0L
            if (used >= limit * 60_000L) onLimit(limit) else start(app, bounds, options)
        }
    }

    /** Quick actions count against the app's limit too. */
    fun startShortcut(shortcut: ShortcutInfo, onLimit: (minutes: Int) -> Unit) {
        viewModelScope.launch {
            val limit = limits.value[shortcut.`package`]
            if (limit != null && (container.usage.today()[shortcut.`package`] ?: 0L) >= limit * 60_000L) {
                onLimit(limit)
            } else if (!container.apps.startShortcut(shortcut)) {
                message("Couldn't open that shortcut")
            }
        }
    }

    private fun start(app: AppInfo, bounds: Rect?, options: Bundle?) {
        if (container.apps.launch(app, bounds, options)) {
            viewModelScope.launch {
                container.database.usageDao().recordLaunch(app.key, System.currentTimeMillis())
            }
        } else {
            message("Couldn't open ${app.label}")
        }
    }

    fun message(text: String) {
        messageChannel.trySend(text)
    }

    fun addToHome(app: AppInfo) {
        viewModelScope.launch {
            val added = container.home.add(app.key)
            message(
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

    fun update(change: (LauncherSettings) -> LauncherSettings) {
        viewModelScope.launch { container.settings.update(change) }
    }

    fun hide(app: AppInfo) {
        update { it.copy(hiddenApps = it.hiddenApps + app.key) }
        message("${app.label} is hidden")
    }

    fun unhide(app: AppInfo) {
        update { it.copy(hiddenApps = it.hiddenApps - app.key) }
    }

    fun moveToFolder(app: AppInfo, category: AppCategory) {
        update { it.copy(folderChoices = it.folderChoices + (app.key to category)) }
    }

    fun toggleFocus() {
        val on = !state.value.settings.focusMode
        update { it.copy(focusMode = on) }
        message(if (on) "Focus Mode on: only work apps, phone and settings show" else "Focus Mode off")
    }

    fun refreshDock() = container.dock.refresh()

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { HomeViewModel((this[APPLICATION_KEY] as AuroraApp).container) }
        }
    }
}
