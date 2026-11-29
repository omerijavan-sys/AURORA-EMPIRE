package ke.co.primegramx.launcher.home

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import ke.co.primegramx.launcher.ui.theme.Brand
import kotlin.math.PI
import kotlin.math.sin

private data class Sky(
    val top: Color,
    val horizon: Color,
    val ray: Color,
    val rayTip: Color,
    val glow: Color,
)

private val DayPart.sky: Sky
    get() = when (this) {
        DayPart.Morning -> Sky(
            top = Color(0xFF14234F),
            horizon = Color(0xFF2A1436),
            ray = Brand.NeonBlue,
            rayTip = Color(0xFFFF9E7A),
            glow = Color(0xFFFF8A6B),
        )
        DayPart.Afternoon -> Sky(
            top = Color(0xFF0B2A5B),
            horizon = Color(0xFF1B1147),
            ray = Brand.NeonBlue,
            rayTip = Brand.ElectricPurple,
            glow = Brand.NeonBlue,
        )
        DayPart.Night -> Sky(
            top = Brand.DeepBlack,
            horizon = Color(0xFF120A24),
            ray = Brand.ElectricPurple,
            rayTip = Brand.NeonBlue,
            glow = Brand.ElectricPurple,
        )
    }

private const val RAYS = 56

/**
 * An aurora curtain drawn in code: no image files and no animation loop.
 * It is drawn once into its own layer and only changes when the time of day does.
 */
@Composable
fun AuroraWallpaper(dayPart: DayPart, modifier: Modifier = Modifier) {
    Crossfade(
        targetState = dayPart,
        modifier = modifier,
        animationSpec = spring(stiffness = Spring.StiffnessVeryLow),
        label = "wallpaper",
    ) { part ->
        Spacer(
            Modifier
                .fillMaxSize()
                .graphicsLayer()
                .drawWithCache {
                    val sky = part.sky
                    val width = size.width
                    val height = size.height
                    val background = Brush.verticalGradient(
                        0f to sky.top,
                        0.55f to sky.horizon,
                        1f to Brand.DeepBlack,
                    )
                    val glow = Brush.radialGradient(
                        colors = listOf(sky.glow.copy(alpha = 0.30f), Color.Transparent),
                        center = Offset(width * 0.1f, height * 0.72f),
                        radius = width * 0.95f,
                    )
                    val step = width / (RAYS - 1)
                    val rays = List(RAYS) { index ->
                        val t = index / (RAYS - 1f)
                        val foot = height * (0.46f + 0.07f * sin(t * 2.2f * PI.toFloat()) - 0.08f * t)
                        val length = height * (0.22f + 0.10f * sin(t * 5.3f * PI.toFloat() + 1f))
                        val strength = 0.10f + 0.07f * sin(t * 13f * PI.toFloat())
                        val start = Offset(index * step, foot - length)
                        val end = Offset(index * step, foot)
                        val brush = Brush.verticalGradient(
                            0f to Color.Transparent,
                            0.45f to sky.rayTip.copy(alpha = strength * 0.7f),
                            0.9f to sky.ray.copy(alpha = strength * 1.8f),
                            1f to Color.Transparent,
                            startY = start.y,
                            endY = end.y,
                        )
                        Triple(brush, start, end)
                    }
                    onDrawBehind {
                        drawRect(background)
                        drawRect(glow)
                        rays.forEach { (brush, start, end) ->
                            drawLine(brush, start, end, strokeWidth = step * 2.4f, cap = StrokeCap.Butt)
                        }
                    }
                },
        )
    }
}
