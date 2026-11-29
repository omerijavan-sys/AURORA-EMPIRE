package ke.co.primegramx.launcher.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import ke.co.primegramx.launcher.data.ActionType
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.GestureAction
import ke.co.primegramx.launcher.data.GestureKind
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.ui.components.ChoiceDialog

/** Every gesture can run any action or open any app. */
@Composable
fun GestureSettings(settings: LauncherSettings, apps: List<AppInfo>, actions: SettingsActions) {
    var editing by remember { mutableStateOf<GestureKind?>(null) }
    var pickingApp by remember { mutableStateOf(false) }

    SettingsGroup("Gestures on the home screen") {
        GestureKind.entries.forEach { kind ->
            val action = settings.action(kind)
            val description = if (action.type == ActionType.OpenApp) {
                val app = apps.firstOrNull { it.key == action.appKey }
                if (app != null) "Open ${app.label}" else "Open an app that is no longer available"
            } else {
                action.type.title
            }
            SettingRow(kind.title, description) {
                pickingApp = false
                editing = kind
            }
        }
    }

    val kind = editing ?: return

    fun save(action: GestureAction) {
        editing = null
        actions.update { it.copy(gestures = it.gestures + (kind to action)) }
    }

    if (pickingApp) {
        ChoiceDialog(
            title = "${kind.title} opens",
            options = apps,
            label = { it.label },
            selected = apps.firstOrNull { it.key == settings.action(kind).appKey },
            onPick = { save(GestureAction(ActionType.OpenApp, it.key)) },
            onDismiss = { editing = null },
        )
    } else {
        ChoiceDialog(
            title = kind.title,
            options = ActionType.entries,
            label = { it.title },
            selected = settings.action(kind).type,
            onPick = { type -> if (type == ActionType.OpenApp) pickingApp = true else save(GestureAction(type)) },
            onDismiss = { editing = null },
        )
    }
}
