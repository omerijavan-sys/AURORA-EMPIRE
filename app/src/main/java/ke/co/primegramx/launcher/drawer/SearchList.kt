package ke.co.primegramx.launcher.drawer

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.search.SearchActions
import ke.co.primegramx.launcher.search.SearchResults
import ke.co.primegramx.launcher.search.SearchViewModel
import ke.co.primegramx.launcher.ui.components.AccentButton
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** Aurora Search results: a sum, apps, contacts, files, settings and the web. */
@Composable
fun SearchList(
    results: SearchResults,
    settings: LauncherSettings,
    iconCache: IconCache,
    homeSignal: Int,
    actions: LauncherActions,
    search: SearchViewModel,
    searchActions: SearchActions,
    modifier: Modifier = Modifier,
) {
    LazyColumn(modifier, contentPadding = PaddingValues(bottom = 24.dp)) {
        results.calculation?.let { answer ->
            item(key = "sum") {
                ResultRow("= $answer", "Tap to copy") { searchActions.copy(answer) }
            }
        }
        section("Apps", results.apps.isNotEmpty())
        items(results.apps, key = { "app " + it.key }) { app ->
            AppRow(app, iconCache, settings.iconSize, homeSignal, actions)
        }
        section("Contacts", results.contacts.isNotEmpty())
        items(results.contacts, key = { "contact ${it.id}" }) { contact ->
            ResultRow(
                title = contact.name,
                action = if (contact.hasPhone) "Call" else null,
                onAction = { searchActions.callContact(contact) },
                onClick = { searchActions.openContact(contact) },
            )
        }
        section("Files", results.files.isNotEmpty())
        items(results.files, key = { "file ${it.uri}" }) { file ->
            ResultRow(file.name, kindOf(file.mimeType)) { searchActions.openFile(file) }
        }
        section("Settings", results.settings.isNotEmpty())
        items(results.settings, key = { "setting " + it.title }) { entry ->
            ResultRow(entry.title) { searchActions.openSetting(entry) }
        }
        if (results.query.isNotEmpty()) {
            section("Web", true)
            item(key = "web") {
                ResultRow("Search the web for \"${results.query}\"") { searchActions.searchWeb(results.query) }
            }
        }
        if (results.canAskContacts) {
            item(key = "ask contacts") {
                PermissionRow("Search your contacts too", search.contactPermissions, search, searchActions)
            }
        }
        if (results.canAskFiles) {
            item(key = "ask files") {
                PermissionRow("Search your photos, videos and music too", search.filePermissions, search, searchActions)
            }
        }
    }
}

private fun kindOf(mimeType: String) = when {
    mimeType.startsWith("image/") -> "Photo"
    mimeType.startsWith("video/") -> "Video"
    mimeType.startsWith("audio/") -> "Audio"
    else -> "File"
}

private fun LazyListScope.section(title: String, show: Boolean) {
    if (show) {
        item(key = "heading $title") {
            Text(
                text = title,
                color = LocalStyle.current.accent,
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier
                    .padding(start = 24.dp, top = 16.dp, bottom = 4.dp)
                    .semantics { heading() },
            )
        }
    }
}

@Composable
private fun ResultRow(
    title: String,
    detail: String? = null,
    action: String? = null,
    onAction: () -> Unit = {},
    onClick: () -> Unit,
) {
    val style = LocalStyle.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .heightIn(min = 56.dp)
            .padding(start = 24.dp, top = 8.dp, end = 12.dp, bottom = 8.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                title,
                color = style.content,
                style = MaterialTheme.typography.bodyLarge,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (detail != null) Text(detail, color = style.contentMuted, style = MaterialTheme.typography.bodySmall)
        }
        if (action != null) AccentButton(action, onAction)
    }
}

@Composable
private fun PermissionRow(
    text: String,
    permissions: Array<String>,
    search: SearchViewModel,
    searchActions: SearchActions,
) {
    val activity = LocalContext.current as? Activity
    // True once Android stops showing its question, so only app info can turn it on.
    var blocked by remember { mutableStateOf(false) }
    val request = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        blocked = result.isNotEmpty() && result.values.none { it } && activity != null &&
            permissions.none { ActivityCompat.shouldShowRequestPermissionRationale(activity, it) }
        search.onPermissionsChanged()
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().padding(start = 24.dp, top = 8.dp, end = 12.dp),
    ) {
        Text(
            text = if (blocked) "$text. Turn the permission on in app info." else text,
            color = LocalStyle.current.contentMuted,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f),
        )
        if (blocked) {
            AccentButton("App info", searchActions::openOwnAppInfo)
        } else {
            AccentButton("Allow", { request.launch(permissions) })
        }
    }
}
