package ke.co.primegramx.launcher.drawer

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.data.SectionIndex
import ke.co.primegramx.launcher.home.HomeUiState
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.ui.theme.LocalLook
import kotlinx.coroutines.launch

/** Folders on top, then every app from A to Z. Only the rows on screen are composed. */
@Composable
fun AppList(
    state: HomeUiState,
    iconCache: IconCache,
    homeSignal: Int,
    actions: LauncherActions,
    modifier: Modifier = Modifier,
) {
    val apps = state.apps
    val folders = remember(apps) {
        AppCategory.folders.mapNotNull { category ->
            val inside = apps.filter { it.category == category }
            if (inside.isEmpty()) null else category to inside
        }
    }
    val letters = remember(apps) { SectionIndex.build(apps.map { it.label }) }
    val list = rememberLazyListState()
    val grid = rememberLazyGridState()
    val look = LocalLook.current
    val scope = rememberCoroutineScope()
    val openFolder = remember(homeSignal) { mutableStateOf<AppCategory?>(null) }
    // Rows start after the folder strip, when there is one.
    val firstApp = if (folders.isEmpty()) 0 else 1

    Box(modifier) {
        if (look.gridDrawer) {
            LazyVerticalGrid(
                state = grid,
                columns = GridCells.Fixed(look.drawerColumns),
                contentPadding = PaddingValues(start = 8.dp, end = 28.dp, bottom = 24.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                if (folders.isNotEmpty()) {
                    item(key = "folders", span = { GridItemSpan(maxLineSpan) }, contentType = "folders") {
                        FolderStrip(folders, iconCache) { openFolder.value = it }
                    }
                }
                gridItems(apps, key = { it.key }, contentType = { "app" }) { app ->
                    AppCell(app, iconCache, state.settings.iconSize, homeSignal, actions)
                }
            }
        } else {
            LazyColumn(state = list, contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize()) {
                if (folders.isNotEmpty()) {
                    item(key = "folders", contentType = "folders") {
                        FolderStrip(folders, iconCache) { openFolder.value = it }
                    }
                }
                items(apps, key = { it.key }, contentType = { "app" }) { app ->
                    AppRow(app, iconCache, state.settings.iconSize, homeSignal, actions)
                }
            }
        }
        FastScroller(
            letters = letters,
            onSelect = { index ->
                scope.launch {
                    if (look.gridDrawer) grid.scrollToItem(index + firstApp) else list.scrollToItem(index + firstApp)
                }
            },
            modifier = Modifier.align(Alignment.CenterEnd),
        )
    }

    val category = openFolder.value
    val inside = folders.firstOrNull { it.first == category }?.second
    if (category != null && inside != null) {
        FolderDialog(
            category = category,
            apps = inside,
            iconCache = iconCache,
            homeSignal = homeSignal,
            actions = actions,
            onDismiss = { openFolder.value = null },
        )
    }
}
