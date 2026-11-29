package ke.co.primegramx.launcher

import android.app.ActivityOptions
import android.content.Intent
import android.graphics.Color
import android.graphics.Rect
import android.os.Bundle
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.home.HomeActions
import ke.co.primegramx.launcher.home.HomeScreen
import ke.co.primegramx.launcher.home.HomeViewModel
import ke.co.primegramx.launcher.system.LockExplanationDialog
import ke.co.primegramx.launcher.ui.theme.AuroraTheme

class MainActivity : ComponentActivity(), HomeActions {

    private val container get() = (application as AuroraApp).container
    private val viewModel: HomeViewModel by viewModels { HomeViewModel.Factory }

    private var isDefaultLauncher by mutableStateOf(true)
    private var showLockExplanation by mutableStateOf(false)
    private var homeSignal by mutableIntStateOf(0)

    private val homeRoleRequest =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            isDefaultLauncher = container.system.isDefaultLauncher()
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The wallpaper is dark at every time of day, so the system bar icons stay light.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        setContent {
            AuroraTheme {
                val state by viewModel.state.collectAsStateWithLifecycle()

                LaunchedEffect(Unit) {
                    viewModel.messages.collect { message -> toast(message) }
                }
                // A home screen has nowhere to go back to.
                BackHandler(enabled = isDefaultLauncher) {}

                HomeScreen(
                    state = state,
                    iconCache = container.icons,
                    isDefaultLauncher = isDefaultLauncher,
                    homeSignal = homeSignal,
                    actions = this,
                )

                if (showLockExplanation) {
                    LockExplanationDialog(
                        onOpenSettings = {
                            showLockExplanation = false
                            container.system.openAccessibilitySettings()
                        },
                        onDismiss = { showLockExplanation = false },
                    )
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        isDefaultLauncher = container.system.isDefaultLauncher()
        viewModel.refreshDock()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.hasCategory(Intent.CATEGORY_HOME)) homeSignal++
    }

    // HomeActions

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
        viewModel.launch(app, Rect(iconBounds), options)
    }

    override fun addToHome(app: AppInfo) = viewModel.addToHome(app)

    override fun removeFromHome(app: AppInfo) = viewModel.remove(app)

    override fun moveOnHome(app: AppInfo, cell: Int) = viewModel.move(app, cell)

    override fun openAppInfo(app: AppInfo) = container.apps.openAppInfo(app)

    override fun uninstall(app: AppInfo) = container.system.uninstall(app)

    override fun openNotifications() {
        if (!container.system.openNotifications()) toast("This phone doesn't allow opening notifications from here")
    }

    override fun lockScreen() {
        if (!container.system.lockScreen()) showLockExplanation = true
    }

    override fun setAsDefaultLauncher() {
        val request = container.system.defaultLauncherRequest()
        if (request != null) {
            homeRoleRequest.launch(request)
        } else {
            runCatching { startActivity(Intent(Settings.ACTION_HOME_SETTINGS)) }
        }
    }

    override fun openUsageAccess() = container.system.openUsageAccessSettings()

    override fun dismissUsageHint() = viewModel.dismissUsageHint()

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }
}
