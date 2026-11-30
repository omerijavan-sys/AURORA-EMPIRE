package ke.co.primegramx.studio.ui.editor

import android.net.Uri
import androidx.lifecycle.viewModelScope
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.timeline.Captions
import ke.co.primegramx.studio.timeline.Cue
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.Srt
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

// Text and captions: the parts of EditorViewModel that put words on the video.

/** Adds an empty text at the playhead, ready to be typed into. False when there is no video yet. */
fun EditorViewModel.addText(): Boolean {
    pause()
    finish()
    val project = projectId ?: return false
    if (edit.clips.isEmpty()) {
        say("Add a video first")
        return false
    }
    val slot = Layers.slot(positionMs, state.value.durationMs)
    val moment = positionMs.coerceIn(slot.first, slot.last - 1)
    // A new text steps below any that is already in the middle.
    val taken = Layers.visible(edit.texts, moment).count { it.kind == TextKind.TITLE }
    val item = TextItem(
        id = UUID.randomUUID().toString(),
        projectId = project,
        kind = TextKind.TITLE,
        text = "",
        startMs = slot.first,
        endMs = slot.last,
        y = 0.4f + 0.12f * (taken % 4),
        size = 0.1f,
        look = TextLook.BOLD,
        motion = TextMotion.POP,
    )
    begin()
    live(edit.copy(texts = edit.texts + item))
    highlight(item.id)
    seek(moment, exact = true)
    return true
}

/** Opens a text for changing, with the picture at a moment when it shows. */
fun EditorViewModel.editText(id: String) {
    pause()
    select(id)
    val item = state.value.selectedText ?: return
    begin()
    if (!Layers.shows(item, positionMs)) seek(item.startMs, exact = true)
}

/** Applies what was typed or chosen. All captions share one look and place. */
fun EditorViewModel.updateText(changed: TextItem) {
    live(
        edit.copy(
            texts = edit.texts.map {
                when {
                    it.id == changed.id -> changed
                    changed.kind == TextKind.CAPTION && it.kind == TextKind.CAPTION -> it.styledAs(changed)
                    else -> it
                }
            },
        ),
    )
}

/** Moves a text across the picture. [dx] and [dy] are parts of the frame's width and height. */
fun EditorViewModel.moveText(id: String, dx: Float, dy: Float, zoom: Float) {
    val item = edit.texts.firstOrNull { it.id == id } ?: return
    updateText(
        item.copy(
            x = (item.x + dx).coerceIn(0.05f, 0.95f),
            y = (item.y + dy).coerceIn(0.05f, 0.95f),
            size = (item.size * zoom).coerceIn(MIN_TEXT_SIZE, MAX_TEXT_SIZE),
        ),
    )
}

fun EditorViewModel.duplicateText(id: String) {
    val item = edit.texts.firstOrNull { it.id == id } ?: return
    val duration = state.value.durationMs
    val fits = item.endMs + (item.endMs - item.startMs) <= duration
    // After the original when there is room, otherwise at the same time and a little lower.
    val copy = if (fits) {
        Layers.move(item, item.endMs, duration)
    } else {
        item.copy(y = (item.y + 0.12f).coerceAtMost(0.95f))
    }.copy(id = UUID.randomUUID().toString())
    change(moveTo = if (fits) copy.startMs else positionMs, selected = copy.id) { it.copy(texts = it.texts + copy) }
}

/**
 * Splits [script] into captions and times them to the talking in the videos,
 * or evenly when the talking can't be told apart. Replaces any captions there were.
 */
fun EditorViewModel.makeCaptions(script: String, onDone: () -> Unit) {
    pause()
    finish()
    if (state.value.captioning) return
    val project = projectId ?: return
    val lines = Captions.lines(script)
    val duration = state.value.durationMs
    when {
        edit.clips.isEmpty() -> return say("Add a video first")
        lines.isEmpty() -> return say("Type what is said first")
        lines.size * Layers.MIN_ITEM_MS > duration -> return say("Too many words for a video this short")
    }
    mutableState.update { it.copy(captioning = true) }
    val clips = edit.clips
    val missing = state.value.missing
    viewModelScope.launch {
        val heard = soundReader.speech(clips, missing)
        if (projectId != project) return@launch
        mutableState.update { it.copy(captioning = false) }
        val length = state.value.durationMs
        // Too little talking to hold every line is no better than none.
        val talking = heard.takeIf { spans -> spans.sumOf { it.last - it.first } >= lines.size * Layers.MIN_ITEM_MS }
        val times = Captions.time(lines, talking ?: listOf(0L..length))
        replaceCaptions(lines.zip(times) { line, time -> Cue(time.first, minOf(time.last, length), line) })
        say(
            captionCount(lines.size) +
                if (talking != null) ", timed to the talking" else ", spread evenly. Drag them to adjust",
        )
        onDone()
    }
}

/** Reads a subtitle file and uses it as the captions. */
fun EditorViewModel.importSubtitles(id: Long, uri: Uri, onDone: () -> Unit) {
    whenReady(id) {
        viewModelScope.launch {
            val content = media.text(uri)
            if (projectId != id) return@launch
            val cues = content?.let(Srt::parse).orEmpty()
            val length = state.value.durationMs
            val inside = cues.filter { it.startMs < length }.map { it.copy(endMs = minOf(it.endMs, length)) }
            when {
                state.value.clips.isEmpty() -> say("Add a video first")
                cues.isEmpty() -> say("No captions found. Choose an .srt subtitle file")
                inside.isEmpty() -> say("The captions in that file start after the video ends")
                else -> {
                    pause()
                    replaceCaptions(inside.take(MOST_CAPTIONS))
                    say(captionCount(minOf(inside.size, MOST_CAPTIONS)))
                    onDone()
                }
            }
        }
    }
}

fun EditorViewModel.clearCaptions() {
    pause()
    change { it.copy(texts = it.texts.filterNot { item -> item.kind == TextKind.CAPTION }) }
}

private fun EditorViewModel.replaceCaptions(cues: List<Cue>) {
    val project = projectId ?: return
    finish()
    val look = edit.texts.firstOrNull { it.kind == TextKind.CAPTION }
    val captions = cues.map { cue ->
        val plain = TextItem(
            id = UUID.randomUUID().toString(),
            projectId = project,
            kind = TextKind.CAPTION,
            text = cue.text,
            startMs = cue.startMs,
            endMs = cue.endMs,
            y = 0.76f,
            size = 0.065f,
            look = TextLook.BOLD,
        )
        if (look == null) plain else plain.styledAs(look)
    }
    change(selected = null) {
        it.copy(texts = it.texts.filterNot { item -> item.kind == TextKind.CAPTION } + captions)
    }
}

private fun TextItem.styledAs(other: TextItem) =
    copy(x = other.x, y = other.y, size = other.size, look = other.look, color = other.color, motion = other.motion)

private fun captionCount(count: Int) = if (count == 1) "1 caption added" else "$count captions added"

const val MIN_TEXT_SIZE = 0.035f
const val MAX_TEXT_SIZE = 0.22f
private const val MOST_CAPTIONS = 600
