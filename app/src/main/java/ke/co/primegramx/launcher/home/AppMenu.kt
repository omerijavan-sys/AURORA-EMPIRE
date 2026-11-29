package ke.co.primegramx.launcher.home

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppInfo

/** The long-press menu. [primaryLabel] adds to or removes from the home screen. */
@Composable
fun AppMenu(
    expanded: Boolean,
    app: AppInfo,
    primaryLabel: String,
    onPrimary: () -> Unit,
    actions: HomeActions,
    onDismiss: () -> Unit,
) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        Text(
            text = app.label,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.secondary,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
        )
        DropdownMenuItem(
            text = { Text(primaryLabel) },
            onClick = {
                onDismiss()
                onPrimary()
            },
        )
        DropdownMenuItem(
            text = { Text("App info") },
            onClick = {
                onDismiss()
                actions.openAppInfo(app)
            },
        )
        // Android does not let preinstalled apps be uninstalled.
        if (!app.isSystemApp) {
            DropdownMenuItem(
                text = { Text("Uninstall") },
                onClick = {
                    onDismiss()
                    actions.uninstall(app)
                },
            )
        }
    }
}
