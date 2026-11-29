package ke.co.primegramx.launcher.home

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass

/** Takes the clock's place while an icon is being dragged. */
@Composable
fun RemoveZone(isActive: Boolean, modifier: Modifier = Modifier) {
    val fill by animateColorAsState(
        targetValue = if (isActive) Brand.ElectricPurple else Color.Transparent,
        animationSpec = spring(),
        label = "removeFill",
    )
    val scale by animateFloatAsState(if (isActive) 1.1f else 1f, spring(dampingRatio = 0.5f), label = "removeScale")

    Box(modifier, contentAlignment = Alignment.Center) {
        Text(
            text = "Remove from home",
            color = if (isActive) Color.White else LocalStyle.current.content,
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                }
                .glass()
                .background(fill)
                .padding(horizontal = 24.dp, vertical = 16.dp),
        )
    }
}
