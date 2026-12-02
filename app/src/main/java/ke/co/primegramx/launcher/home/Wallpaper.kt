package ke.co.primegramx.launcher.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import ke.co.primegramx.launcher.data.SystemLook
import ke.co.primegramx.launcher.data.ThemeMode

private val DarkSky = Brush.verticalGradient(listOf(Color(0xFF1C1A26), Color(0xFF0A0A0A)))
private val LightSky = Brush.linearGradient(listOf(Color(0xFFE6DBFF), Color(0xFFF8F6FF), Color(0xFFD4F4FF)))

/** A soft Pixel-style wash: a deep blue field with a warm and a green bloom. */
private val AndroidSky = Brush.radialGradient(
    colors = listOf(Color(0xFF3B6EA8), Color(0xFF1F3A5F), Color(0xFF0F1B2E)),
    center = Offset(300f, 500f),
    radius = 1700f,
)

/** The iPhone look: a deep blue sweep into violet and pink, which liquid glass shows off well. */
private val AppleSky = Brush.linearGradient(
    colors = listOf(Color(0xFF0A3D91), Color(0xFF5B3FD6), Color(0xFFD1488B), Color(0xFFFF8F5C)),
    start = Offset(0f, 0f),
    end = Offset(900f, 2400f),
)

/** HarmonyOS: clear sky blues. */
private val HarmonySky = Brush.linearGradient(
    colors = listOf(Color(0xFF1E5FD0), Color(0xFF4A8FE0), Color(0xFF5FA4E6)),
    start = Offset(0f, 0f),
    end = Offset(700f, 2200f),
)

/** The background that goes with each theme. The Aurora theme takes on the colours of the chosen look. */
@Composable
fun Wallpaper(theme: ThemeMode, dayPart: DayPart, look: SystemLook = SystemLook.Aurora) {
    when (theme) {
        ThemeMode.Aurora -> when (look) {
            SystemLook.Aurora -> AuroraWallpaper(dayPart)
            SystemLook.Android -> Box(Modifier.fillMaxSize().background(AndroidSky))
            SystemLook.Apple -> Box(Modifier.fillMaxSize().background(AppleSky))
            SystemLook.Harmony -> Box(Modifier.fillMaxSize().background(HarmonySky))
        }
        ThemeMode.Dark -> Box(Modifier.fillMaxSize().background(DarkSky))
        // True black switches OLED pixels off.
        ThemeMode.Amoled -> Box(Modifier.fillMaxSize().background(Color.Black))
        ThemeMode.Light -> Box(Modifier.fillMaxSize().background(LightSky))
    }
}
