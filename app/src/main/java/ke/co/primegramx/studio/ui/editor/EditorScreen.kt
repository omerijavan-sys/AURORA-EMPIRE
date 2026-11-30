package ke.co.primegramx.studio.ui.editor

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.heightIn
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
import androidx.lifecycle.viewmodel.compose.viewModel
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.export.ExportState
import ke.co.primegramx.studio.export.postOnPrimegram
import ke.co.primegramx.studio.export.shareVideo
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.ui.aurora.AuroraPanel
import ke.co.primegramx.studio.ui.aurora.AuroraViewModel
import ke.co.primegramx.studio.ui.components.PauseIcon
import ke.co.primegramx.studio.ui.components.RedoIcon
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.UndoIcon
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.music.MusicChooser
import ke.co.primegramx.studio.ui.music.MusicSource
import ke.co.primegramx.studio.ui.music.SongLibrary
import ke.co.primegramx.studio.ui.music.SongMaker
import ke.co.primegramx.studio.ui.music.SongMakerViewModel
import ke.co.primegramx.studio.ui.music.SongsViewModel
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatPrecise
import kotlinx.coroutines.delay

/** What can take the place of the tool row. */
private enum class Panel { SPEED, TEXT, CAPTIONS, SOUND, BEATS, AURORA }

