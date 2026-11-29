package ke.co.primegramx.studio.ui.editor

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.ui.components.PauseIcon
import ke.co.primegramx.studio.ui.components.RedoIcon
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.UndoIcon
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatPrecise
import kotlinx.coroutines.delay

/** The editor: preview on top, then the controls, the timeline and the tools. */
@Composable
fun EditorScreen(project: Project, editor: EditorViewModel, onBack: () -> Unit) {
    val state by editor.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var speedFor by rememberSaveable { mutableStateOf<String?>(null) }

    DisposableEffect(project.id) {
        editor.open(project.id)
        onDispose {
            // Turning the phone rebuilds the screen but keeps the project open.
            if ((context as? Activity)?.isChangingConfigurations != true) editor.close(project.id)
        }
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { editor.onStop() }

    val view = LocalView.current
    DisposableEffect(editor.playing) {
        view.keepScreenOn = editor.playing
        onDispose { view.keepScreenOn = false }
    }

    // Android's own picker, so the app needs no permission to see the gallery.
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { uris ->
        editor.addVideos(project.id, uris)
    }
    val addVideos = {
        editor.pause()
        picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
    }

    val speedClip = state.clips.firstOrNull { it.id == speedFor }
    BackHandler(enabled = speedClip != null) { speedFor = null }

    BoxWithConstraints(Modifier.fillMaxSize().background(Brand.Black).safeDrawingPadding()) {
        // On short screens, such as a phone on its side, the empty tracks make room for the preview.
        val compact = maxHeight < 620.dp
        Column(Modifier.fillMaxSize()) {
            TopBar(project, state.saved, onBack)
            Preview(
                project = project,
                state = state,
                editor = editor,
                onAdd = addVideos,
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
            )
            Transport(state, editor)
            TimelineView(
                clips = state.clips,
                missing = state.missing,
                selectedId = state.selectedId,
                position = { editor.positionMs },
                zoom = { editor.zoom },
                frames = editor.frames,
                compact = compact,
                onScrub = editor::scrubTo,
                onScrubEnd = editor::scrubEnd,
                onZoom = editor::zoomBy,
                onSelect = editor::select,
                onSplit = editor::splitAt,
                onTrimStart = { id: String, edge: Edge -> editor.beginTrim(id, edge) },
                onTrim = editor::trimBy,
                onTrimEnd = editor::endTrim,
                onAdd = addVideos,
                onLane = { editor.say("$it: coming in a later update") },
            )
            if (speedClip != null) {
                SpeedPanel(
                    clip = speedClip,
                    onSpeed = { editor.setSpeed(speedClip.id, it) },
                    onDone = { speedFor = null },
                )
            } else {
                EditorTools(
                    hasClips = state.clips.isNotEmpty(),
                    selected = state.selectedId,
                    editor = editor,
                    onAdd = addVideos,
                    onSpeed = {
                        // With nothing selected, speed works on the clip under the playhead.
                        val id = state.selectedId
                            ?: Timeline.locate(state.clips, editor.positionMs)?.let { state.clips[it.index].id }
                        editor.pause()
                        editor.select(id)
                        speedFor = id
                    },
                )
            }
        }
        Message(state.message, editor::messageShown, Modifier.align(Alignment.TopCenter).padding(top = 64.dp))
    }
}

@Composable
private fun TopBar(project: Project, saved: Boolean, onBack: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to projects", tint = Brand.Text)
        }
        Text(
            project.name,
            style = MaterialTheme.typography.titleMedium,
            color = Brand.Text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text(
            if (saved) "Saved" else "Saving…",
            style = MaterialTheme.typography.labelMedium,
            color = Brand.Muted,
            modifier = Modifier.padding(horizontal = 10.dp),
        )
        Text(
            project.aspect.label,
            style = MaterialTheme.typography.labelMedium,
            color = Brand.Blue,
            modifier = Modifier
                .padding(end = 8.dp)
                .background(Brand.Surface, RoundedCornerShape(8.dp))
                .padding(horizontal = 10.dp, vertical = 5.dp),
        )
    }
}

