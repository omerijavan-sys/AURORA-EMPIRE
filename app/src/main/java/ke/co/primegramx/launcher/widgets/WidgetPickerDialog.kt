package ke.co.primegramx.launcher.widgets

import android.appwidget.AppWidgetProviderInfo
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.components.DialogAction

@Composable
fun WidgetPickerDialog(host: WidgetHost, onPick: (AppWidgetProviderInfo) -> Unit, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val providers by produceState<List<Pair<AppWidgetProviderInfo, Pair<String, String>>>?>(null) {
        val packages = context.packageManager
        value = host.providers().map { info ->
            val app = runCatching {
                packages.getApplicationLabel(packages.getApplicationInfo(info.provider.packageName, 0)).toString()
            }.getOrDefault(info.provider.packageName)
            info to (info.loadLabel(packages) to app)
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add a widget") },
        text = {
            val list = providers
            when {
                list == null -> Text("Looking for widgets")
                list.isEmpty() -> Text("None of your apps offer widgets")
                else -> LazyColumn(Modifier.heightIn(max = 420.dp)) {
                    items(list) { (info, names) ->
                        Column(Modifier.fillMaxWidth().clickable { onPick(info) }.padding(vertical = 10.dp)) {
                            Text(names.first, style = MaterialTheme.typography.bodyLarge)
                            Text(names.second, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { DialogAction("Cancel") } },
    )
}
