package ke.co.primegramx.launcher.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.theme.Brand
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
        Text(message, color = Color.White, style = MaterialTheme.typography.bodyMedium)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            val colors = ButtonDefaults.textButtonColors(contentColor = Brand.NeonBlue)
            if (onDismiss != null) {
                TextButton(onClick = onDismiss, colors = colors) { Text("Not now") }
            }
            TextButton(onClick = onAction, colors = colors) { Text(actionLabel) }
        }
    }
}
