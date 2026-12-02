package ke.co.primegramx.launcher.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** The row of dots above the iPhone dock. Aurora has one home page, so only the first dot is lit. */
@Composable
fun PageDots(modifier: Modifier = Modifier) {
    val content = LocalStyle.current.content
    Row(
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        modifier = modifier,
    ) {
        Box(Modifier.size(7.dp).background(content, CircleShape))
        Box(Modifier.size(7.dp).background(content.copy(alpha = 0.35f), CircleShape))
        Box(Modifier.size(7.dp).background(content.copy(alpha = 0.35f), CircleShape))
    }
}
