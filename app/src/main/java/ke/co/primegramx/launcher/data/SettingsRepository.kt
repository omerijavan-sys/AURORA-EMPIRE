package ke.co.primegramx.launcher.data

import android.content.Context
import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import java.io.IOException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

private val Context.settingsStore by preferencesDataStore(name = "settings")

class SettingsRepository(private val context: Context) {

    val settings: Flow<LauncherSettings> = context.settingsStore.data
        // An unreadable file must not stop the home screen: fall back to the defaults.
        .catch { if (it is IOException) emit(emptyPreferences()) else throw it }
        .map(::read)
        .distinctUntilChanged()

    /** Changes settings in one atomic step. */
    suspend fun update(change: (LauncherSettings) -> LauncherSettings) {
        context.settingsStore.edit { preferences -> write(preferences, change(read(preferences))) }
    }

    private object Keys {
        val theme = stringPreferencesKey("theme")
        val autoSunset = booleanPreferencesKey("auto_sunset")
        val materialYou = booleanPreferencesKey("material_you")
        val iconPack = stringPreferencesKey("icon_pack")
        val iconShape = stringPreferencesKey("icon_shape")
        val look = stringPreferencesKey("look")
        val iconSize = intPreferencesKey("icon_size")
        val labelColor = stringPreferencesKey("label_color")
        val showLabels = booleanPreferencesKey("show_labels")
        val gestures = stringSetPreferencesKey("gestures")
        val hiddenApps = stringSetPreferencesKey("hidden_apps")
        val pinHash = stringPreferencesKey("pin_hash")
        val biometricUnlock = booleanPreferencesKey("biometric_unlock")
        val folderChoices = stringSetPreferencesKey("folder_choices")
        val focusMode = booleanPreferencesKey("focus_mode")
        val showWidgets = booleanPreferencesKey("show_widgets")
        val widgetHeight = intPreferencesKey("widget_height")
        val appWidgets = stringPreferencesKey("app_widgets")
        val place = stringPreferencesKey("place")
        val usageHintDismissed = booleanPreferencesKey("usage_hint_dismissed")
    }

    private inline fun <reified E : Enum<E>> enumOr(name: String?, default: E): E =
        enumValues<E>().firstOrNull { it.name == name } ?: default

    private fun read(p: Preferences): LauncherSettings {
        val defaults = LauncherSettings()
        // Entries look like "SwipeUp=OpenApp=<app key>" and "<app key>=Work".
        val gestures = p[Keys.gestures].orEmpty().mapNotNull { entry ->
            val parts = entry.split("=", limit = 3)
            val kind = GestureKind.entries.firstOrNull { it.name == parts[0] } ?: return@mapNotNull null
            val type = ActionType.entries.firstOrNull { it.name == parts.getOrNull(1) } ?: return@mapNotNull null
            kind to GestureAction(type, parts.getOrElse(2) { "" })
        }.toMap()
        val folders = p[Keys.folderChoices].orEmpty().mapNotNull { entry ->
            val category = AppCategory.entries.firstOrNull { it.name == entry.substringAfterLast('=') }
            category?.let { entry.substringBeforeLast('=') to it }
        }.toMap()
        val place = p[Keys.place]?.split("|", limit = 3)?.let { parts ->
            val latitude = parts.getOrNull(0)?.toDoubleOrNull()
            val longitude = parts.getOrNull(1)?.toDoubleOrNull()
            if (latitude == null || longitude == null) null else Place(parts.getOrElse(2) { "" }, latitude, longitude)
        }
        return LauncherSettings(
            theme = enumOr(p[Keys.theme], defaults.theme),
            autoSunset = p[Keys.autoSunset] ?: defaults.autoSunset,
            materialYou = p[Keys.materialYou] ?: defaults.materialYou,
            iconPack = p[Keys.iconPack] ?: defaults.iconPack,
            iconShape = enumOr(p[Keys.iconShape], defaults.iconShape),
            look = enumOr(p[Keys.look], defaults.look),
            iconSize = (p[Keys.iconSize] ?: defaults.iconSize).coerceIn(LauncherSettings.iconSizes),
            labelColor = enumOr(p[Keys.labelColor], defaults.labelColor),
            showLabels = p[Keys.showLabels] ?: defaults.showLabels,
            gestures = DefaultGestures + gestures,
            hiddenApps = p[Keys.hiddenApps].orEmpty(),
            pinHash = p[Keys.pinHash] ?: defaults.pinHash,
            biometricUnlock = p[Keys.biometricUnlock] ?: defaults.biometricUnlock,
            folderChoices = folders,
            focusMode = p[Keys.focusMode] ?: defaults.focusMode,
            showWidgets = p[Keys.showWidgets] ?: defaults.showWidgets,
            widgetHeight = (p[Keys.widgetHeight] ?: defaults.widgetHeight).coerceIn(LauncherSettings.widgetHeights),
            appWidgets = p[Keys.appWidgets].orEmpty().split(",").mapNotNull { it.toIntOrNull() },
            place = place,
            usageHintDismissed = p[Keys.usageHintDismissed] ?: defaults.usageHintDismissed,
        )
    }

    private fun write(p: MutablePreferences, s: LauncherSettings) {
        p[Keys.theme] = s.theme.name
        p[Keys.autoSunset] = s.autoSunset
        p[Keys.materialYou] = s.materialYou
        p[Keys.iconPack] = s.iconPack
        p[Keys.iconShape] = s.iconShape.name
        p[Keys.look] = s.look.name
        p[Keys.iconSize] = s.iconSize
        p[Keys.labelColor] = s.labelColor.name
        p[Keys.showLabels] = s.showLabels
        p[Keys.gestures] = s.gestures.map { (kind, action) -> "${kind.name}=${action.type.name}=${action.appKey}" }.toSet()
        p[Keys.hiddenApps] = s.hiddenApps
        p[Keys.pinHash] = s.pinHash
        p[Keys.biometricUnlock] = s.biometricUnlock
        p[Keys.folderChoices] = s.folderChoices.map { (key, category) -> "$key=${category.name}" }.toSet()
        p[Keys.focusMode] = s.focusMode
        p[Keys.showWidgets] = s.showWidgets
        p[Keys.widgetHeight] = s.widgetHeight
        p[Keys.appWidgets] = s.appWidgets.joinToString(",")
        val place = s.place
        if (place == null) {
            p.remove(Keys.place)
        } else {
            p[Keys.place] = "${place.latitude}|${place.longitude}|${place.name}"
        }
        p[Keys.usageHintDismissed] = s.usageHintDismissed
    }
}
