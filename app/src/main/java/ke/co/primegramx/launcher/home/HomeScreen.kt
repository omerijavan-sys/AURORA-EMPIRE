package ke.co.primegramx.launcher.home

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import ke.co.primegramx.launcher.data.IconCache

/**
 * @param homeSignal goes up each time Home is pressed while the launcher is already showing.
 */
@Composable
fun HomeScreen(
    state: HomeUiState,
    iconCache: IconCache,
    isDefaultLauncher: Boolean,
    homeSignal: Int,
    actions: HomeActions,
) {
    val now = rememberCurrentTime()
    val drag = remember { DragState() }
    var drawerOpen by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(homeSignal) { if (homeSignal > 0) drawerOpen = false }
    // Coming back from an app always lands on the home screen.
    LifecycleStartEffect(Unit) { onStopOrDispose { drawerOpen = false } }
    BackHandler(enabled = drawerOpen) { drawerOpen = false }

    Box(Modifier.fillMaxSize()) {
        AuroraWallpaper(DayPart.of(now.hour))

        Column(
            Modifier
                .fillMaxSize()
                .homeGestures(
                    onSwipeUp = { drawerOpen = true },
                    onSwipeDown = actions::openNotifications,
                    onDoubleTap = actions::lockScreen,
                )
                .safeDrawingPadding()
                .padding(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Box(Modifier.fillMaxWidth()) {
                // The clock stays laid out while hidden, so the grid doesn't jump during a drag.
                ClockHeader(now, Modifier.graphicsLayer { alpha = if (drag.isMoving) 0f else 1f })
                if (drag.isMoving) RemoveZone(drag.isOverRemove, Modifier.matchParentSize())
            }

            if (!isDefaultLauncher) {
                HintCard(
                    message = "Make Aurora your home screen so it opens every time you press Home.",
                    actionLabel = "Set as home",
                    onAction = actions::setAsDefaultLauncher,
                )
            } else if (state.showUsageHint) {
                HintCard(
                    message = "Allow usage access so the dock can show the apps you use most.",
                    actionLabel = "Allow",
                    onAction = actions::openUsageAccess,
                    onDismiss = actions::dismissUsageHint,
                )
            }

            IconGrid(
                icons = state.icons,
                isLoaded = state.isLoaded,
                iconCache = iconCache,
                drag = drag,
                homeSignal = homeSignal,
                actions = actions,
                modifier = Modifier.weight(1f).padding(vertical = 8.dp),
            )

            SmartDock(state.dock, iconCache, homeSignal, actions)
        }

        AnimatedVisibility(
            visible = drawerOpen,
            enter = slideInVertically(spring(stiffness = Spring.StiffnessMediumLow)) { it } + fadeIn(),
            exit = slideOutVertically(spring(stiffness = Spring.StiffnessMedium)) { it } + fadeOut(),
        ) {
            DrawerPlaceholder(
                apps = state.apps,
                iconCache = iconCache,
                homeSignal = homeSignal,
                actions = actions,
                onClose = { drawerOpen = false },
            )
        }
    }
}
