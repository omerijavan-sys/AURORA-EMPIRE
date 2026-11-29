package ke.co.primegramx.launcher.privacy

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.drawer.AppRow
import ke.co.primegramx.launcher.home.HomeUiState
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.Screen
import ke.co.primegramx.launcher.ui.components.Panel
import ke.co.primegramx.launcher.ui.components.PanelHeader
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** Only reachable after the PIN or fingerprint. */
@Composable
fun HiddenAppsScreen(state: HomeUiState, iconCache: IconCache, homeSignal: Int, actions: LauncherActions) {
    val hidden = state.allApps.filter { it.key in state.settings.hiddenApps }
    Panel {
        PanelHeader("Hidden apps") { actions.show(Screen.Home) }
        Text(
            text = if (hidden.isEmpty()) {
                "Nothing is hidden. In the app list, hold an app and choose Hide app."
            } else {
                "Tap to open. Hold to unhide. Android's own settings still list these apps."
            },
            color = LocalStyle.current.contentMuted,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
        )
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp)) {
            items(hidden, key = { it.key }) { app ->
                AppRow(app, iconCache, state.settings.iconSize, homeSignal, actions, isHidden = true)
            }
        }
    }
}
