package ke.co.primegramx.launcher.widgets

import android.text.format.DateUtils
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.ui.theme.LocalStyle

@Composable
fun CalendarPage(viewModel: WidgetsViewModel, actions: WidgetActions) {
    val state by viewModel.calendar.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val style = LocalStyle.current
    val request = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        viewModel.refreshDevice()
    }

    if (!state.hasPermission) {
        Prompt("See your next events here", "Allow calendar") {
            request.launch(android.Manifest.permission.READ_CALENDAR)
        }
        return
    }
    if (state.events.isEmpty()) {
        Prompt("Nothing in your calendar this week")
        return
    }
    LazyColumn(Modifier.fillMaxSize()) {
        items(state.events, key = { "${it.id} ${it.begin}" }) { event ->
            // All-day events are stored as midnight UTC.
            val flags = if (event.allDay) {
                DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_UTC
            } else {
                DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_ABBREV_WEEKDAY
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .clickable { actions.openEvent(event.id) }
                    .padding(vertical = 4.dp),
            ) {
                Text(
                    text = event.title,
                    color = style.content,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = DateUtils.formatDateTime(context, event.begin, flags),
                    color = style.contentMuted,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}
