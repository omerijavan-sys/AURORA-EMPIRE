package ke.co.primegramx.launcher.drawer

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.home.HomeUiState
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.Screen
import ke.co.primegramx.launcher.search.SearchActions
import ke.co.primegramx.launcher.search.SearchViewModel
import ke.co.primegramx.launcher.ui.components.AccentButton
import ke.co.primegramx.launcher.ui.components.Panel
import ke.co.primegramx.launcher.ui.theme.LocalLook
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** All apps, with one search box for everything on the phone. */
@Composable
fun AppDrawer(
    state: HomeUiState,
    openKeyboard: Boolean,
    search: SearchViewModel,
    iconCache: IconCache,
    homeSignal: Int,
    actions: LauncherActions,
    searchActions: SearchActions,
) {
    val results by search.results.collectAsStateWithLifecycle()
    val query = search.query
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val style = LocalStyle.current

    LaunchedEffect(openKeyboard) {
        if (openKeyboard) {
            withFrameNanos { } // the field has to be on screen before it can take focus
            runCatching { focus.requestFocus() }
            keyboard?.show()
        }
    }
    BackHandler(enabled = query.isNotEmpty()) { search.onQueryChange("") }

    // Pulling down past the top of the list closes the drawer.
    val close by rememberUpdatedState { actions.show(Screen.Home) }
    val threshold = with(LocalDensity.current) { 96.dp.toPx() }
    val pullToClose = remember(threshold) { PullToClose(threshold) { close() } }

    Panel {
        TextField(
            value = query,
            onValueChange = search::onQueryChange,
            placeholder = { Text("Search apps, contacts, files and settings") },
            singleLine = true,
            shape = LocalLook.current.searchShape,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(
                onGo = {
                    // Only act on results that match what is in the box now.
                    if (results.query == query.trim() && results.query.isNotEmpty()) {
                        val app = results.apps.firstOrNull()
                        val setting = results.settings.firstOrNull()
                        when {
                            app != null -> actions.launch(app, android.graphics.Rect())
                            setting != null -> searchActions.openSetting(setting)
                            else -> searchActions.searchWeb(results.query)
                        }
                    }
                },
            ),
            colors = TextFieldDefaults.colors(
                focusedContainerColor = style.content.copy(alpha = 0.10f),
                unfocusedContainerColor = style.content.copy(alpha = 0.07f),
                focusedTextColor = style.content,
                unfocusedTextColor = style.content,
                focusedPlaceholderColor = style.contentMuted,
                unfocusedPlaceholderColor = style.contentMuted,
                cursorColor = style.accent,
                focusedIndicatorColor = Color.Transparent,
                unfocusedIndicatorColor = Color.Transparent,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, top = 12.dp, end = 16.dp)
                .focusRequester(focus),
        )
        Row(
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
        ) {
            AccentButton(if (state.settings.focusMode) "Focus on" else "Focus off", actions::toggleFocus)
            AccentButton("Hidden apps", { actions.show(Screen.HiddenApps) })
            AccentButton("Settings", { actions.show(Screen.Settings) })
        }
        val listModifier = Modifier.weight(1f).fillMaxWidth().nestedScroll(pullToClose)
        if (query.isBlank()) {
            if (state.apps.isEmpty()) {
                Text(
                    text = if (state.isLoaded) "No apps to show" else "Loading your apps",
                    color = style.contentMuted,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(24.dp),
                )
            } else {
                AppList(state, iconCache, homeSignal, actions, listModifier)
            }
        } else {
            SearchList(results, state.settings, iconCache, homeSignal, actions, search, searchActions, listModifier)
        }
    }
}

private class PullToClose(private val threshold: Float, private val onClose: () -> Unit) : NestedScrollConnection {
    private var pulled = 0f

    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        if (source == NestedScrollSource.UserInput) {
            pulled = if (available.y > 0f) pulled + available.y else 0f
            if (pulled > threshold) {
                pulled = 0f
                onClose()
            }
        }
        return Offset.Zero
    }

    override suspend fun onPreFling(available: Velocity): Velocity {
        pulled = 0f
        return Velocity.Zero
    }
}
