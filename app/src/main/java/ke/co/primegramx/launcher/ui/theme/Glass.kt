package ke.co.primegramx.launcher.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.dp

val GlassShape = RoundedCornerShape(24.dp)

/**
 * A translucent pane over the wallpaper. No live blur, so it costs almost nothing to draw.
 * The Apple look adds a band of light across the top, like liquid glass catching a lamp.
 */
@Composable
fun Modifier.glass(shape: Shape = LocalLook.current.glassShape): Modifier {
    val style = LocalStyle.current
    val look = LocalLook.current
    val lit = this
        .clip(shape)
        .background(style.glassFill)
    val sheen = if (look.sheen) {
        lit.background(
            Brush.verticalGradient(
                0f to Color.White.copy(alpha = if (style.isLight) 0.34f else 0.16f),
                0.45f to Color.Transparent,
            ),
        )
    } else {
        lit
    }
    return sheen.border(look.edgeWidth, style.glassEdge, shape)
}
