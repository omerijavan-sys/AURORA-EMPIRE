package ke.co.primegramx.launcher

import android.app.ActivityOptions
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentUris
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.graphics.Color
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Bundle
import android.os.CancellationSignal
import android.os.SystemClock
import android.provider.CalendarContract
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import ke.co.primegramx.launcher.data.ActionType
import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.GestureKind
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.Place
import ke.co.primegramx.launcher.data.ThemeMode
import ke.co.primegramx.launcher.drawer.AppDrawer
import ke.co.primegramx.launcher.home.HomeScreen
import ke.co.primegramx.launcher.home.HomeUiState
import ke.co.primegramx.launcher.home.HomeViewModel
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.Screen
import ke.co.primegramx.launcher.home.rememberCurrentTime
import ke.co.primegramx.launcher.privacy.Biometrics
import ke.co.primegramx.launcher.privacy.CreatePinDialog
import ke.co.primegramx.launcher.privacy.EnterPinDialog
import ke.co.primegramx.launcher.privacy.HiddenAppsScreen
import ke.co.primegramx.launcher.privacy.PinLock
import ke.co.primegramx.launcher.search.ContactResult
import ke.co.primegramx.launcher.search.FileResult
import ke.co.primegramx.launcher.search.LauncherPage
import ke.co.primegramx.launcher.search.SearchActions
import ke.co.primegramx.launcher.search.SearchViewModel
import ke.co.primegramx.launcher.search.SettingEntry
import ke.co.primegramx.launcher.settings.SettingsActions
import ke.co.primegramx.launcher.settings.SettingsScreen
import ke.co.primegramx.launcher.settings.SetupState
import ke.co.primegramx.launcher.system.AuroraAccessibilityService
import ke.co.primegramx.launcher.ui.components.CityDialog
import ke.co.primegramx.launcher.ui.components.MessageDialog
import ke.co.primegramx.launcher.ui.theme.AuroraTheme
import ke.co.primegramx.launcher.ui.theme.effectiveTheme
import ke.co.primegramx.launcher.usage.ScreenTimeScreen
import ke.co.primegramx.launcher.usage.ScreenTimeViewModel
import ke.co.primegramx.launcher.widgets.WidgetActions
import ke.co.primegramx.launcher.widgets.WidgetAddFlow
import ke.co.primegramx.launcher.widgets.WidgetPickerDialog
import ke.co.primegramx.launcher.widgets.WidgetStack
import ke.co.primegramx.launcher.widgets.WidgetsViewModel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** The only activity. It shows the screens and carries out what they ask for. */
class MainActivity : ComponentActivity(), LauncherActions, SearchActions, SettingsActions, WidgetActions {

    private val container get() = (application as AuroraApp).container
    private val viewModel: HomeViewModel by viewModels { HomeViewModel.Factory }
    private val searchViewModel: SearchViewModel by viewModels { SearchViewModel.Factory }
    private val widgetsViewModel: WidgetsViewModel by viewModels { WidgetsViewModel.Factory }
    private val screenTimeViewModel: ScreenTimeViewModel by viewModels { ScreenTimeViewModel.Factory }

    private var setup by mutableStateOf(SetupState())
    private var dialog by mutableStateOf<MainDialog?>(null)
    private var homeSignal by mutableIntStateOf(0)

    private val pinLock = PinLock(SystemClock::elapsedRealtime)
    private var biometricPrompt: CancellationSignal? = null
    private lateinit var widgetFlow: WidgetAddFlow

    private val homeRoleRequest =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { refreshSetup() }

