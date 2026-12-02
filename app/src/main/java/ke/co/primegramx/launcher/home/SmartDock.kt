package ke.co.primegramx.launcher.home

import android.graphics.Rect
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.ui.theme.LocalLook
import ke.co.primegramx.launcher.ui.theme.glass

/** The most used apps: five in the Aurora look, four in the others. It fills itself, so there is nothing to arrange. */
@Composable
fun SmartDock(
    apps: List<AppInfo>,
    iconCache: IconCache,
    homeSignal: Int,
    actions: LauncherActions,
    preferredIconSize: Int,
    modifier: Modifier = Modifier,
) {
    val look = LocalLook.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = look.dockInset)
            .height(look.dockHeight)
            .glass(look.dockShape)
            .padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.SpaceEvenly,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        apps.take(look.dockCount).forEach { app ->
            // The icons must fit across the narrowest phones.
            val size = if (look.iconSize != null) look.dockIcon else preferredIconSize.coerceAtMost(56).dp
            key(app.key) { DockIcon(app, iconCache, homeSignal, actions, size) }
        }
    }
}

@Composable
private fun DockIcon(
    app: AppInfo,
    iconCache: IconCache,
    homeSignal: Int,
    actions: LauncherActions,
    iconSize: Dp,
) {
    val haptics = LocalHapticFeedback.current
    val bounds = remember { Rect() }
    val menuOpen = remember(homeSignal) { mutableStateOf(false) }

    val handler by rememberUpdatedState(
        IconGestureHandler(
            onTap = { actions.launch(app, bounds) },
            onLongPress = { haptics.performHapticFeedback(HapticFeedbackType.LongPress) },
            onRelease = { menuOpen.value = true },
        ),
    )

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(if (LocalLook.current.iconSize != null) iconSize + 4.dp else 60.dp)
            .iconSemantics(onOpen = { handler.onTap() }, onOptions = { menuOpen.value = true })
            .semantics { contentDescription = app.label }
            .pointerInput(app.key) { detectIconGestures { handler } },
    ) {
        AppIcon(app, iconCache, size = iconSize, modifier = Modifier.trackBounds(bounds))
        AppMenu(
            expanded = menuOpen.value,
            app = app,
            primaryLabel = "Add to home",
            onPrimary = { actions.addToHome(app) },
            actions = actions,
            onDismiss = { menuOpen.value = false },
        )
    }
}
