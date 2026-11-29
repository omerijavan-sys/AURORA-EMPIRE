package ke.co.primegramx.studio.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

object Brand {
    val Black = Color(0xFF0A0A0A)
    val Purple = Color(0xFF7C3AED)
    val Blue = Color(0xFF00D4FF)
    val Surface = Color(0xFF141417)
    val SurfaceHigh = Color(0xFF1F1F24)
    val Line = Color(0x1FFFFFFF)
    val Text = Color(0xFFF4F4F6)
    val Muted = Color(0xFF9C9CA8)
    val Danger = Color(0xFFFF6B7A)

    /** Purple to blue: used for the one main action on a screen. */
    val Gradient = Brush.linearGradient(listOf(Purple, Blue))
}

private val Colors = darkColorScheme(
    primary = Brand.Purple,
    onPrimary = Color.White,
    secondary = Brand.Blue,
    onSecondary = Brand.Black,
    background = Brand.Black,
    onBackground = Brand.Text,
    surface = Brand.Surface,
    onSurface = Brand.Text,
    surfaceVariant = Brand.SurfaceHigh,
    onSurfaceVariant = Brand.Muted,
    surfaceContainer = Brand.SurfaceHigh,
    surfaceContainerHigh = Brand.SurfaceHigh,
    surfaceContainerLow = Brand.Surface,
    outline = Brand.Line,
    error = Brand.Danger,
)

private val Type = Typography(
    headlineMedium = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.02).em),
    titleLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium),
)

@Composable
fun StudioTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = Colors, typography = Type, content = content)
}
