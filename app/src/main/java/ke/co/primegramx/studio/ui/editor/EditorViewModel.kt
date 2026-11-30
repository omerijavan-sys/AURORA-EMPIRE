package ke.co.primegramx.studio.ui.editor

import android.database.SQLException
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.media3.common.Player
import ke.co.primegramx.studio.StudioApp
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.export.ExportController
import ke.co.primegramx.studio.export.ExportState
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.media.PreviewPlayer
import ke.co.primegramx.studio.media.SoundReader
import ke.co.primegramx.studio.timeline.Credits
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.ExportQuality
import ke.co.primegramx.studio.timeline.History
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.Timeline
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID
import kotlin.math.roundToLong

/**
 * Holds the open project. Every change goes through here, so each one can be undone,
 * is played back straight away and is saved.
 *
 * This file has the clips, playback and saving. Text and captions are in EditorText.kt,
 * music and beats in EditorSound.kt.
 */
class EditorViewModel(
    internal val repository: ProjectRepository,
    internal val media: MediaAccess,
    internal val soundReader: SoundReader,
    val frames: FrameStrip,
    private val makePlayer: () -> PreviewPlayer,
    /** Outlives the screen, so a save in progress always finishes. */
    internal val appScope: CoroutineScope,
    private val savedState: SavedStateHandle,
    private val exports: ExportController,
) : ViewModel() {

    /** The finished video being made, if any. */
    val export: StateFlow<ExportState> get() = exports.state

    internal val mutableState = MutableStateFlow(EditorState())
    val state: StateFlow<EditorState> = mutableState.asStateFlow()

    /** The moment under the playhead. Changes many times a second, so it is kept apart from [state]. */
    var positionMs by mutableLongStateOf(0L)
        private set
    var playing by mutableStateOf(false)
        private set
    var player by mutableStateOf<Player?>(null)
        private set

    /** How wide one second is on the timeline, in dp. */
    var zoom by mutableFloatStateOf(DEFAULT_ZOOM)
        private set

    private var preview: PreviewPlayer? = null
    internal var projectId: Long? = null
        private set
    private var history = History<Edit>()
    private var trim: Trim? = null

    /** How things were before a change that is still being made, bit by bit. */
    private var session: Edit? = null
    private var drag: Drag? = null
    private var dirty = false

    /** True while the preview has handed its decoders to an export. */
    private var resting = false
    private var waiting: Pair<Long, () -> Unit>? = null
    private var saveSoon: Job? = null
    private var saveRegularly: Job? = null
    private var follow: Job? = null
    private var loading: Job? = null
    private var findingBeats: Job? = null
    private var beatsOf: String? = null
    private val saving = Mutex()

    private data class Trim(val before: Edit, val clip: Clip, val edge: Edge, val positionMs: Long)

    /** A text or the song being moved ([edge] is null) or trimmed on the timeline. */
    private data class Drag(val id: String, val edge: Edge?, val from: Edit)

    internal val edit get() = state.value.edit

    // Opening and closing

    fun open(id: Long) {
        if (projectId == id) return
        projectId?.let(::close)
        projectId = id
        resting = false
        mutableState.value = EditorState()
        positionMs = 0
        history = History()
        loading = viewModelScope.launch {
            val stored = repository.contents(id)
            val missing = findMissing(stored)
            val made = makePlayer()
            made.onPlayingChanged = ::onPlayingChanged
            made.onFailure = ::onPlayerFailure
            preview = made
            player = made.player
            // Comes back to the same place if Android closed the app in the background.
            val remembered = savedState.get<Long>(POSITION).takeIf { savedState.get<Long>(PROJECT) == id } ?: 0L
            positionMs = remembered.coerceIn(0, stored.durationMs)
            mutableState.value = EditorState(edit = stored, missing = missing, loading = false)
            made.show(stored.clips, missing, positionMs)
            made.sound(stored.music, stored.videoVolume, missing)
            watchBeats(stored.music)
            saveRegularly = viewModelScope.launch {
                while (isActive) {
                    delay(AUTO_SAVE_MS)
                    save()
                }
            }
            waiting?.takeIf { it.first == id }?.second?.invoke()
            waiting = null
        }
    }

    fun close(id: Long) {
        if (projectId != id) return
        endTrim()
        finish()
        save()
        loading?.cancel()
        saveSoon?.cancel()
        saveRegularly?.cancel()
        follow?.cancel()
        findingBeats?.cancel()
        beatsOf = null
        drag = null
        playing = false
        player = null
        preview?.release()
        preview = null
        projectId = null
        mutableState.value = EditorState()
        appScope.launch { frames.release() }
    }

    /** Called when the app leaves the screen: stop the sound and write everything down. */
    fun onStop() {
        pause()
        endTrim()
        finish()
        remember()
        save()
    }

    override fun onCleared() {
        projectId?.let(::close)
    }

    /** Runs [action] now, or once the project has loaded: a picker may answer first after a restart. */
    internal fun whenReady(id: Long, action: () -> Unit) {
        if (projectId != id || state.value.loading) waiting = id to action else action()
    }

    // The finished video

    fun startExport(project: Project, quality: ExportQuality) {
        if (projectId != project.id || state.value.loading || exports.busy) return
        pause()
        endTrim()
        finish()
        save()
        val now = edit
        if (now.clips.isEmpty()) return say("Add a video first")
        val gone = state.value.missing
        if (now.clips.any { it.uri in gone }) return say("Delete the missing clip first")
        if (now.music?.uri?.let { it in gone } == true) return say("Delete the missing song first")
        // The phone has only a few video decoders, so the preview gives its own up.
        resting = true
        preview?.rest()
        exports.start(project, now, quality)
    }

    fun stopExport() = exports.stop()

    fun closeExport() = exports.close()

    /** Puts the preview back once no video is being made. */
    fun wake() {
        if (!resting || exports.busy) return
        resting = false
        preview?.show(edit.clips, state.value.missing, positionMs)
        preview?.sound(edit.music, edit.videoVolume, state.value.missing)
    }

    // Playback and moving around

    fun togglePlay() {
        val preview = preview ?: return
        if (playing) {
            pause()
        } else if (edit.clips.isNotEmpty()) {
            // At the very end, play starts over.
            if (positionMs >= state.value.durationMs - END_SLACK_MS) seek(0, exact = true)
            preview.play()
        }
    }

    fun pause() {
        preview?.pause()
    }

    /** The timeline is being dragged. */
    fun scrubTo(timeMs: Long) {
        pause()
        seek(timeMs, exact = false)
    }

    fun scrubEnd() {
        preview?.seekTo(positionMs, exact = true)
        remember()
    }

    fun zoomBy(factor: Float) {
        zoom = (zoom * factor).coerceIn(MIN_ZOOM, MAX_ZOOM)
    }

    fun select(id: String?) {
        if (id != state.value.selectedId) finish()
        highlight(id)
    }

    internal fun highlight(id: String?) = mutableState.update { it.copy(selectedId = id) }

    fun messageShown() = mutableState.update { it.copy(message = null) }

    fun say(message: String) = mutableState.update { it.copy(message = message) }

    // Clips

    fun addVideos(id: Long, uris: List<Uri>) {
        if (uris.isEmpty()) return
        uris.forEach(media::keep)
        whenReady(id) {
            pause()
            mutableState.update { it.copy(adding = true) }
            appScope.launch { readAndAdd(id, uris) }
        }
    }

    private suspend fun readAndAdd(id: Long, uris: List<Uri>) {
        val added = uris.mapNotNull { uri ->
            val length = media.duration(uri)
            if (length == null || length < Timeline.MIN_SOURCE_MS) {
                null
            } else {
                Clip(UUID.randomUUID().toString(), id, 0, uri.toString(), length, 0, length)
            }
        }
        if (projectId != id) {
            // The user left while the videos were being read. Keep them anyway.
            saving.withLock {
                val stored = repository.contents(id)
                write(id, stored.copy(clips = stored.clips + added))
            }
            return
        }
        mutableState.update { it.copy(adding = false) }
        if (added.isNotEmpty()) {
            change(moveTo = state.value.durationMs, selected = null) { it.copy(clips = it.clips + added) }
        }
        val failed = uris.size - added.size
        if (failed > 0) {
            say(if (failed == 1) "1 video couldn't be opened" else "$failed videos couldn't be opened")
        }
    }

    /** Cuts whatever clip is at [timeMs] in two. */
    fun splitAt(timeMs: Long): Boolean {
        pause()
        finish()
        val parts = Timeline.split(edit.clips, timeMs)
        if (parts == null) {
            if (edit.clips.isNotEmpty()) say("Too close to the edge of the clip to split")
            return false
        }
        // The second half is selected, ready to be deleted or changed.
        val newClip = parts.first { part -> edit.clips.none { it.id == part.id } }
        change(moveTo = timeMs, selected = newClip.id) { it.copy(clips = parts) }
        return true
    }

    fun splitAtPlayhead() {
        splitAt(positionMs)
    }

    private fun beginTrim(id: String, edge: Edge) {
        val clip = edit.clips.firstOrNull { it.id == id } ?: return
        pause()
        trim = Trim(edit, clip, edge, positionMs)
        if (clip.uri !in state.value.missing) {
            preview?.showSource(clip.uri, if (edge == Edge.START) clip.trimStartMs else clip.trimEndMs)
        }
    }

    /** [movedMs] is how far the handle has travelled along the timeline since the trim began. */
    private fun trimBy(movedMs: Float) {
        val trim = trim ?: return
        val from = if (trim.edge == Edge.START) trim.clip.trimStartMs else trim.clip.trimEndMs
        val target = from + (movedMs * trim.clip.speed.toDouble()).roundToLong()
        val changed = Timeline.trim(trim.clip, trim.edge, target)
        mutableState.update {
            it.copy(edit = trim.before.copy(clips = Timeline.replace(trim.before.clips, changed)))
        }
        if (trim.edge == Edge.START) {
            // Scrolls with the cut, so the handle stays under the finger and the right edge stays still.
            positionMs = trim.positionMs - (Timeline.length(trim.clip) - Timeline.length(changed))
        }
        preview?.seekSource(if (trim.edge == Edge.START) changed.trimStartMs else changed.trimEndMs)
    }

    private fun endTrim() {
        val done = trim ?: return
        trim = null
        val clips = edit.clips
        val index = clips.indexOfFirst { it.id == done.clip.id }
        val changed = clips.getOrNull(index) ?: return
        // Leaves the playhead on the edge that moved, so the new first or last frame is on screen.
        val start = Timeline.startOf(clips, index)
        val edge = if (done.edge == Edge.START) start else start + Timeline.length(changed) - 1
        if (changed == done.clip) {
            positionMs = done.positionMs
        } else {
            history.record(done.before)
            positionMs = edge
            markChanged()
        }
        preview?.show(clips, state.value.missing, positionMs)
        remember()
    }

    /** Throws away everything before the playhead, or after it, in whatever is selected or under it. */
    fun trimToPlayhead(edge: Edge) {
        pause()
        finish()
        val text = state.value.selectedText
        val song = edit.music
        if (text != null) {
            if (!Layers.shows(text, positionMs)) return say("Put the playhead inside the text first")
            val changed = Layers.trim(text, edge, positionMs, state.value.durationMs)
            change { it.copy(texts = it.texts.map { item -> if (item.id == changed.id) changed else item }) }
        } else if (state.value.musicSelected && song != null) {
            if (Layers.songTime(song, positionMs) == null) return say("Put the playhead inside the song first")
            change { it.copy(music = Layers.trim(song, edge, positionMs)) }
        } else {
            val spot = Timeline.locate(edit.clips, positionMs) ?: return
            val clip = edit.clips[spot.index]
            val changed = Timeline.trim(clip, edge, clip.trimStartMs + spot.sourceOffsetMs)
            if (changed == clip) return say("There is nothing to cut off here")
            val moveTo = if (edge == Edge.START) spot.clipStartMs else spot.clipStartMs + Timeline.length(changed) - 1
            change(moveTo, changed.id) { it.copy(clips = Timeline.replace(it.clips, changed)) }
        }
    }

    fun setSpeed(id: String, speed: Float) {
        finish()
        val clips = edit.clips
        val index = clips.indexOfFirst { it.id == id }
        val clip = clips.getOrNull(index) ?: return
        val changed = Timeline.withSpeed(clip, speed)
        if (changed == clip) return
        pause()
        // Keeps the same picture under the playhead while the clip gets longer or shorter.
        val spot = Timeline.locate(clips, positionMs)
        val next = Timeline.replace(clips, changed)
        val start = Timeline.startOf(next, index)
        val moveTo = if (spot?.index == index) {
            start + (spot.sourceOffsetMs / changed.speed.toDouble()).roundToLong()
        } else {
            start
        }
        change(moveTo, id) { it.copy(clips = next) }
    }

    /** Removes a clip, a text or the song. */
    fun delete(id: String) {
        pause()
        change(selected = null) {
            it.copy(
                clips = Timeline.remove(it.clips, id),
                // A song's credit goes with the song.
                texts = it.texts.filterNot { item -> item.id == id || (id == MUSIC_ID && Credits.isCredit(item)) },
                music = if (id == MUSIC_ID) null else it.music,
            )
        }
    }

    fun duplicate(id: String) {
        pause()
        finish()
        if (edit.texts.any { it.id == id }) return duplicateText(id)
        val next = Timeline.duplicate(edit.clips, id)
        val index = next.indexOfFirst { it.id == id } + 1
        val copy = next.getOrNull(index) ?: return
        change(Timeline.startOf(next, index), copy.id) { it.copy(clips = next) }
    }

    fun move(id: String, by: Int) {
        pause()
        finish()
        val next = Timeline.move(edit.clips, id, by)
        if (next == edit.clips) return say(if (by < 0) "This is already the first clip" else "This is already the last clip")
        change(Timeline.startOf(next, next.indexOfFirst { it.id == id }), id) { it.copy(clips = next) }
    }

    // Fingers on the timeline: a clip's handle, or a text or the song being moved or trimmed

    fun grab(id: String, edge: Edge?) {
        if (edit.clips.any { it.id == id }) {
            finish()
            if (edge != null) beginTrim(id, edge)
        } else if (edit.has(id)) {
            pause()
            finish()
            highlight(id)
            begin()
            drag = Drag(id, edge, edit)
        }
    }

    /** [movedMs] is how far the finger has travelled along the timeline since [grab]. */
    fun dragBy(movedMs: Float) {
        if (trim != null) return trimBy(movedMs)
        val drag = drag ?: return
        val moved = movedMs.roundToLong()
        val duration = drag.from.durationMs
        val song = drag.from.music
        val next = if (drag.id == MUSIC_ID && song != null) {
            val changed = when (drag.edge) {
                null -> Layers.move(song, song.startMs + moved, duration)
                Edge.START -> Layers.trim(song, Edge.START, song.startMs + moved)
                Edge.END -> Layers.trim(song, Edge.END, Layers.end(song) + moved)
            }
            drag.from.copy(music = changed)
        } else {
            drag.from.copy(
                texts = drag.from.texts.map { item ->
                    if (item.id != drag.id) {
                        item
                    } else {
                        when (drag.edge) {
                            null -> Layers.move(item, item.startMs + moved, duration)
                            Edge.START -> Layers.trim(item, Edge.START, item.startMs + moved, duration)
                            Edge.END -> Layers.trim(item, Edge.END, item.endMs + moved, duration)
                        }
                    }
                },
            )
        }
        live(next)
    }

    fun drop() {
        endTrim()
        if (drag != null) {
            drag = null
            finish()
        }
    }

    // Undo and redo

    fun undo() {
        pause()
        finish()
        history.undo(edit)?.let(::restore)
    }

    fun redo() {
        pause()
        finish()
        history.redo(edit)?.let(::restore)
    }

    // How every change is made

    /** Makes one change that can be undone in one step. */
    internal fun change(
        moveTo: Long = positionMs,
        selected: String? = state.value.selectedId,
        build: (Edit) -> Edit,
    ) {
        finish()
        val before = edit
        val next = build(before)
        if (next == before) return highlight(selected)
        history.record(before)
        commit(next, moveTo, selected)
    }

    /** Starts a change that is made bit by bit, such as typing or sliding. [finish] ends it. */
    internal fun begin() {
        if (session == null) session = edit
    }

    /** Shows a step of such a change straight away. */
    internal fun live(next: Edit) {
        begin()
        if (next == edit) return
        putOn(next)
        markChanged()
    }

    /** Ends a bit-by-bit change, so that all of it is undone in one step. Safe to call at any time. */
    fun finish() {
        val before = session ?: return
        session = null
        // A text that was left empty is thrown away.
        val tidy = edit.copy(texts = edit.texts.filter { it.text.isNotBlank() })
        if (tidy != edit) putOn(tidy)
        if (tidy != before) {
            history.record(before)
            markChanged()
        }
        remember()
    }

    private fun restore(next: Edit) {
        commit(next, positionMs, state.value.selectedId)
    }

    private fun commit(next: Edit, moveTo: Long, selected: String?) {
        val target = moveTo.coerceIn(0, next.durationMs)
        val moved = target != positionMs
        positionMs = target
        val reloaded = putOn(next, selected)
        if (moved && !reloaded) preview?.seekTo(positionMs, exact = true)
        markChanged()
        remember()
    }

    /** Puts [next] on screen and in the speakers. True when the videos had to be loaded again. */
    private fun putOn(next: Edit, selected: String? = state.value.selectedId): Boolean {
        val previous = edit
        mutableState.update { it.copy(edit = next, selectedId = selected?.takeIf(next::has)) }
        val reload = previous.clips != next.clips
        if (reload) {
            positionMs = positionMs.coerceIn(0, next.durationMs)
            preview?.show(next.clips, state.value.missing, positionMs)
        }
        preview?.sound(next.music, next.videoVolume, state.value.missing)
        watchBeats(next.music)
        return reload
    }

    internal fun seek(timeMs: Long, exact: Boolean) {
        positionMs = timeMs.coerceIn(0, state.value.durationMs)
        preview?.seekTo(positionMs, exact)
    }

    // Beats

    /** Finds the beat of [song] when it is a different one from before. */
    private fun watchBeats(song: Music?) {
        val uri = song?.uri?.takeIf { it !in state.value.missing }
        if (uri == beatsOf) return
        beatsOf = uri
        findingBeats?.cancel()
        if (song == null || uri == null) {
            mutableState.update { it.copy(beats = Beats.None) }
            return
        }
        mutableState.update { it.copy(beats = Beats.Finding) }
        findingBeats = viewModelScope.launch {
            val found = repository.beats(uri)
                ?: soundReader.beats(uri, song.sourceDurationMs)?.also { repository.saveBeats(it) }
            mutableState.update {
                it.copy(beats = if (found == null) Beats.Unreadable else Beats.Found(found.bpm, found.moments()))
            }
        }
    }

    // Inside

    private fun onPlayingChanged(now: Boolean) {
        playing = now
        follow?.cancel()
        if (now) {
            follow = viewModelScope.launch {
                while (isActive) {
                    preview?.let { player ->
                        player.positionMs()?.let { positionMs = it }
                        player.follow(positionMs)
                    }
                    delay(FRAME_MS)
                }
            }
        } else if (trim == null) {
            if (preview?.player?.playbackState == Player.STATE_ENDED) positionMs = state.value.durationMs
            remember()
        }
    }

    private fun onPlayerFailure() {
        viewModelScope.launch {
            val missing = findMissing(edit)
            if (missing != state.value.missing) {
                mutableState.update { it.copy(missing = missing) }
                preview?.show(edit.clips, missing, positionMs)
                preview?.sound(edit.music, edit.videoVolume, missing)
                watchBeats(edit.music)
            } else {
                say("Part of this project can't be played on this phone")
            }
        }
    }

    private suspend fun findMissing(edit: Edit): Set<String> =
        (edit.clips.map { it.uri } + listOfNotNull(edit.music?.uri))
            .distinct()
            .filterNot { media.exists(Uri.parse(it)) }
            .toSet()

    private fun remember() {
        savedState[PROJECT] = projectId
        savedState[POSITION] = positionMs
    }

    private fun markChanged() {
        dirty = true
        mutableState.update {
            it.copy(saved = false, canUndo = history.canUndo, canRedo = history.canRedo)
        }
        saveSoon?.cancel()
        saveSoon = viewModelScope.launch {
            delay(SAVE_AFTER_MS)
            save()
        }
    }

    /** Writes the project if it changed. Safe to call at any time. */
    private fun save() {
        val id = projectId ?: return
        if (!dirty || trim != null) return
        dirty = false
        val snapshot = edit
        appScope.launch {
            saving.withLock {
                if (write(id, snapshot)) {
                    if (projectId == id && !dirty) mutableState.update { it.copy(saved = true) }
                } else if (projectId == id) {
                    // Tried again at the next automatic save.
                    dirty = true
                    say("Couldn't save. Check that the phone has free space")
                }
            }
        }
    }

    private suspend fun write(id: Long, edit: Edit): Boolean = try {
        repository.save(id, edit) { clip, file ->
            media.savePicture(Uri.parse(clip.uri), clip.trimStartMs, file)
        }
        true
    } catch (failed: SQLException) {
        false
    }

    companion object {
        const val DEFAULT_ZOOM = 56f
        const val MIN_ZOOM = 6f
        const val MAX_ZOOM = 240f

        private const val AUTO_SAVE_MS = 10_000L
        private const val SAVE_AFTER_MS = 600L
        private const val FRAME_MS = 16L
        private const val END_SLACK_MS = 50L
        private const val PROJECT = "editorProject"
        private const val POSITION = "editorPosition"

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                val container = app.container
                EditorViewModel(
                    repository = container.projects,
                    media = container.media,
                    soundReader = container.sound,
                    frames = container.frames,
                    makePlayer = { PreviewPlayer(app) },
                    appScope = container.scope,
                    savedState = createSavedStateHandle(),
                    exports = container.exports,
                )
            }
        }
    }
}
