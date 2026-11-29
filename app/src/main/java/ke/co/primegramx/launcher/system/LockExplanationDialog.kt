package ke.co.primegramx.launcher.system

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import ke.co.primegramx.launcher.R

/** Asked once the user double taps without the lock service turned on. */
@Composable
fun LockExplanationDialog(onOpenSettings: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Turn on double tap to lock") },
        text = {
            Text(
                "In Accessibility settings, turn on \"${stringResource(R.string.lock_service_name)}\". " +
                    "It can only lock the screen and open notifications.\n\n" +
                    "If Android says the setting is restricted, open this app's App info page, " +
                    "tap the menu and choose Allow restricted settings.",
            )
        },
        confirmButton = {
            TextButton(onClick = onOpenSettings) {
                Text("Open settings", color = MaterialTheme.colorScheme.secondary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Not now", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        },
    )
}
