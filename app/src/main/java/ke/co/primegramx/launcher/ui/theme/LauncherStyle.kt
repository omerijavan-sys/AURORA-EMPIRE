package ke.co.primegramx.launcher.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import ke.co.primegramx.launcher.data.LabelColor
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.SystemLook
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
    val base = auroraStyle(theme, settings, light, content, label, shadowColor)
    return when (settings.look) {
        SystemLook.Aurora -> base
        SystemLook.Android -> base.copy(
            accent = if (light) Color(0xFF0B57D0) else Color(0xFFA8C7FA),
            panel = if (light) Color(0xFFFEF7FF) else Color(0xFF141218),
            glassFill = vertical(
                if (light) Color.White.copy(alpha = 0.74f) else Color(0xFF2B2930).copy(alpha = 0.72f),
                if (light) Color.White.copy(alpha = 0.66f) else Color(0xFF2B2930).copy(alpha = 0.62f),
            ),
            glassEdge = vertical(
                Color.White.copy(alpha = if (light) 0.9f else 0.14f),
                Color.White.copy(alpha = if (light) 0.4f else 0.05f),
            ),
        )
        // Liquid glass: more see-through, with a bright edge that catches light at the top left and bottom right.
        SystemLook.Apple -> base.copy(
            accent = if (light) Color(0xFF007AFF) else Color(0xFF0A84FF),
            panel = if (light) Color(0xE6F2F2F7) else Color(0xD60B0B14),
            glassFill = vertical(
                if (light) Color.White.copy(alpha = 0.50f) else Color.White.copy(alpha = 0.17f),
                if (light) Color.White.copy(alpha = 0.34f) else Color.White.copy(alpha = 0.07f),
            ),
            glassEdge = Brush.linearGradient(
                listOf(Color.White.copy(alpha = 0.85f), Color.White.copy(alpha = 0.06f), Color.White.copy(alpha = 0.45f)),
            ),
        )
        SystemLook.Harmony -> base.copy(
            accent = if (light) Color(0xFF0A59F7) else Color(0xFF5E9BFF),
            panel = if (light) Color(0xF2F1F3F5) else Color(0xF0121316),
            glassFill = vertical(
                if (light) Color.White.copy(alpha = 0.66f) else Color.White.copy(alpha = 0.16f),
                if (light) Color.White.copy(alpha = 0.58f) else Color.White.copy(alpha = 0.12f),
            ),
            glassEdge = vertical(
                Color.White.copy(alpha = if (light) 0.8f else 0.30f),
                Color.White.copy(alpha = if (light) 0.3f else 0.08f),
            ),
        )
    }
}

private fun auroraStyle(
    theme: ThemeMode,
    settings: LauncherSettings,
    light: Boolean,
    content: Color,
    label: Color,
    shadowColor: Color?,
): LauncherStyle {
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