    private val locationRequest =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) saveCurrentPlace() else toast("Location not allowed. You can type your city instead.")
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widgetFlow = WidgetAddFlow(
            activity = this,
            host = container.widgets,
            onAdded = { id -> update { it.copy(appWidgets = it.appWidgets + id) } },
            onFailed = ::toast,
        )
        widgetFlow.restore(savedInstanceState)
        enableEdgeToEdge()
        setContent { Launcher() }
    }

    @Composable
    private fun Launcher() {
        val state by viewModel.state.collectAsStateWithLifecycle()
        val screen by viewModel.screen.collectAsStateWithLifecycle()
        val now = rememberCurrentTime()
        val theme = remember(state.settings, now) { effectiveTheme(state.settings, now) }

        // Dark icons on the light theme, light icons on the others.
        LaunchedEffect(theme) {
            val bars = if (theme == ThemeMode.Light) {
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
            } else {
                SystemBarStyle.dark(Color.TRANSPARENT)
            }
            enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        }
        LaunchedEffect(Unit) {
            viewModel.messages.collect { message -> toast(message) }
        }
        // Weather, calendar and music are read only while the home screen is in front.
        val onHome = screen == Screen.Home
        LifecycleResumeEffect(state.settings.place, now.hour, onHome, state.settings.showWidgets) {
            if (onHome && state.settings.showWidgets) {
                widgetsViewModel.refreshWeather(state.settings.place)
                widgetsViewModel.refreshDevice()
            }
            onPauseOrDispose { }
        }

        AuroraTheme(theme, state.settings) {
            // A home screen has nowhere to go back to.
            BackHandler(enabled = setup.isDefaultLauncher) {}

            HomeScreen(
                state = state,
                theme = theme,
                now = now,
                screen = screen,
                iconCache = container.icons,
                isDefaultLauncher = setup.isDefaultLauncher,
                homeSignal = homeSignal,
                actions = this,
                widgets = { height, maxHeight ->
                    WidgetStack(height, maxHeight, state.settings, widgetsViewModel, container.widgets, this)
                },
                overlay = { shown -> Overlay(shown, state) },
            )
            Dialogs()
        }
    }

    @Composable
    private fun Overlay(screen: Screen, state: HomeUiState) {
        when (screen) {
            Screen.Drawer, Screen.Search -> AppDrawer(
                state = state,
                openKeyboard = screen == Screen.Search,
                search = searchViewModel,
                iconCache = container.icons,
                homeSignal = homeSignal,
                actions = this,
                searchActions = this,
            )

            Screen.Settings -> SettingsScreen(
                state = state,
                setup = setup,
                widgetName = ::widgetName,
                packs = container.iconPacks,
                launcher = this,
                actions = this,
            )

            Screen.ScreenTime -> ScreenTimeScreen(
                viewModel = screenTimeViewModel,
                iconCache = container.icons,
                lockServiceOn = setup.lockServiceOn,
                actions = this,
                onOpenAccessibility = ::openAccessibility,
            )

            Screen.HiddenApps -> HiddenAppsScreen(state, container.icons, homeSignal, this)

            Screen.Home -> Unit
        }
    }

    @Composable
    private fun Dialogs() {
        val close = { dialog = null }
        when (val current = dialog) {
            null -> Unit

            MainDialog.HomeMenu -> HomeMenuDialog(
                onSettings = {
                    close()
                    show(Screen.Settings)
                },
                onAddWidget = ::addWidget,
                onScreenTime = {
                    close()
                    show(Screen.ScreenTime)
                },
                onDismiss = close,
            )

            MainDialog.LockService -> MessageDialog(
                title = "Lock and app limits",
                message = "To lock the screen with a gesture and to stop apps that reach their daily limit, " +
                    "turn on \"Aurora Launcher: lock and app limits\" in Accessibility settings. Aurora only " +
                    "notices which app opens. It can't read your screen or what you type.\n\n" +
                    "If Android says the setting is restricted, open Aurora's app info, tap the menu at the " +
                    "top and allow restricted settings.",
                confirm = "Open settings",
                onConfirm = {
                    close()
                    container.system.openAccessibilitySettings()
                },
                onDismiss = close,
            )

            MainDialog.WidgetPicker -> WidgetPickerDialog(
                host = container.widgets,
                onPick = {
                    close()
                    widgetFlow.start(it)
                },
                onDismiss = close,
            )

            MainDialog.City -> CityDialog(
                onSave = {
                    close()
                    findCity(it)
                },
                onDismiss = close,
            )

            is MainDialog.LimitReached -> MessageDialog(
                title = "Daily limit reached",
                message = "You've used your ${current.minutes} " +
                    "${if (current.minutes == 1) "minute" else "minutes"} of ${current.appName} for today.",
                confirm = "OK",
                onConfirm = close,
                onDismiss = close,
                dismiss = null,
            )

            is MainDialog.CreatePin -> CreatePinDialog(
                onCreated = { hash ->
                    close()
                    update { it.copy(pinHash = hash) }
                    current.then()
                },
                onDismiss = close,
            )

            is MainDialog.EnterPin -> EnterPinDialog(
                storedHash = current.hash,
                lock = pinLock,
                onUnlocked = {
                    close()
                    current.then()
                },
                onDismiss = close,
            )
        }
    }

    override fun onStart() {
        super.onStart()
        container.widgets.startListening()
    }

    override fun onResume() {
        super.onResume()
        refreshSetup()
        viewModel.refreshDock()
    }

    override fun onStop() {
        super.onStop()
        container.widgets.stopListening()
        // Leaving the launcher closes the app list and locks the hidden apps again.
        biometricPrompt?.cancel()
        val screen = viewModel.screen.value
        if (screen == Screen.Drawer || screen == Screen.Search || screen == Screen.HiddenApps) open(Screen.Home)
        if (dialog is MainDialog.EnterPin || dialog is MainDialog.CreatePin) dialog = null
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        widgetFlow.save(outState)
    }

    /** Widget setup screens still answer through this method. */
    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (!widgetFlow.onResult(requestCode, resultCode, data)) {
            @Suppress("DEPRECATION")
            super.onActivityResult(requestCode, resultCode, data)
        }
    }

    /** Pressing Home while the launcher is showing goes back to the home screen. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.hasCategory(Intent.CATEGORY_HOME)) {
            homeSignal++
            dialog = null
            open(Screen.Home)
        }
    }

    private fun refreshSetup() {
        setup = SetupState(
            isDefaultLauncher = container.system.isDefaultLauncher(),
            hasUsageAccess = container.usage.hasAccess(),
            lockServiceOn = AuroraAccessibilityService.isRunning,
        )
    }

    private fun open(screen: Screen) {
        searchViewModel.onQueryChange("")
        viewModel.show(screen)
    }

    /** Runs [then] after the user proves who they are, creating the PIN the first time. */
    private fun requireUnlock(then: () -> Unit) {
        lifecycleScope.launch {
            val settings = container.settings.settings.first()
            val askForPin = { dialog = MainDialog.EnterPin(settings.pinHash, then) }
            when {
                settings.pinHash.isEmpty() -> dialog = MainDialog.CreatePin(then)
                settings.biometricUnlock && Biometrics.isAvailable(this@MainActivity) -> {
                    biometricPrompt?.cancel()
                    val cancellation = CancellationSignal()
                    biometricPrompt = cancellation
                    Biometrics.ask(this@MainActivity, cancellation, onUnlocked = then, onUsePin = askForPin)
                }
                else -> askForPin()
            }
        }
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    private fun limitReached(appName: String): (Int) -> Unit =
        { minutes -> dialog = MainDialog.LimitReached(appName, minutes) }

    // LauncherActions

    override fun launch(app: AppInfo, iconBounds: Rect) {
        val options = if (iconBounds.isEmpty) {
            null
        } else {
            // The app opens out of the icon that was tapped.
            ActivityOptions.makeClipRevealAnimation(
                window.decorView,
                iconBounds.left,
                iconBounds.top,
                iconBounds.width(),
                iconBounds.height(),
            ).toBundle()
        }
        val bounds = if (iconBounds.isEmpty) null else Rect(iconBounds)
        viewModel.launch(app, bounds, options, limitReached(app.label))
    }

    override fun addToHome(app: AppInfo) = viewModel.addToHome(app)

    override fun removeFromHome(app: AppInfo) = viewModel.remove(app)

    override fun moveOnHome(app: AppInfo, cell: Int) = viewModel.move(app, cell)

    override fun openAppInfo(app: AppInfo) = container.apps.openAppInfo(app)

    override fun uninstall(app: AppInfo) {
        if (!container.system.uninstall(app)) toast("Couldn't open the uninstall screen")
    }

    override fun hide(app: AppInfo) {
        lifecycleScope.launch {
            // Hiding needs a PIN, or there would be no way to protect what is hidden.
            if (container.settings.settings.first().pinHash.isEmpty()) {
                dialog = MainDialog.CreatePin { viewModel.hide(app) }
            } else {
                viewModel.hide(app)
            }
        }
    }

    override fun unhide(app: AppInfo) = viewModel.unhide(app)

    override fun moveToFolder(app: AppInfo, category: AppCategory) = viewModel.moveToFolder(app, category)

    override suspend fun shortcuts(app: AppInfo): List<ShortcutInfo> = container.apps.shortcuts(app)

    override suspend fun shortcutIcon(shortcut: ShortcutInfo): Drawable? = container.apps.shortcutIcon(shortcut)

    override fun startShortcut(shortcut: ShortcutInfo) {
        viewModel.startShortcut(shortcut, limitReached(shortcut.shortLabel?.toString() ?: "this app"))
    }

    override fun show(screen: Screen) {
        refreshSetup()
        if (screen == Screen.HiddenApps) requireUnlock { open(Screen.HiddenApps) } else open(screen)
    }

    override fun gesture(kind: GestureKind) {
        val state = viewModel.state.value
        val action = state.settings.action(kind)
        if (action.type != ActionType.None) {
            window.decorView.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
        }
        when (action.type) {
            ActionType.None -> Unit
            ActionType.AppDrawer -> show(Screen.Drawer)
            ActionType.Search -> show(Screen.Search)
            ActionType.Settings -> show(Screen.Settings)
            ActionType.ScreenTime -> show(Screen.ScreenTime)
            ActionType.FocusMode -> toggleFocus()
            ActionType.LockScreen -> if (!container.system.lockScreen()) dialog = MainDialog.LockService
            ActionType.Notifications ->
                if (!container.system.openNotifications()) toast("This phone doesn't allow opening notifications here")

            ActionType.QuickSettings ->
                if (!container.system.openQuickSettings()) toast("This phone doesn't allow opening quick settings here")

            ActionType.OpenApp -> {
                val app = state.apps.firstOrNull { it.key == action.appKey }
                if (app != null) launch(app, Rect()) else toast("That app isn't available right now")
            }
        }
    }

    override fun openHomeMenu() {
        window.decorView.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        dialog = MainDialog.HomeMenu
    }

    override fun toggleFocus() = viewModel.toggleFocus()

    override fun setAsDefaultLauncher() {
        val request = if (setup.isDefaultLauncher) null else container.system.defaultLauncherRequest()
        if (request != null) {
            homeRoleRequest.launch(request)
        } else {
            runCatching { startActivity(Intent(Settings.ACTION_HOME_SETTINGS)) }
        }
    }

    override fun openUsageAccess() {
        if (!container.system.openUsageAccessSettings()) toast("Open Android settings and search for usage access")
    }

    override fun dismissUsageHint() = update { it.copy(usageHintDismissed = true) }

    // SearchActions

    override fun openContact(contact: ContactResult) {
        if (!container.system.openUri(contact.lookupUri)) toast("No app can open contacts")
    }

    override fun callContact(contact: ContactResult) {
        lifecycleScope.launch {
            val number = container.search.phoneNumber(contact.id)
            if (number == null || !container.system.dial(number)) toast("Couldn't open the dialler")
        }
    }

    override fun openFile(file: FileResult) {
        if (!container.system.openFile(file.uri, file.mimeType)) toast("No app can open this file")
    }

    override fun openSetting(entry: SettingEntry) {
        when (entry.page) {
            LauncherPage.Settings -> show(Screen.Settings)
            LauncherPage.ScreenTime -> show(Screen.ScreenTime)
            LauncherPage.HiddenApps -> show(Screen.HiddenApps)
            null -> if (!container.system.openSettings(entry.action.orEmpty())) {
                toast("This phone doesn't have that screen")
            }
        }
    }

    override fun searchWeb(query: String) {
        if (!container.system.searchWeb(query)) toast("No browser is installed")
    }

    override fun copy(text: String) {
        getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Aurora", text))
        toast("Copied $text")
    }

    override fun openOwnAppInfo() {
        container.system.openAppDetails()
    }

    // SettingsActions and WidgetActions

    override fun update(change: (LauncherSettings) -> LauncherSettings) = viewModel.update(change)

    override fun changePin() {
        lifecycleScope.launch {
            val create = { dialog = MainDialog.CreatePin { toast("PIN saved") } }
            if (container.settings.settings.first().pinHash.isEmpty()) create() else requireUnlock(create)
        }
    }

    override fun addWidget() {
        dialog = MainDialog.WidgetPicker
    }

    override fun removeWidget(id: Int) {
        container.widgets.delete(id)
        update { it.copy(appWidgets = it.appWidgets - id) }
    }

    override fun openAccessibility() {
        dialog = MainDialog.LockService
    }

    override fun chooseCity() {
        dialog = MainDialog.City
    }

    private fun findCity(name: String) {
        lifecycleScope.launch {
            val place = container.places.byName(name)
            if (place != null) save(place) else toast("Couldn't find that city. Check the spelling and your internet.")
        }
    }

    override fun useMyLocation() {
        if (container.places.hasPermission()) saveCurrentPlace() else locationRequest.launch(container.places.permission)
    }

    private fun saveCurrentPlace() {
        toast("Finding your location")
        lifecycleScope.launch {
            val place = container.places.current()
            if (place != null) save(place) else toast("Couldn't find your location. Type your city instead.")
        }
    }

    private fun save(place: Place) {
        update { it.copy(place = place) }
        toast("Weather set to ${place.name}")
    }

    override fun openWebPage(address: String) {
        if (!container.system.openUri(Uri.parse(address))) toast("No browser is installed")
    }

    override fun openEvent(eventId: Long) {
        val uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId)
        if (!container.system.openUri(uri)) toast("No calendar app can open this")
    }

    override fun setStackHeight(height: Int) = update { it.copy(widgetHeight = height) }

    /** The name another app gave its widget. */
    private fun widgetName(id: Int): String =
        container.widgets.info(id)?.loadLabel(packageManager) ?: "unavailable widget"
}
