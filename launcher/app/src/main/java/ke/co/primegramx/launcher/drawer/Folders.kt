package ke.co.primegramx.launcher.drawer

import android.graphics.Rect
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.home.AppIcon
import ke.co.primegramx.launcher.home.AppMenu
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.trackBounds
import ke.co.primegramx.launcher.ui.components.DialogAction
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass

/** The automatic folders, each previewing its first four apps. */
@Composable
fun FolderStrip(
    folders: List<Pair<AppCategory, List<AppInfo>>>,
    iconCache: IconCache,
    onOpen: (AppCategory) -> Unit,
) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        items(folders, key = { it.first.name }) { (category, apps) ->
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .width(88.dp)
                    .clickable(onClickLabel = "Open folder", role = Role.Button) { onOpen(category) },
            ) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.size(76.dp).glass().padding(10.dp),
                ) {
                    apps.take(4).chunked(2).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            row.forEach { AppIcon(it, iconCache, 25.dp) }
                        }
                    }
                }
                Text(
                    text = category.title,
                    color = LocalStyle.current.content,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun FolderDialog(
    category: AppCategory,
    apps: List<AppInfo>,
    iconCache: IconCache,
    homeSignal: Int,
    actions: LauncherActions,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(category.title) },
        text = {
            LazyVerticalGrid(columns = GridCells.Adaptive(72.dp), modifier = Modifier.heightIn(max = 420.dp)) {
                items(apps, key = { it.key }) { app ->
                    val bounds = remember { Rect() }
                    val menuOpen = remember(app.key, homeSignal) { mutableStateOf(false) }
                    Box {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .fillMaxWidth()
                                .combinedClickable(
                                    onClickLabel = "Open",
                                    onLongClickLabel = "Show options",
                                    onClick = {
                                        onDismiss()
                                        actions.launch(app, Rect())
                                    },
                                    onLongClick = { menuOpen.value = true },
                                )
                                .padding(vertical = 8.dp),
                        ) {
                            AppIcon(app, iconCache, 48.dp, Modifier.trackBounds(bounds))
                            Text(
                                text = app.label,
                                style = MaterialTheme.typography.labelMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(top = 6.dp, start = 2.dp, end = 2.dp),
                            )
                        }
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
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { DialogAction("Close") } },
    )
}
