package ke.co.primegramx.launcher.settings

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.R
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass

private const val PRIMEGRAM = "https://primegramx.co.ke/"

/** Opens the Primegram X website, where it can be downloaded. */
@Composable
fun PrimegramCard(open: (String) -> Unit) {
    val style = LocalStyle.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, top = 20.dp, end = 16.dp)
            .glass()
            .clickable(role = Role.Button) { open(PRIMEGRAM) }
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        Image(painterResource(R.drawable.primegram), contentDescription = null, modifier = Modifier.size(48.dp))
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text("Get Primegram X", color = style.content, style = MaterialTheme.typography.bodyLarge)
            Text(
                "Posts, Reels, messages and music in one app",
                color = style.contentMuted,
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}
