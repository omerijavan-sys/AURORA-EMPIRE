package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.R
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand

private const val PRIMEGRAM = "https://primegramx.co.ke/"

/** Opens the Primegram X website, where it can be downloaded. */
@Composable
fun PrimegramCard(modifier: Modifier = Modifier) {
    val links = LocalUriHandler.current
    val shape = RoundedCornerShape(18.dp)
    Row(
        modifier
            .fillMaxWidth()
            // A phone with no browser has nothing to open the address with.
            .pressable(shape = shape, onClick = { runCatching { links.openUri(PRIMEGRAM) } })
            .background(Brand.Surface)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(painterResource(R.drawable.primegram), contentDescription = null, modifier = Modifier.size(48.dp))
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text("Get Primegram X", style = MaterialTheme.typography.titleMedium, color = Brand.Text)
            Text(
                "Posts, Reels, messages and music in one app",
                style = MaterialTheme.typography.bodyMedium,
                color = Brand.Muted,
            )
        }
    }
}