/** The editor: preview on top, then the controls, the timeline and the tools. */
@Composable
fun EditorScreen(project: Project, editor: EditorViewModel, aurora: AuroraViewModel, onBack: () -> Unit) {
    val state by editor.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var opened by rememberSaveable { mutableStateOf<Panel?>(null) }
    var choosing by rememberSaveable { mutableStateOf(false) }
    var addingMusic by rememberSaveable { mutableStateOf(false) }
    // The screen for finding or making a song, when one is open.
    var browsing by rememberSaveable { mutableStateOf<MusicSource?>(null) }
    val primegram: SongsViewModel = viewModel(key = "primegram-songs", factory = SongsViewModel.Primegram)
    val primegramShelf by primegram.state.collectAsStateWithLifecycle()
    val free: SongsViewModel = viewModel(key = "free-songs", factory = SongsViewModel.Free)
    val freeShelf by free.state.collectAsStateWithLifecycle()
    val maker: SongMakerViewModel = viewModel(factory = SongMakerViewModel.Factory)
    val making by maker.state.collectAsStateWithLifecycle()
    val closeSongs = {
        primegram.close()
        free.close()
        maker.close()
    }
    val helper by aurora.state.collectAsStateWithLifecycle()
    val person by aurora.person.collectAsStateWithLifecycle()
    // True while the AI edit box is being typed in, when the keyboard needs the timeline's room.
    var writing by remember { mutableStateOf(false) }

    // What the app is making for this project, if anything.
    val anyExport by editor.export.collectAsStateWithLifecycle()
    val export = anyExport.takeIf { it.about == project.id } ?: ExportState.Idle
    val exporting = export is ExportState.Working
    // The preview comes back once the video is made, or the making is stopped.
    LaunchedEffect(exporting, state.loading) { if (!exporting) editor.wake() }

    DisposableEffect(project.id) {
        editor.open(project.id)
        onDispose {
            // Turning the phone rebuilds the screen but keeps the project open.
            if ((context as? Activity)?.isChangingConfigurations != true) {
                editor.close(project.id)
                closeSongs()
                aurora.leave()
            }
        }
    }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        editor.onStop()
        primegram.stopListening()
        free.stopListening()
        maker.stopListening()
    }

    val view = LocalView.current
    DisposableEffect(editor.playing, exporting) {
        view.keepScreenOn = editor.playing || exporting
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

    // The system's file picker, which also needs no permission.
    val songPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) editor.setSong(project.id, uri)
    }
    // A song can come from the phone or from Primegram, so ask which.
    val pickSong = {
        editor.pause()
        addingMusic = true
    }
    val leaveSongs = {
        browsing = null
        closeSongs()
    }
    listOf(primegram to primegramShelf, free to freeShelf).forEach { (library, shelf) ->
        LaunchedEffect(library, shelf.chosen) {
            val chosen = shelf.chosen ?: return@LaunchedEffect
            library.taken()
            val file = chosen.file
            editor.setSong(project.id, Uri.fromFile(file), chosen.track.label, chosen.track.credit) { readable ->
                library.placed(file, readable)
            }
            leaveSongs()
        }
    }
    LaunchedEffect(making.chosen) {
        val song = making.chosen ?: return@LaunchedEffect
        maker.taken()
        editor.setSong(project.id, Uri.fromFile(song.file), song.label) { readable ->
            maker.placed(song.file, readable)
        }
        leaveSongs()
    }
    // "AI edit" on the home screen opens the project with its panel showing.
    LaunchedEffect(helper.openFor) {
        if (helper.openFor == project.id) {
            opened = Panel.AURORA
            aurora.panelOpened()
        }
    }
    LaunchedEffect(helper.waiting, state.loading) {
        val waiting = helper.waiting ?: return@LaunchedEffect
        if (waiting.project != project.id || state.loading) return@LaunchedEffect
        val result = editor.applyAurora(waiting.brief, waiting.plan.ops)
        aurora.applied(result)
        // With the panel closed, say what happened, so the timeline doesn't change without a word.
        if (opened != Panel.AURORA) {
            editor.say(
                when {
                    result == null -> "Aurora's edit was skipped because the project had changed"
                    result.edit != waiting.brief.edit -> "Aurora edited your video. Undo takes it back"
                    else -> "Aurora found nothing to change"
                },
            )
        }
    }

    val subtitlePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) editor.importSubtitles(project.id, uri) { opened = null }
    }

    // A panel about one thing closes when that thing is no longer selected.
    val panel = when (opened) {
        Panel.SPEED -> opened.takeIf { state.selectedClip != null }
        Panel.TEXT -> opened.takeIf { state.selectedText != null }
        else -> opened
    }
    val closePanel = {
        editor.finish()
        opened = null
    }
    BackHandler(enabled = panel != null, onBack = closePanel)

    // Kept as values, not local functions: Compose then notices when what they use changes.
    val openText: (String) -> Unit = { id ->
        opened = Panel.TEXT
        editor.editText(id)
    }
    val newText: () -> Unit = {
        if (editor.addText()) {
            opened = Panel.TEXT
        }
    }
    val openMusic: () -> Unit = {
        if (state.music == null) {
            pickSong()
        } else {
            opened = Panel.SOUND
            editor.select(MUSIC_ID)
        }
    }
    // A tap on a text over the video: the first selects it, the next opens it.
    val tapText: (String) -> Unit = { id ->
        if (id == state.selectedId) {
            openText(id)
        } else {
            editor.pause()
            // An open text panel follows to the text that was tapped. Other panels close.
            if (panel != Panel.TEXT) {
                opened = null
            }
            editor.select(id)
            if (panel == Panel.TEXT) openText(id)
        }
    }
    val tools = ToolActions(
        add = addVideos,
        speed = {
            // With nothing selected, speed works on the clip under the playhead.
            val id = state.selectedClip?.id
                ?: Timeline.locate(state.clips, editor.positionMs)?.let { state.clips[it.index].id }
            editor.pause()
            editor.select(id)
            opened = Panel.SPEED
        },
        text = newText,
        editText = openText,
        captions = {
            editor.pause()
            editor.select(null)
            opened = Panel.CAPTIONS
        },
        music = openMusic,
        pickSong = pickSong,
        beats = { opened = Panel.BEATS },
        sound = { opened = Panel.SOUND },
        aiEdit = {
            editor.pause()
            editor.select(null)
            opened = Panel.AURORA
        },
    )

    BoxWithConstraints(Modifier.fillMaxSize().background(Brand.Black).safeDrawingPadding()) {
        // On short screens, such as a phone on its side, the tracks below the video make room for the preview.
        val compact = maxHeight < 620.dp
        // Typing needs the room the timeline takes.
        val typing = panel == Panel.TEXT || panel == Panel.CAPTIONS || (panel == Panel.AURORA && writing)
        val panelRoom = Modifier.heightIn(max = maxHeight * (if (typing) 0.58f else 0.36f))
        val source = browsing
        if (source != null) {
            BackHandler(onBack = leaveSongs)
            when (source) {
                MusicSource.PRIMEGRAM -> SongLibrary(primegramShelf, primegram, leaveSongs)
                MusicSource.FREE -> SongLibrary(freeShelf, free, leaveSongs)
                MusicSource.MAKE -> SongMaker(making, maker, state.durationMs, leaveSongs)
            }
        } else Column(Modifier.fillMaxSize()) {
            TopBar(
                project = project,
                saved = state.saved,
                canExport = state.clips.isNotEmpty() && !state.adding,
                onExport = {
                    editor.pause()
                    closePanel()
                    editor.closeExport()
                    choosing = true
                },
                onBack = onBack,
            )
            Preview(
                project = project,
                state = state,
                editor = editor,
                onAdd = addVideos,
                onTapText = tapText,
                typing = panel == Panel.TEXT,
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
            )
            if (!typing) {
                Transport(state, editor)
                TimelineView(
                    edit = state.edit,
                    missing = state.missing,
                    selectedId = state.selectedId,
                    beats = state.beatMoments,
                    position = { editor.positionMs },
                    zoom = { editor.zoom },
                    frames = editor.frames,
                    compact = compact,
                    onScrub = editor::scrubTo,
                    onScrubEnd = editor::scrubEnd,
                    onZoom = editor::zoomBy,
                    onSelect = editor::select,
                    onSplit = editor::splitAt,
                    onGrab = editor::grab,
                    onDrag = editor::dragBy,
                    onDrop = editor::drop,
                    onAdd = addVideos,
                    onLane = { lane ->
                        when (lane) {
                            "Text" -> tools.text()
                            "Music" -> tools.music()
                            else -> editor.say("$lane: coming in a later update")
                        }
                    },
                )
            }
            val clip = state.selectedClip
            val text = state.selectedText
            when {
                panel == Panel.SPEED && clip != null -> SpeedPanel(
                    clip = clip,
                    onSpeed = { editor.setSpeed(clip.id, it) },
                    onDone = closePanel,
                )
                panel == Panel.TEXT && text != null -> TextPanel(
                    item = text,
                    onChange = editor::updateText,
                    onDone = closePanel,
                    modifier = panelRoom,
                )
                panel == Panel.CAPTIONS -> CaptionsPanel(
                    count = state.texts.count { it.kind == TextKind.CAPTION },
                    busy = state.captioning,
                    onMake = { script -> editor.makeCaptions(script) { opened = null } },
                    onImport = { subtitlePicker.launch(arrayOf("*/*")) },
                    onClear = editor::clearCaptions,
                    onDone = closePanel,
                    modifier = panelRoom,
                )
                panel == Panel.AURORA -> AuroraPanel(
                    state = helper,
                    person = person,
                    edit = state.edit,
                    onWords = aurora::type,
                    onAsk = {
                        aurora.ask(project.id, state.edit, project.aspect.label, (state.beats as? Beats.Found)?.bpm)
                    },
                    onUndo = editor::undo,
                    onSignIn = {
                        val page = Intent(Intent.ACTION_VIEW, Uri.parse(aurora.signInPage()))
                        try {
                            context.startActivity(page)
                        } catch (none: ActivityNotFoundException) {
                            editor.say("A web browser is needed to sign in")
                        }
                    },
                    onSignOut = aurora::signOut,
                    onTyping = { writing = it },
                    onDone = {
                        writing = false
                        closePanel()
                    },
                    modifier = panelRoom,
                )
                panel == Panel.SOUND -> SoundPanel(state, editor, pickSong, closePanel, panelRoom)
                panel == Panel.BEATS -> BeatPanel(state, editor::cutToBeat, pickSong, closePanel, panelRoom)
                else -> EditorTools(state, editor, tools)
            }
        }
        Message(state.message, editor::messageShown, Modifier.align(Alignment.TopCenter).padding(top = 64.dp))
    }

    if (addingMusic) {
        MusicChooser(
            onPhone = {
                addingMusic = false
                songPicker.launch(arrayOf("audio/*"))
            },
            onOnline = {
                addingMusic = false
                browsing = it
            },
            onDismiss = { addingMusic = false },
        )
    }

    if (choosing || export != ExportState.Idle) {
        ExportDialog(
            state = export,
            aspect = project.aspect,
            durationMs = state.durationMs,
            onStart = { quality ->
                choosing = false
                editor.startExport(project, quality)
            },
            onStop = editor::stopExport,
            onAgain = {
                editor.closeExport()
                choosing = true
            },
            onPost = { postOnPrimegram(context, it) },
            onShare = { shareVideo(context, it) },
            onClose = {
                choosing = false
                editor.closeExport()
            },
        )
    }
}