@Composable
private fun Preview(
    project: Project,
    state: EditorState,
    editor: EditorViewModel,
    onAdd: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val missingHere by remember(state.clips, state.missing) {
        derivedStateOf {
            val spot = Timeline.locate(state.clips, editor.positionMs)
            spot != null && state.clips[spot.index].uri in state.missing
        }
    }
    Box(modifier, contentAlignment = Alignment.Center) {
        // The frame has the project's shape. Videos of another shape fit inside it.
        Box(
            Modifier
                .aspectRatio(project.aspect.width / project.aspect.height.toFloat())
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFF000000))
                .pressable(shape = RoundedCornerShape(12.dp), onClick = editor::togglePlay),
            contentAlignment = Alignment.Center,
        ) {
            if (state.clips.isNotEmpty()) PlayerSurface(editor.player, Modifier.fillMaxSize())
            if (missingHere) Note("This video is no longer on your phone. Delete the clip and add it again.")
        }
        when {
            state.loading || state.adding -> Column(horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator(color = Brand.Blue)
                if (state.adding) Note("Adding videos…")
            }
            state.clips.isEmpty() -> Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.widthIn(max = 280.dp),
            ) {
                StudioButton("Choose videos", onClick = onAdd)
                Text(
                    "Pick one or many. Your original videos are never changed.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Brand.Muted,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun Note(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyMedium,
        color = Brand.Text,
        textAlign = TextAlign.Center,
        modifier = Modifier
            .padding(12.dp)
            .background(Brand.Black.copy(alpha = 0.8f), RoundedCornerShape(10.dp))
            .padding(horizontal = 12.dp, vertical = 8.dp),
    )
}

@Composable
private fun Transport(state: EditorState, editor: EditorViewModel) {
    Row(
        Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.weight(1f)) { Clock({ editor.positionMs }, state.durationMs) }
        val enabled = state.clips.isNotEmpty()
        Box(
            Modifier
                .size(48.dp)
                .alpha(if (enabled) 1f else 0.4f)
                .pressable(shape = CircleShape, onClick = editor::togglePlay)
                .background(Brand.Gradient),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                if (editor.playing) PauseIcon else Icons.Filled.PlayArrow,
                contentDescription = if (editor.playing) "Pause" else "Play",
                tint = Color.White,
                modifier = Modifier.size(28.dp),
            )
        }
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.End) {
            IconButton(onClick = editor::undo, enabled = state.canUndo) {
                Icon(UndoIcon, "Undo", tint = if (state.canUndo) Brand.Text else Brand.Line)
            }
            IconButton(onClick = editor::redo, enabled = state.canRedo) {
                Icon(RedoIcon, "Redo", tint = if (state.canRedo) Brand.Text else Brand.Line)
            }
        }
    }
}

/** Apart from the rest, because it changes many times a second while playing. */
@Composable
private fun Clock(position: () -> Long, durationMs: Long) {
    Text(
        "${formatPrecise(position().coerceIn(0, durationMs))} / ${formatPrecise(durationMs)}",
        style = MaterialTheme.typography.labelLarge,
        color = Brand.Text,
        maxLines = 1,
    )
}

@Composable
private fun Message(message: String?, onShown: () -> Unit, modifier: Modifier = Modifier) {
    LaunchedEffect(message) {
        if (message != null) {
            delay(2_800)
            onShown()
        }
    }
    if (message != null) {
        Text(
            message,
            style = MaterialTheme.typography.bodyMedium,
            color = Brand.Text,
            textAlign = TextAlign.Center,
            modifier = modifier
                .padding(horizontal = 24.dp)
                .background(Brand.SurfaceHigh, RoundedCornerShape(12.dp))
                .padding(horizontal = 16.dp, vertical = 10.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}
