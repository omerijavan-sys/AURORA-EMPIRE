package ke.co.primegramx.launcher.home

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import ke.co.primegramx.launcher.data.GridMath
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass

private fun cellOrigin(cell: Int, cellWidth: Int, cellHeight: Int) = IntOffset(
    x = (cell % GridMath.COLUMNS) * cellWidth,
    y = (cell / GridMath.COLUMNS) * cellHeight,
)

/** The 4 by 5 grid of home screen icons, with drag and drop. */
@Composable
fun IconGrid(
    icons: List<HomeIcon>,
    isLoaded: Boolean,
    iconCache: IconCache,
    drag: DragState,
    homeSignal: Int,
    actions: LauncherActions,
    preferredIconSize: Int,
    showLabels: Boolean,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val cellWidth = constraints.maxWidth / GridMath.COLUMNS
        val cellHeight = constraints.maxHeight / GridMath.ROWS
        val cellSize = with(LocalDensity.current) { DpSize(cellWidth.toDp(), cellHeight.toDp()) }
        // Shrinks on small screens so the label always fits under the icon.
        val labelHeight = if (showLabels) 28.dp else 8.dp
        val iconSize = min(preferredIconSize.dp, min(cellSize.width - 8.dp, cellSize.height - labelHeight))
            .coerceAtLeast(24.dp)

        // Where each icon is right now. A drop updates this at once; the database follows.
        val cells = remember(icons) { mutableStateOf(icons.associate { it.app.key to it.cell }) }

        if (isLoaded && icons.isEmpty()) {
            Text(
                text = "Swipe up, then press and hold an app to add it here.",
                color = LocalStyle.current.contentMuted,
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
                modifier = Modifier.align(Alignment.Center).padding(horizontal = 32.dp),
            )
        }

        if (drag.isMoving && !drag.isOverRemove) {
            Box(
                Modifier
                    .offset { cellOrigin(drag.targetCell, cellWidth, cellHeight) }
                    .size(cellSize)
                    .padding(4.dp)
                    .glass(),
            )
        }

        icons.forEach { icon ->
            val app = icon.app
            val cell = cells.value[app.key]
            if (cell != null) key(app.key) {
                HomeTile(
                    app = app,
                    cell = cell,
                    cellWidth = cellWidth,
                    cellHeight = cellHeight,
                    origin = cellOrigin(cell, cellWidth, cellHeight),
                    cellSize = cellSize,
                    iconSize = iconSize,
                    iconCache = iconCache,
                    drag = drag,
                    homeSignal = homeSignal,
                    actions = actions,
                    showLabel = showLabels,
                    onDrop = { target ->
                        cells.value = GridMath.move(cells.value, app.key, target)
                        actions.moveOnHome(app, target)
                    },
                    onRemove = {
                        cells.value = cells.value - app.key
                        actions.removeFromHome(app)
                    },
                )
            }
        }
    }
}