@Composable
private fun TopBar(project: Project, saved: Boolean, canExport: Boolean, onExport: () -> Unit, onBack: () -> Unit) {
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
        if (canExport) {
            Text(
                "Export",
                style = MaterialTheme.typography.labelLarge,
                color = Color.White,
                maxLines = 1,
                modifier = Modifier
                    .pressable(shape = RoundedCornerShape(12.dp), onClick = onExport)
                    .background(Brand.Gradient)
                    .padding(horizontal = 14.dp, vertical = 11.dp),
            )
        }
    }
}

@Composable
private fun Preview(
    project: Project,
    state: EditorState,
    editor: EditorViewModel,
    onAdd: () -> Unit,
    onTapText: (String) -> Unit,
    /** True while the text panel is open, when moving a text is part of the same change as typing. */
    typing: Boolean,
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
                .background(Color(0xFF000000)),
            contentAlignment = Alignment.Center,
        ) {
            if (state.clips.isNotEmpty()) PlayerSurface(editor.player, Modifier.fillMaxSize())
            TextOverlay(
                // Text past the end of the video is never seen.
                texts = if (state.clips.isEmpty()) emptyList() else state.texts,
                selectedId = state.selectedId,
                position = { editor.positionMs.coerceAtMost(state.durationMs - 1) },
                playing = editor.playing,
                onTap = { id -> if (id == null) editor.togglePlay() else onTapText(id) },
                onGrab = { id ->
                    editor.pause()
                    editor.select(id)
                    editor.begin()
                },
                onMove = editor::moveText,
                onDrop = { if (!typing) editor.finish() },
                modifier = Modifier.fillMaxSize(),
            )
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
