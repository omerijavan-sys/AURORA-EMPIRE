package ke.co.primegramx.launcher.home

import android.content.pm.ShortcutInfo
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.dp
import androidx.core.graphics.drawable.toBitmap
import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.AppInfo

/**
 * The long-press menu: the app's own quick actions, then what the launcher can do with it.
 * [primaryLabel] adds to or removes from the home screen.
 */
// Lint misses the assignment to value below.
@Suppress("ProduceStateDoesNotAssignValue")
@Composable
fun AppMenu(
    expanded: Boolean,
    app: AppInfo,
    primaryLabel: String,
    onPrimary: () -> Unit,
    actions: LauncherActions,
    onDismiss: () -> Unit,
    isHidden: Boolean = false,
) {
    val choosingFolder = remember(expanded) { mutableStateOf(false) }
    val shortcuts by produceState(emptyList<ShortcutInfo>(), expanded, app.key) {
        value = if (expanded) actions.shortcuts(app) else emptyList()
    }

    fun choose(action: () -> Unit) {
        onDismiss()
        action()
    }

    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        Text(
            text = if (choosingFolder.value) "Move ${app.label} to" else app.label,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
        )
        if (choosingFolder.value) {
            AppCategory.entries.forEach { category ->
                val name = if (category == AppCategory.Other) "No folder" else category.title
                MenuItem(if (category == app.category) "$name (current)" else name) {
                    choose { actions.moveToFolder(app, category) }
                }
            }
        } else {
            shortcuts.forEach { shortcut -> ShortcutItem(shortcut, actions) { choose { actions.startShortcut(shortcut) } } }
            if (shortcuts.isNotEmpty()) HorizontalDivider()
            MenuItem(primaryLabel) { choose(onPrimary) }
            MenuItem("Move to folder") { choosingFolder.value = true }
            if (isHidden) {
                MenuItem("Unhide app") { choose { actions.unhide(app) } }
            } else {
                MenuItem("Hide app") { choose { actions.hide(app) } }
            }
            MenuItem("App info") { choose { actions.openAppInfo(app) } }
            // Android does not let preinstalled apps be uninstalled.
            if (!app.isSystemApp) MenuItem("Uninstall") { choose { actions.uninstall(app) } }
        }
    }
}

@Composable
private fun MenuItem(text: String, onClick: () -> Unit) {
    DropdownMenuItem(text = { Text(text) }, onClick = onClick)
}

// Lint misses the assignment to value below.
@Suppress("ProduceStateDoesNotAssignValue")
@Composable
private fun ShortcutItem(shortcut: ShortcutInfo, actions: LauncherActions, onClick: () -> Unit) {
    val icon by produceState<ImageBitmap?>(null, shortcut.id) {
        value = actions.shortcutIcon(shortcut)?.let { runCatching { it.toBitmap(72, 72).asImageBitmap() }.getOrNull() }
    }
    DropdownMenuItem(
        text = { Text((shortcut.shortLabel ?: shortcut.longLabel ?: shortcut.id).toString()) },
        leadingIcon = {
            val loaded = icon
            if (loaded != null) Image(loaded, contentDescription = null, modifier = Modifier.size(24.dp))
        },
        onClick = onClick,
    )
}
