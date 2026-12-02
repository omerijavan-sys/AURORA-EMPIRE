package ke.co.primegramx.launcher.settings

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.BuildConfig
import ke.co.primegramx.launcher.data.IconPackRepository
import ke.co.primegramx.launcher.home.HomeUiState
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.Screen
import ke.co.primegramx.launcher.ui.components.Panel
import ke.co.primegramx.launcher.ui.components.PanelHeader

@Composable
fun SettingsScreen(
    state: HomeUiState,
    setup: SetupState,
    widgetName: (Int) -> String,
    packs: IconPackRepository,
    launcher: LauncherActions,
    actions: SettingsActions,
) {
    val settings = state.settings
    Panel {
        PanelHeader("Launcher settings") { launcher.show(Screen.Home) }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            SettingsGroup("Set up") {
                SettingRow(
                    title = "Home app",
                    value = if (setup.isDefaultLauncher) "Aurora is your home screen" else "Make Aurora your home screen",
                    onClick = launcher::setAsDefaultLauncher,
                )
                SettingRow(
                    title = "Usage access",
                    value = if (setup.hasUsageAccess) {
                        "On. Used for the smart dock and screen time."
                    } else {
                        "Off. Turn on for the smart dock and screen time."
                    },
                    onClick = launcher::openUsageAccess,
                )
                SettingRow(
                    title = "Lock and app limits",
                    value = if (setup.lockServiceOn) {
                        "On. Double tap can lock, and limits apply everywhere."
                    } else {
                        "Off. Optional, for locking by gesture and enforcing limits."
                    },
                    onClick = actions::openAccessibility,
                )
            }

            PrimegramCard(actions::openWebPage)

            LookSettings(settings, actions)
            ThemeSettings(settings, actions)
            IconSettings(settings, packs, actions)
            GestureSettings(settings, state.apps, actions)

            SettingsGroup("Widgets") {
                SwitchRow(
                    title = "Show the widget stack",
                    checked = settings.showWidgets,
                    detail = "Weather, battery, music, calendar and to-do. Drag its bottom edge to resize.",
                ) { on -> actions.update { it.copy(showWidgets = on) } }
                SettingRow("Add an Android widget", "It joins the stack", actions::addWidget)
                settings.appWidgets.forEach { id ->
                    SettingRow("Remove ${widgetName(id)}") { actions.removeWidget(id) }
                }
            }

            SettingsGroup("Weather and sunset") {
                SettingRow(
                    title = "City",
                    value = settings.place?.name ?: "Not set",
                    onClick = actions::chooseCity,
                )
                SettingRow("Use my approximate location", "Found once, then saved", actions::useMyLocation)
                if (settings.place != null) {
                    SettingRow("Forget my city") { actions.update { it.copy(place = null) } }
                }
            }

            SettingsGroup("Focus and privacy") {
                SwitchRow(
                    title = "Focus Mode",
                    checked = settings.focusMode,
                    detail = "Show only apps in the Work folder, plus phone and settings",
                ) { launcher.toggleFocus() }
                SettingRow("Screen time and app limits") { launcher.show(Screen.ScreenTime) }
                SettingRow(
                    title = "Hidden apps",
                    value = "${settings.hiddenApps.size} hidden. Hold an app to hide it.",
                ) { launcher.show(Screen.HiddenApps) }
                SettingRow(
                    title = if (settings.pinHash.isEmpty()) "Set a PIN" else "Change PIN",
                    onClick = actions::changePin,
                )
                SwitchRow("Unlock hidden apps with fingerprint or face", settings.biometricUnlock) { on ->
                    actions.update { it.copy(biometricUnlock = on) }
                }
            }

            SettingsGroup("About") {
                SettingRow("Aurora Launcher ${BuildConfig.VERSION_NAME}", "AURORA EMPIRE")
                SettingRow("Weather data from MET Norway", "Licensed under CC BY 4.0. Tap to read the licence.") {
                    actions.openWebPage("https://creativecommons.org/licenses/by/4.0/")
                }
                SettingRow("Space Grotesk font", "SIL Open Font License 1.1")
            }
            Spacer(Modifier.height(32.dp))
        }
    }
}
