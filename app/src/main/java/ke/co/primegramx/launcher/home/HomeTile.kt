package ke.co.primegramx.launcher.home

import android.graphics.Rect
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.round
import androidx.compose.ui.zIndex
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.GridMath
import ke.co.primegramx.launcher.data.IconCache
import kotlinx.coroutines.flow.collectLatest

/** One icon on the grid. Hold and release for the menu, hold and move to drag. */
@Composable
fun HomeTile(
    app: AppInfo,
    cell: Int,
    cellWidth: Int,
    cellHeight: Int,
    origin: IntOffset,
    cellSize: DpSize,
    iconSize: Dp,
    iconCache: IconCache,
    drag: DragState,
    homeSignal: Int,
    actions: LauncherActions,
    showLabel: Boolean,
    onDrop: (target: Int) -> Unit,
    onRemove: () -> Unit,
) {
    val haptics = LocalHapticFeedback.current
    val touchSlop = LocalViewConfiguration.current.touchSlop
    val bounds = remember { Rect() }
    val menuOpen = remember(homeSignal) { mutableStateOf(false) }

    val position = remember { Animatable(origin, IntOffset.VectorConverter, IntOffset.VisibilityThreshold) }
    val isLifted by remember(drag, app.key) { derivedStateOf { drag.key == app.key && drag.isMoving } }
    val scale by animateFloatAsState(
        targetValue = if (isLifted) 1.18f else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "lift",
    )

    // Follows the finger while dragged, and springs to its cell otherwise.
    LaunchedEffect(origin) {
        snapshotFlow { if (drag.key == app.key && drag.isMoving) drag.offset.round() else null }
            .collectLatest { dragged ->
                if (dragged != null) {
                    position.snapTo(origin + dragged)
                } else {
                    position.animateTo(
                        targetValue = origin,
                        animationSpec = spring(dampingRatio = 0.75f, stiffness = Spring.StiffnessMediumLow),
                    )
                }
            }
    }

    // Rebuilt on every recomposition, so it always sees the current cell and callbacks.
    val handler by rememberUpdatedState(
        IconGestureHandler(
            onTap = { actions.launch(app, bounds) },
            onLongPress = {
                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                drag.start(app.key, cell)
            },
            onDrag = { total: Offset ->
                if (drag.key == app.key) {
                    if (!drag.isMoving && total.getDistance() > touchSlop) drag.isMoving = true
                    if (drag.isMoving) {
                        val centreX = origin.x + total.x + cellWidth / 2f
                        val centreY = origin.y + total.y + cellHeight / 2f
                        drag.offset = total
                        // Anything above the grid is the "Remove" area.
                        drag.isOverRemove = centreY < 0f
                        drag.targetCell =
                            GridMath.cellAt(centreX, centreY, cellWidth.toFloat(), cellHeight.toFloat())
                    }
                }
            },
            onRelease = {
                if (drag.key == app.key) {
                    when {
                        !drag.isMoving -> menuOpen.value = true
                        drag.isOverRemove -> onRemove()
                        else -> onDrop(drag.targetCell)
                    }
                    drag.reset()
                }
            },
            onCancel = { if (drag.key == app.key) drag.reset() },
        ),
    )

    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .zIndex(if (isLifted) 1f else 0f)
            .offset { position.value }
            .size(cellSize)
            .iconSemantics(onOpen = { handler.onTap() }, onOptions = { menuOpen.value = true })
            .pointerInput(app.key) { detectIconGestures { handler } },
    ) {
        AppTile(
            app = app,
            icons = iconCache,
            iconSize = iconSize,
            modifier = Modifier.graphicsLayer {
                scaleX = scale
                scaleY = scale
            },
            iconModifier = Modifier.trackBounds(bounds),
            showLabel = showLabel,
        )
        AppMenu(
            expanded = menuOpen.value,
            app = app,
            primaryLabel = "Remove from home",
            onPrimary = onRemove,
            actions = actions,
            onDismiss = { menuOpen.value = false },
        )
    }
}
