package ke.co.primegramx.launcher.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import ke.co.primegramx.launcher.data.LabelColor
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.ThemeMode

/** The parts of a theme that Material doesn't cover: what sits on the wallpaper, and the glass. */
@Immutable
data class LauncherStyle(
    val isLight: Boolean,
    val content: Color,
    val contentMuted: Color,
    val accent: Color,
    /** Background of full screens such as the app drawer. */
    val panel: Color,
    val glassFill: Brush,
    val glassEdge: Brush,
    val label: Color,
    val labelShadow: Shadow?,
)

private fun vertical(top: Color, bottom: Color) = Brush.verticalGradient(listOf(top, bottom))

fun launcherStyle(theme: ThemeMode, settings: LauncherSettings): LauncherStyle {
    val light = theme == ThemeMode.Light
    val content = if (light) Color(0xFF17102B) else Color.White
    val label = settings.labelColor.argb?.let { Color(it) } ?: content
    val shadowColor = when {
        settings.labelColor == LabelColor.Black -> Color.White.copy(alpha = 0.6f)
        settings.labelColor == LabelColor.Auto && light -> null
        else -> Color.Black.copy(alpha = 0.6f)
    }
    return LauncherStyle(
        isLight = light,
        content = content,
        contentMuted = content.copy(alpha = 0.72f),
        accent = if (light) Color(0xFF6D28D9) else Brand.NeonBlue,
        panel = when (theme) {
            ThemeMode.Light -> Color(0xF7F6F3FF)
            ThemeMode.Amoled -> Color.Black
            ThemeMode.Dark -> Color(0xFA101014)
            ThemeMode.Aurora -> Color(0xF20B0817)
        },
        // Light catches the top edge and fades towards the bottom.
        glassFill = when (theme) {
            ThemeMode.Light -> vertical(Color.White.copy(alpha = 0.82f), Color.White.copy(alpha = 0.62f))
            ThemeMode.Amoled -> vertical(Color.White.copy(alpha = 0.10f), Color.White.copy(alpha = 0.05f))
            else -> vertical(Color.White.copy(alpha = 0.16f), Color.White.copy(alpha = 0.06f))
        },
        glassEdge = if (light) {
            vertical(Color.White, Brand.ElectricPurple.copy(alpha = 0.18f))
        } else {
            vertical(Color.White.copy(alpha = 0.38f), Color.White.copy(alpha = 0.06f))
        },
        label = label,
        labelShadow = shadowColor?.let { Shadow(color = it, offset = Offset(0f, 1f), blurRadius = 4f) },
    )
}

val LocalStyle = staticCompositionLocalOf { launcherStyle(ThemeMode.Aurora, LauncherSettings()) }
