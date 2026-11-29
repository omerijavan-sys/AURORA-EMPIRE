package ke.co.primegramx.launcher.data

import androidx.compose.runtime.Immutable

enum class ThemeMode(val title: String) {
    Aurora("Aurora gradient"),
    Dark("Dark"),
    Amoled("AMOLED black"),
    Light("Light"),
}

enum class IconShape(val title: String) {
    System("Phone default"),
    Circle("Circle"),
    Squircle("Squircle"),
    Rounded("Rounded square"),
    Teardrop("Teardrop"),
}

/** [argb] is null when the colour follows the theme. */
enum class LabelColor(val title: String, val argb: Long?) {
    Auto("Match theme", null),
    White("White", 0xFFFFFFFF),
    Black("Black", 0xFF0A0A0A),
    Purple("Soft purple", 0xFFC4A5FF),
    Blue("Neon blue", 0xFF00D4FF),
}

enum class GestureKind(val title: String) {
    SwipeUp("Swipe up"),
    SwipeDown("Swipe down"),
    SwipeLeft("Swipe left"),
    SwipeRight("Swipe right"),
    DoubleTap("Double tap"),
    Pinch("Pinch"),
}

enum class ActionType(val title: String) {
    None("Do nothing"),
    AppDrawer("Open all apps"),
    Search("Open Aurora Search"),
    Notifications("Show notifications"),
    QuickSettings("Show quick settings"),
    LockScreen("Lock the screen"),
    Settings("Open launcher settings"),
    ScreenTime("Open screen time"),
    FocusMode("Turn Focus Mode on or off"),
    OpenApp("Open an app"),
}

/** What a gesture does. [appKey] is only used with [ActionType.OpenApp]. */
@Immutable
data class GestureAction(val type: ActionType, val appKey: String = "")

val DefaultGestures: Map<GestureKind, GestureAction> = mapOf(
    GestureKind.SwipeUp to GestureAction(ActionType.AppDrawer),
    GestureKind.SwipeDown to GestureAction(ActionType.Notifications),
    GestureKind.SwipeLeft to GestureAction(ActionType.Search),
    GestureKind.SwipeRight to GestureAction(ActionType.ScreenTime),
    GestureKind.DoubleTap to GestureAction(ActionType.LockScreen),
    GestureKind.Pinch to GestureAction(ActionType.Settings),
)

/** A place for weather and sunset times. Kept to two decimals, about one kilometre. */
@Immutable
data class Place(val name: String, val latitude: Double, val longitude: Double)

@Immutable
data class LauncherSettings(
    val theme: ThemeMode = ThemeMode.Aurora,
    /** Light from sunrise to sunset, then [theme]. */
    val autoSunset: Boolean = false,
    val materialYou: Boolean = false,
    /** Package name of an icon pack, or empty for the apps' own icons. */
    val iconPack: String = "",
    val iconShape: IconShape = IconShape.System,
    val iconSize: Int = 56,
    val labelColor: LabelColor = LabelColor.Auto,
    val showLabels: Boolean = true,
    val gestures: Map<GestureKind, GestureAction> = DefaultGestures,
    val hiddenApps: Set<String> = emptySet(),
    /** Salted hash made by [Pin], or empty. */
    val pinHash: String = "",
    val biometricUnlock: Boolean = true,
    val folderChoices: Map<String, AppCategory> = emptyMap(),
    val focusMode: Boolean = false,
    val showWidgets: Boolean = true,
    val widgetHeight: Int = 132,
    /** Ids of Android widgets added to the stack. */
    val appWidgets: List<Int> = emptyList(),
    val place: Place? = null,
    val usageHintDismissed: Boolean = false,
) {
    fun action(kind: GestureKind): GestureAction = gestures[kind] ?: GestureAction(ActionType.None)

    companion object {
        val iconSizes = 40..68
        val widgetHeights = 108..240
    }
}
