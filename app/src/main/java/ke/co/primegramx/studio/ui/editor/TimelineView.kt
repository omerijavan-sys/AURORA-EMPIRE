package ke.co.primegramx.studio.ui.editor

import android.graphics.Bitmap
import androidx.compose.animation.core.AnimationState
import androidx.compose.animation.core.animateDecay
import androidx.compose.animation.core.exponentialDecay
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration
import ke.co.primegramx.studio.util.formatPrecise
import ke.co.primegramx.studio.util.formatSpeed
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

private val RULER = 22.dp
private val VIDEO = 60.dp
private val GAP = 4.dp
private val HANDLE = 16.dp

/** The tracks below the video. Effects and stickers are filled in by a later step. */
private enum class Lane(val label: String, val height: Dp) {
    TEXT("Text", 36.dp),
    MUSIC("Music", 30.dp),
    EFFECTS("Effects", 20.dp),
    STICKERS("Stickers", 20.dp),
}

/** How far down a track begins. */
private fun topOf(lane: Lane): Dp =
    Lane.entries.take(lane.ordinal).fold(RULER + VIDEO + GAP) { top, above -> top + above.height + GAP }

fun timelineHeight(compact: Boolean): Dp =
    if (compact) RULER + VIDEO + GAP else topOf(Lane.STICKERS) + Lane.STICKERS.height + GAP

private val CAPTION_COLOR = Color(0xFF0E7490)
private val SONG_COLOR = Color(0xFF12414F)

/**
 * A text or the song on its track: when it is there, and the strip of the track it is drawn in,
 * measured from the top of the timeline.
 */
private data class Block(val id: String, val lane: Lane, val fromMs: Long, val toMs: Long, val top: Dp, val height: Dp)

private fun blocksOf(edit: Edit): List<Block> {
    val rows = Layers.rows(edit.texts)
    // Texts share the whole track unless some overlap, in which case it is split into two rows.
    val split = rows.values.distinct().size > 1
    val half = (Lane.TEXT.height - 2.dp) / 2
    val texts = edit.texts.map {
        val row = if (split) rows.getValue(it.id) else 0
        Block(
            id = it.id,
            lane = Lane.TEXT,
            fromMs = it.startMs,
            toMs = it.endMs,
            top = topOf(Lane.TEXT) + if (row == 1) half + 2.dp else 0.dp,
            height = if (split) half else Lane.TEXT.height,
        )
    }
    val song = edit.music?.let {
        Block(MUSIC_ID, Lane.MUSIC, it.startMs, Layers.end(it), topOf(Lane.MUSIC), Lane.MUSIC.height)
    }
    return texts + listOfNotNull(song)
}

/** One frame of one clip's filmstrip: where it sits in the original video. */
private data class Tile(val uri: String, val timeMs: Long)

/**
 * The playhead stays in the middle and the tracks slide under it.
 * [position] is read only while laying out and drawing, so playback never rebuilds the screen.
 */
