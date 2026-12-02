package ke.co.primegramx.launcher.drawer

import android.graphics.Rect
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.home.AppIcon
import ke.co.primegramx.launcher.home.AppMenu
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.trackBounds
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** One app in a list: tap to open, hold for its menu. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun AppRow(
    app: AppInfo,
    iconCache: IconCache,
    iconSize: Int,
    homeSignal: Int,
    actions: LauncherActions,
    modifier: Modifier = Modifier,
    isHidden: Boolean = false,
) {
    val bounds = remember { Rect() }
    val menuOpen = remember(app.key, homeSignal) { mutableStateOf(false) }
    Box(modifier) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .combinedClickable(
                    onClickLabel = "Open",
                    onLongClickLabel = "Show options",
                    onClick = { actions.launch(app, bounds) },
                    onLongClick = { menuOpen.value = true },
                )
                .heightIn(min = 64.dp)
                .padding(start = 24.dp, top = 6.dp, end = 36.dp, bottom = 6.dp),
        ) {
            AppIcon(app, iconCache, iconSize.coerceIn(40, 52).dp, Modifier.trackBounds(bounds))
            Text(
                text = app.label,
                color = LocalStyle.current.content,
                style = MaterialTheme.typography.bodyLarge,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 16.dp),
            )
        }
        AppMenu(
            expanded = menuOpen.value,
            app = app,
            primaryLabel = "Add to home",
            onPrimary = { actions.addToHome(app) },
            actions = actions,
            onDismiss = { menuOpen.value = false },
            isHidden = isHidden,
        )
    }
}

/** One app in a grid, as on a phone: the icon with its name under it. Tap to open, hold for its menu. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun AppCell(
    app: AppInfo,
    iconCache: IconCache,
    iconSize: Int,
    homeSignal: Int,
    actions: LauncherActions,
    modifier: Modifier = Modifier,
    isHidden: Boolean = false,
) {
    val bounds = remember { Rect() }
    val menuOpen = remember(app.key, homeSignal) { mutableStateOf(false) }
    Box(modifier, contentAlignment = Alignment.TopCenter) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxWidth()
                .combinedClickable(
                    onClickLabel = "Open",
                    onLongClickLabel = "Show options",
                    onClick = { actions.launch(app, bounds) },
                    onLongClick = { menuOpen.value = true },
                )
                .padding(horizontal = 2.dp, vertical = 10.dp),
        ) {
            AppIcon(app, iconCache, iconSize.coerceIn(44, 60).dp, Modifier.trackBounds(bounds))
            Text(
                text = app.label,
                color = LocalStyle.current.content,
                style = MaterialTheme.typography.labelMedium,
                maxLines = 1,
                textAlign = TextAlign.Center,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
        AppMenu(
            expanded = menuOpen.value,
            app = app,
            primaryLabel = "Add to home",
            onPrimary = { actions.addToHome(app) },
            actions = actions,
            onDismiss = { menuOpen.value = false },
            isHidden = isHidden,
        )
    }
}
