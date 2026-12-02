package ke.co.primegramx.launcher.ui.theme

import android.os.Build
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.R
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.ThemeMode

/** Space Grotesk, used for the clock and big numbers. App names use the phone's font so every language shows. */
val ClockFont = FontFamily(Font(R.font.space_grotesk))

private val DarkColors = darkColorScheme(
    primary = Brand.ElectricPurple,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF3B1D78),
    onPrimaryContainer = Color(0xFFEBDDFF),
    secondary = Brand.NeonBlue,
    onSecondary = Brand.DeepBlack,
    secondaryContainer = Color(0xFF2E2352),
    onSecondaryContainer = Color(0xFFEBDDFF),
    background = Brand.DeepBlack,
    onBackground = Color.White,
    surface = Color(0xFF15121F),
    onSurface = Color(0xFFF4F2FF),
    onSurfaceVariant = Color(0xFFC9C3DE),
    surfaceContainer = Color(0xFF1A1626),
    surfaceContainerHigh = Color(0xFF221D31),
    surfaceContainerHighest = Color(0xFF2B253D),
)

private val AmoledColors = DarkColors.copy(
    background = Color.Black,
    surface = Color.Black,
    surfaceContainer = Color(0xFF0D0D0F),
    surfaceContainerHigh = Color(0xFF141417),
    surfaceContainerHighest = Color(0xFF1C1C21),
)

private val LightColors = lightColorScheme(
    primary = Brand.ElectricPurple,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFEBDDFF),
    onPrimaryContainer = Color(0xFF24005B),
    secondary = Color(0xFF6D28D9),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE4DAFF),
    onSecondaryContainer = Color(0xFF24005B),
    background = Color(0xFFF6F3FF),
    onBackground = Color(0xFF17102B),
    surface = Color(0xFFFDFCFF),
    onSurface = Color(0xFF17102B),
    onSurfaceVariant = Color(0xFF4B4462),
    surfaceContainer = Color(0xFFF3EFFC),
    surfaceContainerHigh = Color(0xFFEDE8F8),
    surfaceContainerHighest = Color(0xFFE7E1F4),
)

private val Corner = RoundedCornerShape(24.dp)

private val AuroraShapes = Shapes(
    extraSmall = Corner, // menus
    small = Corner,
    medium = Corner,
    large = Corner,
    extraLarge = Corner,
)

/** Brand colours by default. The Material You setting uses the phone's colours on Android 12 and later. */
@Composable
fun AuroraTheme(theme: ThemeMode, settings: LauncherSettings, content: @Composable () -> Unit) {
    val context = LocalContext.current
    val light = theme == ThemeMode.Light
    val colors = if (settings.materialYou && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (light) dynamicLightColorScheme(context) else dynamicDarkColorScheme(context)
    } else {
        when (theme) {
            ThemeMode.Light -> LightColors
            ThemeMode.Amoled -> AmoledColors
            else -> DarkColors
        }
    }
    val style = remember(theme, settings.labelColor, settings.look) { launcherStyle(theme, settings) }
    val look = remember(settings.look) { lookSpec(settings.look) }
    CompositionLocalProvider(LocalStyle provides style, LocalLook provides look) {
        MaterialTheme(colorScheme = colors, shapes = AuroraShapes, content = content)
    }
}
