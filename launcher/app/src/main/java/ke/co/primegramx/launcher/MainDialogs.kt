package ke.co.primegramx.launcher

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.components.DialogAction

/** The dialogs that can appear over any screen. */
sealed interface MainDialog {
    data object HomeMenu : MainDialog
    data object LockService : MainDialog
    data object WidgetPicker : MainDialog
    data object City : MainDialog
    data class LimitReached(val appName: String, val minutes: Int) : MainDialog
    class CreatePin(val then: () -> Unit) : MainDialog
    class EnterPin(val hash: String, val then: () -> Unit) : MainDialog
}

/** Shown after holding an empty part of the home screen. */
@Composable
fun HomeMenuDialog(onSettings: () -> Unit, onAddWidget: () -> Unit, onScreenTime: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Home screen") },
        text = {
            Column {
                MenuRow("Launcher settings", onSettings)
                MenuRow("Add an Android widget", onAddWidget)
                MenuRow("Screen time", onScreenTime)
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { DialogAction("Close") } },
    )
}

@Composable
private fun MenuRow(text: String, onClick: () -> Unit) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyLarge,
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 14.dp),
    )
}
