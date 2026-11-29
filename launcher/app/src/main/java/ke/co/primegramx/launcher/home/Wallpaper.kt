package ke.co.primegramx.launcher.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import ke.co.primegramx.launcher.data.ThemeMode

private val DarkSky = Brush.verticalGradient(listOf(Color(0xFF1C1A26), Color(0xFF0A0A0A)))
private val LightSky = Brush.linearGradient(listOf(Color(0xFFE6DBFF), Color(0xFFF8F6FF), Color(0xFFD4F4FF)))

/** The background that goes with each theme. */
@Composable
fun Wallpaper(theme: ThemeMode, dayPart: DayPart) {
    when (theme) {
        ThemeMode.Aurora -> AuroraWallpaper(dayPart)
        ThemeMode.Dark -> Box(Modifier.fillMaxSize().background(DarkSky))
        // True black switches OLED pixels off.
        ThemeMode.Amoled -> Box(Modifier.fillMaxSize().background(Color.Black))
        ThemeMode.Light -> Box(Modifier.fillMaxSize().background(LightSky))
    }
}
