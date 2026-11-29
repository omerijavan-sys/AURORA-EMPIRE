package ke.co.primegramx.launcher.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.dp

val GlassShape = RoundedCornerShape(24.dp)

/** A translucent pane over the wallpaper. No live blur, so it costs almost nothing to draw. */
@Composable
fun Modifier.glass(shape: Shape = GlassShape): Modifier {
    val style = LocalStyle.current
    return this
        .clip(shape)
        .background(style.glassFill)
        .border(1.dp, style.glassEdge, shape)
}
