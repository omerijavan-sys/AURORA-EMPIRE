package ke.co.primegramx.studio.ui.music

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.songs.StudioTrack
import ke.co.primegramx.studio.ui.components.PauseIcon
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration

/** The whole screen for choosing a song from a list online. */
@Composable
fun SongLibrary(state: LibraryState, library: SongsViewModel, onClose: () -> Unit, modifier: Modifier = Modifier) {
    LaunchedEffect(Unit) { library.show() }
    val focus = LocalFocusManager.current
    Column(modifier.fillMaxSize().background(Brand.Black)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onClose) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to the editor", tint = Brand.Text)
            }
            Text(
                library.words.title,
                style = MaterialTheme.typography.titleLarge,
                color = Brand.Text,
                modifier = Modifier.semantics { heading() },
            )
        }
        OutlinedTextField(
            value = state.search,
            onValueChange = library::search,
            label = { Text(library.words.search) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        )
        when {
            state.problem != null -> Middle {
                Words(state.problem)
                StudioButton("Try again", onClick = library::retry)
            }
            state.tracks.isEmpty() && (state.loading || !state.answered) -> Middle {
                CircularProgressIndicator(color = Brand.Blue)
                Words("Looking for songs…")
            }
            state.tracks.isEmpty() -> Middle {
                if (state.search.isBlank()) {
                    Words(library.words.empty)
                } else {
                    Words("No songs match \"${state.search.trim()}\".")
                }
                // The songs further on may include some that can be used.
                if (state.next != null) StudioButton("Look further", onClick = library::more, quiet = true)
            }
            else -> LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(top = 8.dp)) {
                items(state.tracks, key = { it.id }) { track ->
                    Song(
                        track = track,
                        playing = state.playing == track.id,
                        fetched = state.fetched.takeIf { state.fetching == track.id },
                        busy = state.fetching != null,
                        onListen = { library.listen(track) },
                        onUse = {
                            focus.clearFocus()
                            library.use(track)
                        },
                    )
                }
                if (state.next != null) {
                    item(key = "more") {
                        if (state.loading) {
                            Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = Brand.Blue)
                            }
                        } else {
                            StudioButton(
                                "More songs",
                                onClick = library::more,
                                quiet = true,
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                            )
                        }
                    }
                }
            }
        }
        if (state.note != null) {
            Text(
                state.note,
                style = MaterialTheme.typography.bodyMedium,
                color = Brand.Text,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Brand.SurfaceHigh)
                    .padding(horizontal = 16.dp, vertical = 12.dp)
                    .semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
    }
}

@Composable
private fun ColumnScope.Middle(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.weight(1f).fillMaxWidth().padding(horizontal = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        content = content,
    )
}

@Composable
private fun Words(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyLarge,
        color = Brand.Muted,
        textAlign = TextAlign.Center,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
private fun Song(
    track: StudioTrack,
    playing: Boolean,
    /** How much of the song has arrived, or null when it isn't being fetched. */
    fetched: Float?,
    busy: Boolean,
    onListen: () -> Unit,
    onUse: () -> Unit,
) {
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 76.dp).padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier
                    .size(48.dp)
                    .pressable(shape = CircleShape, onClick = onListen)
                    .background(if (playing) Brand.Purple else Brand.SurfaceHigh),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (playing) PauseIcon else Icons.Filled.PlayArrow,
                    contentDescription = if (playing) "Stop ${track.title}" else "Listen to ${track.title}",
                    tint = Color.White,
                )
            }
            Column(Modifier.weight(1f)) {
                Text(
                    track.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = Brand.Text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val about = listOfNotNull(track.artist, track.seconds?.let { formatDuration(it * 1000L) })
                if (about.isNotEmpty()) Detail(about.joinToString(" · "))
                if (track.sharedBy != null) Detail("Shared by @${track.sharedBy}")
                if (track.licence != null) {
                    Detail(track.licence + if (track.credit != null) " · credit added for you" else " · free to use")
                }
            }
            Text(
                if (fetched == null) "Use" else "Getting…",
                style = MaterialTheme.typography.labelLarge,
                color = Color.White,
                modifier = Modifier
                    .alpha(if (busy && fetched == null) 0.4f else 1f)
                    .pressable(shape = RoundedCornerShape(12.dp), onClick = { if (!busy) onUse() })
                    .background(Brand.Gradient)
                    .padding(horizontal = 18.dp, vertical = 12.dp),
            )
        }
        if (fetched != null) {
            LinearProgressIndicator(
                progress = { fetched },
                color = Brand.Blue,
                trackColor = Brand.Line,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            )
        }
    }
}

@Composable
private fun Detail(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyMedium,
        color = Brand.Muted,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}
