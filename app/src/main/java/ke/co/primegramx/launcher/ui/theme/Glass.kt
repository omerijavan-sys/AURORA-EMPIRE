package ke.co.primegramx.launcher.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.dp

val GlassShape = RoundedCornerShape(24.dp)

private val GlassFill = Brush.verticalGradient(
    listOf(Color.White.copy(alpha = 0.16f), Color.White.copy(alpha = 0.06f)),
)

// Light catches the top edge and fades towards the bottom.
private val GlassEdge = Brush.verticalGradient(
    listOf(Color.White.copy(alpha = 0.38f), Color.White.copy(alpha = 0.06f)),
)

/** A translucent pane over the wallpaper. No live blur, so it costs almost nothing to draw. */
fun Modifier.glass(shape: Shape = GlassShape): Modifier = this
    .clip(shape)
    .background(GlassFill)
    .border(1.dp, GlassEdge, shape)
