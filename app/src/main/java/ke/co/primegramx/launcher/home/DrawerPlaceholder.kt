package ke.co.primegramx.launcher.home

import android.graphics.Rect
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.ui.theme.Brand

/** A plain list of apps so Step 1 is usable. Step 2 replaces it with the real app drawer. */
@Composable
fun DrawerPlaceholder(
    apps: List<AppInfo>,
    iconCache: IconCache,
    homeSignal: Int,
    actions: HomeActions,
    onClose: () -> Unit,
) {
    val close by rememberUpdatedState(onClose)
    Column(
        Modifier
            .fillMaxSize()
            .background(Brand.DeepBlack.copy(alpha = 0.95f))
            .pointerInput(Unit) { detectTapGestures { } } // keeps touches off the home screen below
            .safeDrawingPadding(),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .pointerInput(Unit) {
                    // Pull the header down to close.
                    var travelled = 0f
                    detectVerticalDragGestures(onDragStart = { travelled = 0f }) { change, amount ->
                        change.consume()
                        travelled += amount
                        if (travelled > 72.dp.toPx()) close()
                    }
                }
                .padding(start = 24.dp, top = 16.dp, end = 12.dp, bottom = 8.dp),
        ) {
            Text(
                text = "All apps",
                color = Color.White,
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.weight(1f),
            )
            TextButton(
                onClick = onClose,
                colors = ButtonDefaults.textButtonColors(contentColor = Brand.NeonBlue),
            ) { Text("Close") }
        }
        LazyColumn(contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
            items(apps, key = { it.key }, contentType = { "app" }) { app ->
                DrawerRow(app, iconCache, homeSignal, actions, onClose)
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DrawerRow(
    app: AppInfo,
    iconCache: IconCache,
    homeSignal: Int,
    actions: HomeActions,
    onClose: () -> Unit,
) {
    val bounds = remember { Rect() }
    val menuOpen = remember(homeSignal) { mutableStateOf(false) }

    Box {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .combinedClickable(
                    onClick = { actions.launch(app, bounds) },
                    onLongClick = { menuOpen.value = true },
                    onLongClickLabel = "Show options",
                )
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            AppIcon(app, iconCache, size = 44.dp, modifier = Modifier.trackBounds(bounds))
            Text(
                text = app.label,
                color = Color.White,
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.padding(start = 16.dp),
            )
        }
        AppMenu(
            expanded = menuOpen.value,
            app = app,
            primaryLabel = "Add to home",
            onPrimary = {
                actions.addToHome(app)
                onClose()
            },
            actions = actions,
            onDismiss = { menuOpen.value = false },
        )
    }
}
