package ke.co.primegramx.launcher.ui.theme

import android.os.Build
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.R

/** Space Grotesk, used for the clock. App names use the phone's font so every language shows. */
val ClockFont = FontFamily(Font(R.font.space_grotesk))

private val BrandColors = darkColorScheme(
    primary = Brand.ElectricPurple,
    onPrimary = Color.White,
    secondary = Brand.NeonBlue,
    onSecondary = Brand.DeepBlack,
    background = Brand.DeepBlack,
    onBackground = Color.White,
    surface = Color(0xFF15121F),
    onSurface = Color(0xFFF4F2FF),
    onSurfaceVariant = Color(0xFFC9C3DE),
    surfaceContainer = Color(0xFF1A1626),
    surfaceContainerHigh = Color(0xFF221D31),
)

private val Corner = RoundedCornerShape(24.dp)

private val AuroraShapes = Shapes(
    extraSmall = Corner, // menus
    small = Corner,
    medium = Corner,
    large = Corner,
    extraLarge = Corner,
)

/** Brand colours by default. [useDynamicColor] switches to Material You on Android 12 and later. */
@Composable
fun AuroraTheme(useDynamicColor: Boolean = false, content: @Composable () -> Unit) {
    val context = LocalContext.current
    val colors = if (useDynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        dynamicDarkColorScheme(context)
    } else {
        BrandColors
    }
    MaterialTheme(colorScheme = colors, shapes = AuroraShapes, content = content)
}
