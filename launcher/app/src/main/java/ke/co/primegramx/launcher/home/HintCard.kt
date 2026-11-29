package ke.co.primegramx.launcher.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.components.AccentButton
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass

/** A short suggestion with one action. */
@Composable
fun HintCard(
    message: String,
    actionLabel: String,
    onAction: () -> Unit,
    modifier: Modifier = Modifier,
    onDismiss: (() -> Unit)? = null,
) {
    Column(modifier.fillMaxWidth().glass().padding(start = 16.dp, top = 12.dp, end = 8.dp, bottom = 4.dp)) {
        Text(message, color = LocalStyle.current.content, style = MaterialTheme.typography.bodyMedium)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            if (onDismiss != null) AccentButton("Not now", onDismiss)
            AccentButton(actionLabel, onAction)
        }
    }
}
