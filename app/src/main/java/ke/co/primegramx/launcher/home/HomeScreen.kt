package ke.co.primegramx.launcher.home

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.data.ThemeMode
import ke.co.primegramx.launcher.ui.theme.LocalLook
import ke.co.primegramx.launcher.ui.theme.SearchPillPlace
import java.time.LocalDateTime

/**
 * @param homeSignal goes up each time Home is pressed while the launcher is already showing.
 * @param widgets the smart widget stack, shown when the setting is on.
 * @param overlay draws the screen above the home screen, such as the app drawer.
 */
@Composable
fun HomeScreen(
    state: HomeUiState,
    theme: ThemeMode,
    now: LocalDateTime,
    screen: Screen,
    iconCache: IconCache,
    isDefaultLauncher: Boolean,
    homeSignal: Int,
    actions: LauncherActions,
    widgets: @Composable (height: Int, maxHeight: Int) -> Unit,
    overlay: @Composable (Screen) -> Unit,
) {
    val drag = remember { DragState() }
    val settings = state.settings
    val look = LocalLook.current
    BackHandler(enabled = screen != Screen.Home) { actions.show(Screen.Home) }

    Box(Modifier.fillMaxSize()) {
        Wallpaper(theme, DayPart.of(now.hour), look.look)

        // While another screen covers the home screen, screen readers shouldn't reach what is underneath.
        val covered = if (screen == Screen.Home) Modifier else Modifier.clearAndSetSemantics { }
        // It also fades away, so only the wallpaper shows through the glass of the screen above.
        val homeAlpha = animateFloatAsState(
            targetValue = if (screen == Screen.Home) 1f else 0f,
            animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
            label = "home",
        )

        Column(
            covered
                .graphicsLayer { alpha = homeAlpha.value }
                .fillMaxSize()
                .homeGestures(onGesture = actions::gesture, onLongPress = actions::openHomeMenu)
                .safeDrawingPadding()
                .padding(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Box(Modifier.fillMaxWidth()) {
                // The clock stays laid out while hidden, so the grid doesn't jump during a drag.
                ClockHeader(
                    now = now,
                    compact = settings.showWidgets,
                    focusMode = settings.focusMode,
                    onToggleFocus = actions::toggleFocus,
                    modifier = Modifier.graphicsLayer { alpha = if (drag.isMoving) 0f else 1f },
                )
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

            if (settings.showWidgets) {
                // Never more than a quarter of the screen, so the icons keep their room.
                val tallest = (LocalConfiguration.current.screenHeightDp / 4).coerceAtLeast(108)
                widgets(settings.widgetHeight.coerceAtMost(tallest), tallest)
            }

            IconGrid(
                icons = state.icons,
                isLoaded = state.isLoaded,
                iconCache = iconCache,
                drag = drag,
                homeSignal = homeSignal,
                actions = actions,
                preferredIconSize = look.iconSize ?: settings.iconSize,
                showLabels = settings.showLabels,
                modifier = Modifier.weight(1f).padding(vertical = 8.dp),
            )

            if (look.searchPill == SearchPillPlace.AboveDock) {
                PageDots(Modifier.fillMaxWidth().padding(bottom = 10.dp))
                SearchPill({ actions.show(Screen.Search) }, Modifier.padding(horizontal = look.dockInset, vertical = 0.dp))
                Spacer(Modifier.height(12.dp))
            }
            SmartDock(state.dock, iconCache, homeSignal, actions, settings.iconSize)
            if (look.searchPill == SearchPillPlace.BelowDock) {
                Spacer(Modifier.height(12.dp))
                SearchPill({ actions.show(Screen.Search) })
                Spacer(Modifier.height(4.dp))
            }
        }

        AnimatedVisibility(
            visible = screen != Screen.Home,
            enter = slideInVertically(spring(stiffness = Spring.StiffnessMediumLow)) { it } + fadeIn(),
            exit = slideOutVertically(spring(stiffness = Spring.StiffnessMedium)) { it } + fadeOut(),
        ) {
            // Keeps drawing the screen that is sliding away.
            val shown = remember { arrayOf(Screen.Drawer) }
            if (screen != Screen.Home) shown[0] = screen
            overlay(shown[0])
        }
    }
}