@Composable
fun TimelineView(
    edit: Edit,
    missing: Set<String>,
    selectedId: String?,
    /** When each beat of the song is heard, marked on the music track. */
    beats: List<Long>,
    position: () -> Long,
    zoom: () -> Float,
    frames: FrameStrip,
    compact: Boolean,
    onScrub: (Long) -> Unit,
    onScrubEnd: () -> Unit,
    onZoom: (Float) -> Unit,
    onSelect: (String?) -> Unit,
    onSplit: (Long) -> Boolean,
    onGrab: (String, Edge?) -> Unit,
    onDrag: (Float) -> Unit,
    onDrop: () -> Unit,
    onAdd: () -> Unit,
    onLane: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val latestEdit by rememberUpdatedState(edit)
    val latestSelected by rememberUpdatedState(selectedId)
    val offer by rememberUpdatedState(onLane)
    val blocks = remember(edit.texts, edit.music) { blocksOf(edit) }
    val latestBlocks by rememberUpdatedState(blocks)

    BoxWithConstraints(modifier.fillMaxWidth().height(timelineHeight(compact)).clipToBounds()) {
        val width = constraints.maxWidth.toFloat()
        val centre = width / 2f

        fun pixelsPerMs() = with(density) { zoom().dp.toPx() } / 1000f
        fun xOf(timeMs: Long) = centre + (timeMs - position()) * pixelsPerMs()
        fun timeAt(x: Float) = position() + ((x - centre) / pixelsPerMs()).roundToLong()
        fun px(value: Dp) = with(density) { value.toPx() }

        val videoTop = px(RULER)
        val videoBottom = px(RULER + VIDEO)
        val handleWidth = px(HANDLE)

        val actions = remember(width, density, compact) {
            object : TimelineActions {
                var glide: Job? = null

                /** Position kept in fractions, so slow drags are not rounded away. */
                var exact = 0.0
                var scrolling = false

                override fun touched() {
                    if (glide?.isActive == true) {
                        glide?.cancel()
                        onScrubEnd()
                    }
                    scrolling = false
                }

                /** Which trim handle of something running from [left] to [right] is under [x]. */
                fun handle(x: Float, left: Float, right: Float): Edge? {
                    // The handles sit just outside, with room for a fingertip around them.
                    val middle = (left + right) / 2
                    return when {
                        x >= left - handleWidth * 2 && x <= min(left + handleWidth / 2, middle) -> Edge.START
                        x <= right + handleWidth * 2 && x >= max(right - handleWidth / 2, middle) -> Edge.END
                        else -> null
                    }
                }

                override fun grabAt(at: Offset): Grab? {
                    val id = latestSelected ?: return null
                    val clips = latestEdit.clips
                    val index = clips.indexOfFirst { it.id == id }
                    if (index >= 0) {
                        if (at.y < videoTop - handleWidth / 2 || at.y > videoBottom + handleWidth / 2) return null
                        val start = Timeline.startOf(clips, index)
                        val edge = handle(at.x, xOf(start), xOf(start + Timeline.length(clips[index])))
                        return edge?.let { Grab(id, it) }
                    }
                    if (compact) return null
                    val block = latestBlocks.firstOrNull { it.id == id } ?: return null
                    // The whole track answers for the selected item, so thin rows are still easy to hold.
                    val top = px(topOf(block.lane))
                    if (at.y < top - px(GAP) || at.y > top + px(block.lane.height + GAP)) return null
                    val left = xOf(block.fromMs)
                    val right = xOf(block.toMs)
                    val edge = handle(at.x, left, right)
                    return when {
                        edge != null -> Grab(id, edge)
                        at.x in left..right -> Grab(id, null)
                        else -> null
                    }
                }

                var dragScale = 1f

                override fun grabbed(grab: Grab) {
                    dragScale = pixelsPerMs()
                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    onGrab(grab.id, grab.edge)
                }

                override fun dragged(moved: Float) = onDrag(moved / dragScale)

                override fun dropped() = onDrop()

                override fun scrolled(by: Float) {
                    if (!scrolling) {
                        scrolling = true
                        exact = position().toDouble()
                    }
                    val end = latestEdit.durationMs.toDouble()
                    exact = (exact - by / pixelsPerMs()).coerceIn(0.0, end)
                    onScrub(exact.roundToLong())
                }

                override fun released(velocity: Float) {
                    if (!scrolling) return
                    val end = latestEdit.durationMs.toFloat()
                    val speed = -velocity / pixelsPerMs()
                    glide = scope.launch {
                        AnimationState(initialValue = exact.toFloat(), initialVelocity = speed)
                            .animateDecay(exponentialDecay(frictionMultiplier = 1.6f)) {
                                onScrub(value.coerceIn(0f, end).roundToLong())
                                if (value < 0f || value > end) cancelAnimation()
                            }
                        onScrubEnd()
                    }
                }

                override fun zoomed(factor: Float) = onZoom(factor)

                override fun tapped(at: Offset) {
                    val time = timeAt(at.x)
                    if (at.y in videoTop..videoBottom) {
                        val hit = if (time >= 0 && time < latestEdit.durationMs) {
                            Timeline.locate(latestEdit.clips, time)?.let { latestEdit.clips[it.index].id }
                        } else {
                            null
                        }
                        onSelect(hit.takeIf { it != latestSelected })
                        return
                    }
                    val track = Lane.entries.firstOrNull {
                        at.y > px(topOf(it) - GAP / 2) && at.y <= px(topOf(it) + it.height + GAP / 2)
                    }
                    if (compact || track == null) return onSelect(null)
                    val there = latestBlocks.filter { it.lane == track && time >= it.fromMs && time < it.toMs }
                    // With two rows, the one under the finger wins.
                    val hit = there.firstOrNull { at.y >= px(it.top) && at.y <= px(it.top + it.height) }
                        ?: there.firstOrNull()
                    when {
                        hit != null -> onSelect(hit.id.takeIf { it != latestSelected })
                        // An empty track offers to fill itself.
                        latestBlocks.none { it.lane == track } -> offer(track.label)
                        else -> onSelect(null)
                    }
                }

                override fun longPressed(at: Offset) {
                    if (at.y !in videoTop..videoBottom) return
                    val time = timeAt(at.x)
                    if (time <= 0 || time >= latestEdit.durationMs) return
                    if (onSplit(time)) haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                }
            }
        }

        Box(
            Modifier
                .fillMaxSize()
                .testTag("timeline")
                .pointerInput(actions) { timelineGestures(actions) },
        ) {
            TrackCanvas(edit, blocks, missing, selectedId, beats, position, zoom, frames, compact)

            Hotspots(
                edit = edit,
                blocks = if (compact) emptyList() else blocks,
                missing = missing,
                selectedId = selectedId,
                position = position,
                zoom = zoom,
                onSelect = onSelect,
                onSplit = { onSplit(position()) },
            )

            if (!compact) {
                Lane.entries.filter { lane -> blocks.none { it.lane == lane } }.forEach { lane ->
                    Box(
                        Modifier.offset(y = topOf(lane)).padding(start = 6.dp).height(lane.height),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        Text(
                            lane.label,
                            style = MaterialTheme.typography.labelSmall,
                            color = Brand.Muted,
                            modifier = Modifier
                                // Replaces the word itself, so it isn't mistaken for the tool of the same name.
                                .clearAndSetSemantics { contentDescription = "${lane.label} track, empty" }
                                .background(Brand.Black.copy(alpha = 0.85f), RoundedCornerShape(6.dp))
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                }
            }
        }

        // Out of the way while something is selected, so it never covers a trim handle.
        if (selectedId == null) {
            Box(
                Modifier
                    .align(Alignment.TopEnd)
                    .offset(y = RULER + (VIDEO - 44.dp) / 2)
                    .padding(end = 8.dp)
                    .size(44.dp)
                    .pressable(shape = CircleShape, onClick = onAdd)
                    .background(Brand.Gradient),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Add, contentDescription = "Add videos", tint = Color.White)
            }
        }
    }
}

@Composable
private fun TrackCanvas(
    edit: Edit,
    blocks: List<Block>,
    missing: Set<String>,
    selectedId: String?,
    beats: List<Long>,
    position: () -> Long,
    zoom: () -> Float,
    frames: FrameStrip,
    compact: Boolean,
) {
    val clips = edit.clips
    val density = LocalDensity.current
    val text = rememberTextMeasurer(cacheSize = 32)
    val latestClips by rememberUpdatedState(clips)
    val latestMissing by rememberUpdatedState(missing)
    // Goes up each time a new picture arrives, which redraws the strip.
    val arrived = remember { mutableIntStateOf(0) }
    val canvasWidth = remember { mutableIntStateOf(0) }

    LaunchedEffect(frames, density) {
        snapshotFlow {
            val tile = with(density) { VIDEO.toPx() }
            val pixelsPerMs = with(density) { zoom().dp.toPx() } / 1000f
            val width = canvasWidth.intValue.toFloat()
            buildList {
                forEachVisibleTile(latestClips, position(), pixelsPerMs, width, tile) { clip, timeMs, _, _ ->
                    if (clip.uri !in latestMissing) add(Tile(clip.uri, timeMs))
                }
            }
        }.collectLatest { wanted ->
            wanted.forEach {
                if (frames.cached(it.uri, it.timeMs) == null && frames.load(it.uri, it.timeMs) != null) {
                    arrived.intValue++
                }
            }
        }
    }

    Canvas(Modifier.fillMaxSize().onSizeChanged { canvasWidth.intValue = it.width }) {
        arrived.intValue // Read so that a new picture redraws.
        val pixelsPerMs = zoom().dp.toPx() / 1000f
        val now = position()
        val centre = size.width / 2f
        fun xOf(timeMs: Long) = centre + (timeMs - now) * pixelsPerMs
        val top = RULER.toPx()
        val height = VIDEO.toPx()
        val corner = CornerRadius(8.dp.toPx())
        val duration = edit.durationMs

        drawRuler(text, now, pixelsPerMs)

        if (!compact) {
            // Tracks as long as the video.
            val from = max(xOf(0), 0f)
            val to = min(if (duration > 0) xOf(duration) else size.width, size.width)
            Lane.entries.forEach { lane ->
                if (to > from) {
                    drawRoundRect(
                        Brand.Surface,
                        Offset(from, topOf(lane).toPx()),
                        Size(to - from, lane.height.toPx()),
                        CornerRadius(6.dp.toPx()),
                    )
                }
            }
            drawBlocks(text, edit, blocks, missing, beats, now, pixelsPerMs)
        }

        var start = 0L
        clips.forEach { clip ->
            val length = Timeline.length(clip)
            val left = xOf(start) + 1.dp.toPx()
            val right = xOf(start + length) - 1.dp.toPx()
            start += length
            if (right <= 0 || left >= size.width || right <= left) return@forEach

            // Only the part on screen is drawn, however long the clip is.
            val bounds = Rect(max(left, -corner.x), top, min(right, size.width + corner.x), top + height)
            val shape = Path().apply {
                addRoundRect(
                    RoundRect(
                        bounds,
                        topLeft = if (left >= bounds.left) corner else CornerRadius.Zero,
                        bottomLeft = if (left >= bounds.left) corner else CornerRadius.Zero,
                        topRight = if (right <= bounds.right) corner else CornerRadius.Zero,
                        bottomRight = if (right <= bounds.right) corner else CornerRadius.Zero,
                    ),
                )
            }
            clipPath(shape) {
                drawRect(Brand.SurfaceHigh, bounds.topLeft, bounds.size)
                if (clip.uri in missing) drawRect(Brand.Danger.copy(alpha = 0.35f), bounds.topLeft, bounds.size)
            }
        }

        forEachVisibleTile(clips, now, pixelsPerMs, size.width, height) { clip, timeMs, x, edges ->
            val bitmap = frames.cached(clip.uri, timeMs) ?: return@forEachVisibleTile
            clipRect(edges.start + 1.dp.toPx(), top, edges.endInclusive - 1.dp.toPx(), top + height) {
                drawCropped(bitmap, x, top, height)
            }
        }

        start = 0L
        clips.forEach { clip ->
            val length = Timeline.length(clip)
            val left = xOf(start)
            val right = xOf(start + length)
            start += length
            if (right <= 0 || left >= size.width) return@forEach
            val label = buildString {
                append(formatDuration(length))
                if (clip.speed != 1f) append("  ").append(formatSpeed(clip.speed))
                if (clip.uri in missing) append("  Missing")
            }
            val laid = text.measure(label, TextStyle(color = Color.White, fontSize = 10.sp), maxLines = 1)
            val at = Offset(max(left, 0f) + 6.dp.toPx(), top + height - laid.size.height - 5.dp.toPx())
            if (at.x + laid.size.width + 8.dp.toPx() < right) {
                drawRoundRect(
                    Color.Black.copy(alpha = 0.65f),
                    at - Offset(4.dp.toPx(), 1.dp.toPx()),
                    Size(laid.size.width + 8.dp.toPx(), laid.size.height + 2.dp.toPx()),
                    CornerRadius(4.dp.toPx()),
                )
                drawText(laid, topLeft = at)
            }
        }

        drawSelection(clips, selectedId, now, pixelsPerMs, top, height)
        if (!compact) {
            blocks.firstOrNull { it.id == selectedId }?.let {
                drawFrame(
                    left = xOf(it.fromMs),
                    right = xOf(it.toMs),
                    top = it.top.toPx(),
                    height = it.height.toPx(),
                    color = if (it.id == MUSIC_ID) Color.White else Brand.Blue,
                )
            }
        }

        // The playhead.
        drawRoundRect(
            Color.White,
            Offset(centre - 1.dp.toPx(), top - 6.dp.toPx()),
            Size(2.dp.toPx(), size.height - top + 6.dp.toPx()),
            CornerRadius(1.dp.toPx()),
        )
        drawCircle(Color.White, 4.dp.toPx(), Offset(centre, top - 6.dp.toPx()))
    }
}

/**
 * Calls [draw] for each filmstrip picture that is on screen. Pictures are tied to moments in the
 * original video, so trimming uncovers them instead of sliding them about.
 */
private inline fun forEachVisibleTile(
    clips: List<Clip>,
    positionMs: Long,
    pixelsPerMs: Float,
    width: Float,
    tile: Float,
    draw: (clip: Clip, timeMs: Long, x: Float, edges: ClosedFloatingPointRange<Float>) -> Unit,
) {
    if (width <= 0f || pixelsPerMs <= 0f) return
    var start = 0L
    for (clip in clips) {
        val length = Timeline.length(clip)
        val left = width / 2f + (start - positionMs) * pixelsPerMs
        val right = left + length * pixelsPerMs
        start += length
        if (right <= 0f || left >= width) continue
        // How much of the original video one square picture covers.
        val covers = (tile / pixelsPerMs).toDouble() * clip.speed
        val origin = left - (clip.trimStartMs / covers * tile).toFloat()
        val first = floor((max(left, 0f) - origin) / tile).toInt()
        val last = ceil((min(right, width) - origin) / tile).toInt() - 1
        for (index in first..last) {
            val middle = ((index + 0.5) * covers).toLong()
            // Rounded, so nearby zoom levels share pictures.
            val timeMs = (middle / 500 * 500).coerceIn(0, (clip.sourceDurationMs - 1).coerceAtLeast(0))
            draw(clip, timeMs, origin + index * tile, left..right)
        }
    }
}

private fun DrawScope.drawCropped(bitmap: Bitmap, x: Float, y: Float, side: Float) {
    val crop = min(bitmap.width, bitmap.height)
    drawImage(
        bitmap.asImageBitmap(),
        srcOffset = IntOffset((bitmap.width - crop) / 2, (bitmap.height - crop) / 2),
        srcSize = IntSize(crop, crop),
        dstOffset = IntOffset(x.roundToInt(), y.roundToInt()),
        dstSize = IntSize(ceil(side).toInt(), side.roundToInt()),
    )
}

private fun DrawScope.drawRuler(text: TextMeasurer, now: Long, pixelsPerMs: Float) {
    // The smallest step that leaves room between the labels.
    val step = listOf(500L, 1_000L, 2_000L, 5_000L, 10_000L, 15_000L, 30_000L, 60_000L, 120_000L, 300_000L)
        .firstOrNull { it * pixelsPerMs >= 64.dp.toPx() } ?: 600_000L
    val half = size.width / 2f / pixelsPerMs
    var time = max(0L, ((now - half).toLong() / step) * step)
    val style = TextStyle(color = Brand.Muted, fontSize = 10.sp)
    while (time <= now + half + step) {
        val x = size.width / 2f + (time - now) * pixelsPerMs
        val label = if (step < 1_000) formatPrecise(time) else formatDuration(time)
        val laid = text.measure(label, style, maxLines = 1)
        drawText(laid, topLeft = Offset(x - laid.size.width / 2f, 1.dp.toPx()))
        drawCircle(Brand.Line, 1.5.dp.toPx(), Offset(x + step * pixelsPerMs / 2f, 8.dp.toPx()))
        time += step
    }
}

private fun DrawScope.drawSelection(
    clips: List<Clip>,
    selectedId: String?,
    now: Long,
    pixelsPerMs: Float,
    top: Float,
    height: Float,
) {
    val index = clips.indexOfFirst { it.id == selectedId }
    if (index < 0) return
    val start = Timeline.startOf(clips, index)
    val left = size.width / 2f + (start - now) * pixelsPerMs
    drawFrame(left, left + Timeline.length(clips[index]) * pixelsPerMs, top, height, Brand.Blue)
}

/** The outline round the selected thing, with a handle at each end. */
private fun DrawScope.drawFrame(left: Float, right: Float, top: Float, height: Float, color: Color) {
    val handle = HANDLE.toPx()
    val line = 2.5.dp.toPx()
    // Kept near the screen, so very long clips do not draw very long lines.
    val from = max(left, -handle * 2)
    val to = min(right, size.width + handle * 2)
    if (to < from) return
    drawRect(color, Offset(from, top), Size(to - from, height), style = Stroke(line))
    listOf(left - handle to true, right to false).forEach { (x, isStart) ->
        if (x + handle < 0 || x > size.width) return@forEach
        drawRoundRect(color, Offset(x, top - line / 2), Size(handle, height + line), CornerRadius(6.dp.toPx()))
        val grip = if (isStart) x + handle * 0.55f else x + handle * 0.45f
        drawRoundRect(
            Brand.Black,
            Offset(grip - 1.5.dp.toPx(), top + height * 0.28f),
            Size(3.dp.toPx(), height * 0.44f),
            CornerRadius(2.dp.toPx()),
        )
    }
}

/** The texts and the song on their tracks, with the song's beats marked. */
private fun DrawScope.drawBlocks(
    measurer: TextMeasurer,
    edit: Edit,
    blocks: List<Block>,
    missing: Set<String>,
    beats: List<Long>,
    now: Long,
    pixelsPerMs: Float,
) {
    fun xOf(timeMs: Long) = size.width / 2f + (timeMs - now) * pixelsPerMs
    val corner = CornerRadius(6.dp.toPx())
    val words = edit.texts.associateBy { it.id }
    blocks.forEach { block ->
        val left = xOf(block.fromMs)
        val right = xOf(block.toMs) - 1.dp.toPx()
        if (right <= 0 || left >= size.width || right <= left) return@forEach
        val from = max(left, -corner.x)
        val to = min(right, size.width + corner.x)
        val top = block.top.toPx()
        val height = block.height.toPx()
        val song = edit.music.takeIf { block.id == MUSIC_ID }
        val label: String
        if (song != null) {
            val gone = song.uri in missing
            drawRoundRect(if (gone) Brand.Danger.copy(alpha = 0.45f) else SONG_COLOR, Offset(from, top), Size(to - from, height), corner)
            beats.forEach { beat ->
                val x = xOf(beat)
                if (x in from..to) {
                    drawLine(Brand.Blue, Offset(x, top + height * 0.58f), Offset(x, top + height - 2.dp.toPx()), 1.5.dp.toPx())
                }
            }
            // The part after the video ends is never heard.
            val end = xOf(edit.durationMs)
            if (to > end) {
                drawRect(Brand.Black.copy(alpha = 0.65f), Offset(max(end, from), top), Size(to - max(end, from), height))
            }
            label = if (gone) "Missing: ${song.title}" else song.title
        } else {
            val item = words[block.id] ?: return@forEach
            val color = if (item.kind == TextKind.CAPTION) CAPTION_COLOR else Brand.Purple
            drawRoundRect(color, Offset(from, top), Size(to - from, height), corner)
            label = item.text.replace('\n', ' ')
        }
        val at = max(left, 0f) + 5.dp.toPx()
        val room = (min(right, size.width) - at - 4.dp.toPx()).toInt()
        if (room > 12.dp.toPx() && label.isNotEmpty()) {
            val laid = measurer.measure(
                label,
                TextStyle(color = Color.White, fontSize = 10.sp),
                overflow = TextOverflow.Ellipsis,
                softWrap = false,
                maxLines = 1,
                constraints = Constraints(maxWidth = room),
            )
            // The song's name sits above its beats.
            val y = if (song != null) top + 1.dp.toPx() else top + (height - laid.size.height) / 2
            clipRect(from, top, to, top + height) { drawText(laid, topLeft = Offset(at, y)) }
        }
    }
}

/** One invisible box: its stretch of time, its strip of the timeline, and what it tells a screen reader. */
private data class Spotlight(
    val fromMs: Long,
    val toMs: Long,
    val top: Dp,
    val height: Dp,
    val modifier: Modifier,
    /** -1 for the start handle, 1 for the end handle, 0 for a thing itself. */
    val handle: Int = 0,
)

/**
 * Invisible boxes over the drawn clips, texts, song and handles. They give screen readers
 * something to find, and a way to select and split without gestures.
 */
@Composable
private fun Hotspots(
    edit: Edit,
    blocks: List<Block>,
    missing: Set<String>,
    selectedId: String?,
    position: () -> Long,
    zoom: () -> Float,
    onSelect: (String?) -> Unit,
    onSplit: () -> Unit,
) {
    fun thing(id: String, description: String) = Modifier.semantics {
        contentDescription = description
        selected = id == selectedId
        onClick("Select") {
            onSelect(id)
            true
        }
    }
    val spots = buildList {
        var start = 0L
        edit.clips.forEachIndexed { index, clip ->
            val length = Timeline.length(clip)
            val description = buildString {
                append("Clip ${index + 1} of ${edit.clips.size}, ")
                append(formatPrecise(length)).append(" long")
                if (clip.speed != 1f) append(", speed ${formatSpeed(clip.speed)}")
                if (clip.uri in missing) append(", video missing")
            }
            val split = Modifier.semantics {
                customActions = listOf(
                    CustomAccessibilityAction("Split at the playhead") {
                        onSplit()
                        true
                    },
                )
            }
            add(Spotlight(start, start + length, RULER, VIDEO, thing(clip.id, description).then(split)))
            start += length
        }
        val words = edit.texts.associateBy { it.id }
        blocks.forEach { block ->
            val item = words[block.id]
            val name = when {
                item == null -> "Music ${edit.music?.title.orEmpty()}"
                item.kind == TextKind.CAPTION -> "Caption ${item.text}"
                else -> "Title ${item.text}"
            }
            val gone = item == null && edit.music?.let { it.uri in missing } == true
            val description = "$name, from ${formatPrecise(block.fromMs)} to ${formatPrecise(block.toMs)}" +
                if (gone) ", song missing" else ""
            add(Spotlight(block.fromMs, block.toMs, block.top, block.height, thing(block.id, description)))
        }
        // Handles for the selected thing, after it so they are on top.
        val chosen = spotOf(edit, blocks, selectedId)
        if (chosen != null) {
            val startHandle = Modifier.semantics { contentDescription = "Trim start handle" }
            val endHandle = Modifier.semantics { contentDescription = "Trim end handle" }
            add(chosen.copy(modifier = startHandle, handle = -1))
            add(chosen.copy(modifier = endHandle, handle = 1))
        }
    }
    Layout(
        modifier = Modifier.fillMaxSize(),
        content = { spots.forEach { Box(it.modifier) } },
    ) { measurables, constraints ->
        val pixelsPerMs = zoom().dp.toPx() / 1000f
        val now = position()
        val width = constraints.maxWidth
        val handle = HANDLE.roundToPx()
        // Each box covers just the part that is on screen.
        val placed = measurables.mapIndexed { index, measurable ->
            val spot = spots[index]
            val left = (width / 2f + (spot.fromMs - now) * pixelsPerMs).roundToInt()
            val right = (width / 2f + (spot.toMs - now) * pixelsPerMs).roundToInt()
            val (from, to) = when (spot.handle) {
                -1 -> left - handle to left
                1 -> right to right + handle
                else -> left to right
            }.let { (a, b) -> a.coerceIn(0, width) to b.coerceIn(0, width) }
            val visible = abs(to - from)
            val tall = if (visible > 0) spot.height.roundToPx() else 0
            Triple(from, spot.top.roundToPx(), measurable.measure(Constraints.fixed(visible, tall)))
        }
        layout(width, constraints.maxHeight) {
            placed.forEach { (x, y, box) -> if (box.width > 0) box.place(x, y) }
        }
    }
}

/** Where the selected clip, text or song is, for placing its handles. */
private fun spotOf(edit: Edit, blocks: List<Block>, selectedId: String?): Spotlight? {
    val index = edit.clips.indexOfFirst { it.id == selectedId }
    if (index >= 0) {
        val start = Timeline.startOf(edit.clips, index)
        return Spotlight(start, start + Timeline.length(edit.clips[index]), RULER, VIDEO, Modifier)
    }
    val block = blocks.firstOrNull { it.id == selectedId } ?: return null
    return Spotlight(block.fromMs, block.toMs, block.top, block.height, Modifier)
}
