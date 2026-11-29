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
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.media.PreviewPlayer
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.History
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

data class EditorState(
    val clips: List<Clip> = emptyList(),
    /** Addresses of videos that are no longer on the phone. */
    val missing: Set<String> = emptySet(),
    val selectedId: String? = null,
    val loading: Boolean = true,
    val adding: Boolean = false,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    /** False while there are changes still on their way to storage. */
    val saved: Boolean = true,
    /** A short note for the user, shown once. */
    val message: String? = null,
) {
    val durationMs: Long get() = Timeline.duration(clips)
}

/**
 * Holds the open project. Every change goes through here, so each one can be undone,
 * is played back straight away and is saved.
 */
class EditorViewModel(
    private val repository: ProjectRepository,
    private val media: MediaAccess,
    val frames: FrameStrip,
    private val makePlayer: () -> PreviewPlayer,
    /** Outlives the screen, so a save in progress always finishes. */
    private val appScope: CoroutineScope,
    private val savedState: SavedStateHandle,
) : ViewModel() {

    private val mutableState = MutableStateFlow(EditorState())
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
    private var projectId: Long? = null
    private var history = History<List<Clip>>()
    private var trim: Trim? = null
    private var dirty = false
    private var waitingVideos: Pair<Long, List<Uri>>? = null
    private var saveSoon: Job? = null
    private var saveRegularly: Job? = null
    private var follow: Job? = null
    private var loading: Job? = null
    private val saving = Mutex()

    private data class Trim(val before: List<Clip>, val clip: Clip, val edge: Edge, val positionMs: Long)

    private val clips get() = state.value.clips

    // Opening and closing

    fun open(id: Long) {
        if (projectId == id) return
        projectId?.let(::close)
        projectId = id
        mutableState.value = EditorState()
        positionMs = 0
        history = History()
        loading = viewModelScope.launch {
            val stored = repository.clips(id)
            val missing = findMissing(stored)
            val made = makePlayer()
            made.onPlayingChanged = ::onPlayingChanged
            made.onFailure = ::onPlayerFailure
            preview = made
            player = made.player
            // Comes back to the same place if Android closed the app in the background.
            val remembered = savedState.get<Long>(POSITION).takeIf { savedState.get<Long>(PROJECT) == id } ?: 0L
            positionMs = remembered.coerceIn(0, Timeline.duration(stored))
            mutableState.value = EditorState(clips = stored, missing = missing, loading = false)
            made.show(stored, missing, positionMs)
            saveRegularly = viewModelScope.launch {
                while (isActive) {
                    delay(AUTO_SAVE_MS)
                    save()
                }
            }
            waitingVideos?.takeIf { it.first == id }?.let { addVideos(id, it.second) }
            waitingVideos = null
        }
    }

    fun close(id: Long) {
        if (projectId != id) return
        endTrim()
        save()
        loading?.cancel()
        saveSoon?.cancel()
        saveRegularly?.cancel()
        follow?.cancel()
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
        remember()
        save()
    }

    override fun onCleared() {
        projectId?.let(::close)
    }

    // Playback and moving around

    fun togglePlay() {
        val preview = preview ?: return
        if (playing) {
            pause()
        } else if (clips.isNotEmpty()) {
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

    fun select(id: String?) = mutableState.update { it.copy(selectedId = id) }

    fun messageShown() = mutableState.update { it.copy(message = null) }

    fun say(message: String) = mutableState.update { it.copy(message = message) }

    // Editing

    fun addVideos(id: Long, uris: List<Uri>) {
        if (uris.isEmpty()) return
        uris.forEach(media::keep)
        if (projectId != id || state.value.loading) {
            // The picker answered before the project was ready, which happens after Android restarts the app.
            waitingVideos = id to uris
            return
        }
        pause()
        mutableState.update { it.copy(adding = true) }
        appScope.launch {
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
                saving.withLock { write(id, repository.clips(id) + added) }
                return@launch
            }
            mutableState.update { it.copy(adding = false) }
            if (added.isNotEmpty()) {
                val firstNew = state.value.durationMs
                change(clips + added, moveTo = firstNew, selected = null)
            }
            val failed = uris.size - added.size
            if (failed > 0) {
                say(if (failed == 1) "1 video couldn't be opened" else "$failed videos couldn't be opened")
            }
        }
    }

    /** Cuts whatever is at [timeMs] in two. */
    fun splitAt(timeMs: Long): Boolean {
        pause()
        val parts = Timeline.split(clips, timeMs)
        if (parts == null) {
            if (clips.isNotEmpty()) say("Too close to the edge of the clip to split")
            return false
        }
        // The second half is selected, ready to be deleted or changed.
        val newClip = parts.first { part -> clips.none { it.id == part.id } }
        change(parts, moveTo = timeMs, selected = newClip.id)
        return true
    }

    fun splitAtPlayhead() {
        splitAt(positionMs)
    }

    fun beginTrim(id: String, edge: Edge) {
        val clip = clips.firstOrNull { it.id == id } ?: return
        pause()
        trim = Trim(clips, clip, edge, positionMs)
        if (clip.uri !in state.value.missing) {
            preview?.showSource(clip.uri, if (edge == Edge.START) clip.trimStartMs else clip.trimEndMs)
        }
    }

    /** [movedMs] is how far the handle has travelled along the timeline since the trim began. */
    fun trimBy(movedMs: Float) {
        val trim = trim ?: return
        val from = if (trim.edge == Edge.START) trim.clip.trimStartMs else trim.clip.trimEndMs
        val target = from + (movedMs * trim.clip.speed.toDouble()).roundToLong()
        val changed = Timeline.trim(trim.clip, trim.edge, target)
        mutableState.update { it.copy(clips = Timeline.replace(trim.before, changed)) }
        if (trim.edge == Edge.START) {
            // Scrolls with the cut, so the handle stays under the finger and the right edge stays still.
            positionMs = trim.positionMs - (Timeline.length(trim.clip) - Timeline.length(changed))
        }
        preview?.seekSource(if (trim.edge == Edge.START) changed.trimStartMs else changed.trimEndMs)
    }

    fun endTrim() {
        val done = trim ?: return
        trim = null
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

    /** Throws away everything before the playhead in the clip under it, or everything after. */
    fun trimToPlayhead(edge: Edge) {
        pause()
        val spot = Timeline.locate(clips, positionMs) ?: return
        val clip = clips[spot.index]
        val changed = Timeline.trim(clip, edge, clip.trimStartMs + spot.sourceOffsetMs)
        if (changed == clip) return say("There is nothing to cut off here")
        val moveTo = if (edge == Edge.START) spot.clipStartMs else spot.clipStartMs + Timeline.length(changed) - 1
        change(Timeline.replace(clips, changed), moveTo, changed.id)
    }

    fun setSpeed(id: String, speed: Float) {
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
        change(next, moveTo, id)
    }

    fun delete(id: String) {
        pause()
        change(Timeline.remove(clips, id), positionMs, selected = null)
    }

    fun duplicate(id: String) {
        pause()
        val next = Timeline.duplicate(clips, id)
        val index = next.indexOfFirst { it.id == id } + 1
        val copy = next.getOrNull(index) ?: return
        change(next, Timeline.startOf(next, index), copy.id)
    }

    fun move(id: String, by: Int) {
        pause()
        val next = Timeline.move(clips, id, by)
        if (next == clips) return say(if (by < 0) "This is already the first clip" else "This is already the last clip")
        change(next, Timeline.startOf(next, next.indexOfFirst { it.id == id }), id)
    }

    fun undo() {
        pause()
        history.undo(clips)?.let(::restore)
    }

    fun redo() {
        pause()
        history.redo(clips)?.let(::restore)
    }

    // Inside

    private fun change(next: List<Clip>, moveTo: Long, selected: String?) {
        history.record(clips)
        commit(next, moveTo, selected)
    }

    private fun restore(next: List<Clip>) {
        commit(next, positionMs, state.value.selectedId?.takeIf { id -> next.any { it.id == id } })
    }

    private fun commit(next: List<Clip>, moveTo: Long, selected: String?) {
        mutableState.update { it.copy(clips = next, selectedId = selected) }
        positionMs = moveTo.coerceIn(0, Timeline.duration(next))
        preview?.show(next, state.value.missing, positionMs)
        markChanged()
        remember()
    }

    private fun seek(timeMs: Long, exact: Boolean) {
        positionMs = timeMs.coerceIn(0, state.value.durationMs)
        preview?.seekTo(positionMs, exact)
    }

    private fun onPlayingChanged(now: Boolean) {
        playing = now
        follow?.cancel()
        if (now) {
            follow = viewModelScope.launch {
                while (isActive) {
                    preview?.positionMs()?.let { positionMs = it }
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
            val missing = findMissing(clips)
            if (missing != state.value.missing) {
                mutableState.update { it.copy(missing = missing) }
                preview?.show(clips, missing, positionMs)
            } else {
                say("This video can't be played on this phone")
            }
        }
    }

    private suspend fun findMissing(clips: List<Clip>): Set<String> =
        clips.map { it.uri }.distinct().filterNot { media.exists(Uri.parse(it)) }.toSet()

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

    /** Writes the timeline if it changed. Safe to call at any time. */
    private fun save() {
        val id = projectId ?: return
        if (!dirty || trim != null) return
        dirty = false
        val snapshot = clips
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

    private suspend fun write(id: Long, clips: List<Clip>): Boolean = try {
        repository.saveTimeline(id, clips) { clip, file ->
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
                    frames = container.frames,
                    makePlayer = { PreviewPlayer(app) },
                    appScope = container.scope,
                    savedState = createSavedStateHandle(),
                )
            }
        }
    }
}
