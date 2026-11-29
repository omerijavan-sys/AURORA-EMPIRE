package ke.co.primegramx.launcher.settings

import androidx.compose.runtime.Stable
import ke.co.primegramx.launcher.data.LauncherSettings

/** What the settings screen can ask for. MainActivity implements it. */
@Stable
interface SettingsActions {
    fun update(change: (LauncherSettings) -> LauncherSettings)
    fun changePin()
    fun addWidget()
    fun removeWidget(id: Int)
    fun openAccessibility()
    fun chooseCity()
    fun useMyLocation()
    fun openWebPage(address: String)
}

/** The state of the phone that the settings screen shows. */
data class SetupState(
    val isDefaultLauncher: Boolean = true,
    val hasUsageAccess: Boolean = false,
    val lockServiceOn: Boolean = false,
)
