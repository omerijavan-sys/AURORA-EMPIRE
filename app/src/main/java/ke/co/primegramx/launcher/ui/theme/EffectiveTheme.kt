package ke.co.primegramx.launcher.ui.theme

import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.ThemeMode
import ke.co.primegramx.launcher.widgets.SunPosition
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * The theme to show right now. With automatic switching it is Light while the sun is up
 * at the chosen place (06:00 to 18:00 without one), and the chosen theme after dark.
 */
fun effectiveTheme(settings: LauncherSettings, now: LocalDateTime, zone: ZoneId = ZoneId.systemDefault()): ThemeMode {
    if (!settings.autoSunset) return settings.theme
    val place = settings.place
    val isDay = if (place == null) {
        now.hour in 6..17
    } else {
        SunPosition.isDaytime(now.atZone(zone).toInstant().toEpochMilli(), place.latitude, place.longitude)
    }
    return when {
        isDay -> ThemeMode.Light
        settings.theme == ThemeMode.Light -> ThemeMode.Aurora
        else -> settings.theme
    }
}
