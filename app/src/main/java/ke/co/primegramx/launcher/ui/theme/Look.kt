package ke.co.primegramx.launcher.ui.theme

import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.IconShape
import ke.co.primegramx.launcher.data.SystemLook

/** How the clock area at the top of the home screen is laid out. */
enum class HeaderStyle { Aurora, Glance, Widgets, Card }

/** The measurements of one look. Everything a look changes about the layout is here, so the screens never ask "which look is it?". */
@Immutable
data class LookSpec(
    val look: SystemLook,
    /** Null leaves the shape to the person. */
    val iconShape: IconShape?,
    /** The thin light edge of glass icons. */
    val iconRim: Boolean,
    /** Home icon size in dp, or null to keep the person's choice. */
    val iconSize: Int?,
    val labelSp: Float,
    val labelWeight: FontWeight,
    val labelShadow: Boolean,
    val dockCount: Int,
    val dockHeight: Dp,
    val dockShape: Shape,
    val dockInset: Dp,
    val dockIcon: Dp,
    val glassShape: Shape,
    /** A band of light across the top of every glass pane. */
    val sheen: Boolean,
    val edgeWidth: Dp,
    val header: HeaderStyle,
    val searchPill: SearchPillPlace,
    val searchShape: Shape,
    val folderShape: Shape,
    /** True for the looks whose app list is a grid, as on a phone, instead of a plain list. */
    val gridDrawer: Boolean,
    val drawerColumns: Int,
)

enum class SearchPillPlace { None, AboveDock, BelowDock }

private val Aurora = LookSpec(
    look = SystemLook.Aurora,
    iconShape = null,
    iconRim = false,
    iconSize = null,
    labelSp = 12f,
    labelWeight = FontWeight.Medium,
    labelShadow = true,
    dockCount = 5,
    dockHeight = 84.dp,
    dockShape = RoundedCornerShape(24.dp),
    dockInset = 0.dp,
    dockIcon = 56.dp,
    glassShape = RoundedCornerShape(24.dp),
    sheen = false,
    edgeWidth = 1.dp,
    header = HeaderStyle.Aurora,
    searchPill = SearchPillPlace.None,
    searchShape = RoundedCornerShape(24.dp),
    folderShape = RoundedCornerShape(24.dp),
    gridDrawer = false,
    drawerColumns = 4,
)

/** Pixel style: round icons, a long pill for the dock and a search pill under it, and a grid of apps. */
private val Android = Aurora.copy(
    look = SystemLook.Android,
    iconShape = IconShape.Circle,
    iconSize = 56,
    labelSp = 12f,
    labelWeight = FontWeight.Medium,
    labelShadow = false,
    dockCount = 4,
    dockHeight = 80.dp,
    dockShape = RoundedCornerShape(40.dp),
    dockInset = 4.dp,
    dockIcon = 56.dp,
    glassShape = RoundedCornerShape(28.dp),
    sheen = false,
    header = HeaderStyle.Glance,
    searchPill = SearchPillPlace.BelowDock,
    searchShape = CircleShape,
    folderShape = RoundedCornerShape(28.dp),
    gridDrawer = true,
)

/** iPhone style: smooth squircle icons, a floating dock, two widgets and a search pill above the dock. Liquid glass has a bright rim and a band of light. */
private val Apple = Aurora.copy(
    look = SystemLook.Apple,
    iconShape = IconShape.Ios,
    iconRim = true,
    iconSize = 60,
    labelSp = 11f,
    labelWeight = FontWeight.Medium,
    labelShadow = true,
    dockCount = 4,
    dockHeight = 92.dp,
    dockShape = RoundedCornerShape(38.dp),
    dockInset = 6.dp,
    dockIcon = 60.dp,
    glassShape = RoundedCornerShape(26.dp),
    sheen = true,
    edgeWidth = 1.dp,
    header = HeaderStyle.Widgets,
    searchPill = SearchPillPlace.AboveDock,
    searchShape = CircleShape,
    folderShape = RoundedCornerShape(24.dp),
    gridDrawer = true,
)

/** HarmonyOS style: rounded icons, one frosted clock card, a capsule dock and a clean grid of apps. */
private val Harmony = Aurora.copy(
    look = SystemLook.Harmony,
    iconShape = IconShape.Harmony,
    iconRim = false,
    iconSize = 58,
    labelSp = 12f,
    labelWeight = FontWeight.Normal,
    labelShadow = false,
    dockCount = 4,
    dockHeight = 84.dp,
    dockShape = RoundedCornerShape(32.dp),
    dockInset = 12.dp,
    dockIcon = 58.dp,
    glassShape = RoundedCornerShape(24.dp),
    sheen = false,
    edgeWidth = 0.5.dp,
    header = HeaderStyle.Card,
    searchPill = SearchPillPlace.None,
    searchShape = RoundedCornerShape(22.dp),
    folderShape = RoundedCornerShape(22.dp),
    gridDrawer = true,
)

fun lookSpec(look: SystemLook): LookSpec = when (look) {
    SystemLook.Aurora -> Aurora
    SystemLook.Android -> Android
    SystemLook.Apple -> Apple
    SystemLook.Harmony -> Harmony
}

val LocalLook = staticCompositionLocalOf { Aurora }
