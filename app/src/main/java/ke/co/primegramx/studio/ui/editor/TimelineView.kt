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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration
import ke.co.primegramx.studio.util.formatPrecise
import ke.co.primegramx.studio.util.formatSpeed
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

private val RULER = 22.dp
private val VIDEO = 60.dp
private val LANE = 22.dp
private val GAP = 4.dp
private val HANDLE = 16.dp

/** The tracks below the video. They are filled in by later steps. */
private val LANES = listOf("Text", "Music", "Effects", "Stickers")

fun timelineHeight(compact: Boolean): Dp =
    RULER + VIDEO + GAP + if (compact) 0.dp else (LANE + GAP) * LANES.size

/** One frame of one clip's filmstrip: where it sits in the original video. */
private data class Tile(val uri: String, val timeMs: Long)

/**
 * The playhead stays in the middle and the tracks slide under it.
 * [position] is read only while laying out and drawing, so playback never rebuilds the screen.
 */
@Composable
fun TimelineView(
    clips: List<Clip>,
    missing: Set<String>,
    selectedId: String?,
    position: () -> Long,
    zoom: () -> Float,
    frames: FrameStrip,
    compact: Boolean,
    onScrub: (Long) -> Unit,
    onScrubEnd: () -> Unit,
    onZoom: (Float) -> Unit,
    onSelect: (String?) -> Unit,
    onSplit: (Long) -> Boolean,
    onTrimStart: (String, Edge) -> Unit,
    onTrim: (Float) -> Unit,
    onTrimEnd: () -> Unit,
    onAdd: () -> Unit,
    onLane: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val latestClips by rememberUpdatedState(clips)
    val latestSelected by rememberUpdatedState(selectedId)

    BoxWithConstraints(modifier.fillMaxWidth().height(timelineHeight(compact)).clipToBounds()) {
        val width = constraints.maxWidth.toFloat()
        val centre = width / 2f

        fun pixelsPerMs() = with(density) { zoom().dp.toPx() } / 1000f
        fun xOf(timeMs: Long) = centre + (timeMs - position()) * pixelsPerMs()
        fun timeAt(x: Float) = position() + ((x - centre) / pixelsPerMs()).roundToLong()

        val videoTop = with(density) { RULER.toPx() }
        val videoBottom = with(density) { (RULER + VIDEO).toPx() }
        val handleWidth = with(density) { HANDLE.toPx() }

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

                override fun handleAt(at: Offset): Pair<String, Edge>? {
                    val id = latestSelected ?: return null
                    if (at.y < videoTop - handleWidth / 2 || at.y > videoBottom + handleWidth / 2) return null
                    val index = latestClips.indexOfFirst { it.id == id }
                    if (index < 0) return null
                    val start = Timeline.startOf(latestClips, index)
                    val left = xOf(start)
                    val right = xOf(start + Timeline.length(latestClips[index]))
                    // The handles sit just outside the clip, with room for a fingertip around them.
                    val middle = (left + right) / 2
                    val onLeft = at.x >= left - handleWidth * 2 && at.x <= min(left + handleWidth / 2, middle)
                    val onRight = at.x <= right + handleWidth * 2 && at.x >= max(right - handleWidth / 2, middle)
                    return when {
                        onLeft -> id to Edge.START
                        onRight -> id to Edge.END
                        else -> null
                    }
                }

                var trimScale = 1f

                override fun trimStarted(clipId: String, edge: Edge) {
                    trimScale = pixelsPerMs()
                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    onTrimStart(clipId, edge)
                }

                override fun trimmed(moved: Float) = onTrim(moved / trimScale)

                override fun trimEnded() = onTrimEnd()

                override fun scrolled(by: Float) {
                    if (!scrolling) {
                        scrolling = true
                        exact = position().toDouble()
                    }
                    val end = Timeline.duration(latestClips).toDouble()
                    exact = (exact - by / pixelsPerMs()).coerceIn(0.0, end)
                    onScrub(exact.roundToLong())
                }

                override fun released(velocity: Float) {
                    if (!scrolling) return
                    val end = Timeline.duration(latestClips).toFloat()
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
                    if (at.y in videoTop..videoBottom) {
                        val time = timeAt(at.x)
                        val hit = if (time >= 0 && time < Timeline.duration(latestClips)) {
                            Timeline.locate(latestClips, time)?.let { latestClips[it.index].id }
                        } else {
                            null
                        }
                        onSelect(hit.takeIf { it != latestSelected })
                    } else if (at.y > videoBottom && !compact) {
                        val lane = ((at.y - videoBottom) / with(density) { (LANE + GAP).toPx() }).toInt()
                        LANES.getOrNull(lane)?.let(onLane)
                    } else {
                        onSelect(null)
                    }
                }

                override fun longPressed(at: Offset) {
                    if (at.y !in videoTop..videoBottom) return
                    val time = timeAt(at.x)
                    if (time <= 0 || time >= Timeline.duration(latestClips)) return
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
            TrackCanvas(clips, missing, selectedId, position, zoom, frames, compact)

            ClipSemantics(
                clips = clips,
                missing = missing,
                selectedId = selectedId,
                position = position,
                zoom = zoom,
                onSelect = onSelect,
                onSplit = { onSplit(position()) },
            )

            if (!compact) {
                LANES.forEachIndexed { index, name ->
                    Text(
                        name,
                        style = MaterialTheme.typography.labelSmall,
                        color = Brand.Muted,
                        modifier = Modifier
                            .offset(y = RULER + VIDEO + GAP + (LANE + GAP) * index)
                            .padding(start = 6.dp)
                            .height(LANE)
                            .background(Brand.Black.copy(alpha = 0.85f), RoundedCornerShape(6.dp))
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }
        }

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

@Composable
private fun TrackCanvas(
    clips: List<Clip>,
    missing: Set<String>,
    selectedId: String?,
    position: () -> Long,
    zoom: () -> Float,
    frames: FrameStrip,
    compact: Boolean,
) {
    val density = LocalDensity.current
    val text = rememberTextMeasurer()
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
        val duration = Timeline.duration(clips)

        drawRuler(text, now, pixelsPerMs)

        if (!compact) {
            // Empty lanes as long as the video, ready for what later steps put in them.
            val from = max(xOf(0), 0f)
            val to = min(if (duration > 0) xOf(duration) else size.width, size.width)
            repeat(LANES.size) { lane ->
                val y = top + height + GAP.toPx() + (LANE + GAP).toPx() * lane
                if (to > from) {
                    drawRoundRect(Brand.Surface, Offset(from, y), Size(to - from, LANE.toPx()), CornerRadius(6.dp.toPx()))
                }
            }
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
    val right = left + Timeline.length(clips[index]) * pixelsPerMs
    val handle = HANDLE.toPx()
    val line = 2.5.dp.toPx()
    // Kept near the screen, so very long clips do not draw very long lines.
    val from = max(left, -handle * 2)
    val to = min(right, size.width + handle * 2)
    if (to < from) return
    drawRect(Brand.Blue, Offset(from, top), Size(to - from, height), style = Stroke(line))
    listOf(left - handle to true, right to false).forEach { (x, isStart) ->
        if (x + handle < 0 || x > size.width) return@forEach
        drawRoundRect(Brand.Blue, Offset(x, top - line / 2), Size(handle, height + line), CornerRadius(6.dp.toPx()))
        val grip = if (isStart) x + handle * 0.55f else x + handle * 0.45f
        drawRoundRect(
            Brand.Black,
            Offset(grip - 1.5.dp.toPx(), top + height * 0.32f),
            Size(3.dp.toPx(), height * 0.36f),
            CornerRadius(2.dp.toPx()),
        )
    }
}

/**
 * Invisible boxes over the drawn clips and handles. They give screen readers something to find,
 * and a way to select and split without gestures.
 */
@Composable
private fun ClipSemantics(
    clips: List<Clip>,
    missing: Set<String>,
    selectedId: String?,
    position: () -> Long,
    zoom: () -> Float,
    onSelect: (String?) -> Unit,
    onSplit: () -> Unit,
) {
    val selectedIndex = clips.indexOfFirst { it.id == selectedId }
    Layout(
        modifier = Modifier.fillMaxSize(),
        content = {
            clips.forEachIndexed { index, clip ->
                val description = buildString {
                    append("Clip ${index + 1} of ${clips.size}, ")
                    append(formatPrecise(Timeline.length(clip))).append(" long")
                    if (clip.speed != 1f) append(", speed ${formatSpeed(clip.speed)}")
                    if (clip.uri in missing) append(", video missing")
                }
                Box(
                    Modifier.semantics {
                        contentDescription = description
                        selected = clip.id == selectedId
                        onClick("Select") {
                            onSelect(clip.id)
                            true
                        }
                        customActions = listOf(
                            CustomAccessibilityAction("Split at the playhead") {
                                onSplit()
                                true
                            },
                        )
                    },
                )
            }
            if (selectedIndex >= 0) {
                Box(Modifier.semantics { contentDescription = "Trim start handle" })
                Box(Modifier.semantics { contentDescription = "Trim end handle" })
            }
        },
    ) { measurables, constraints ->
        val pixelsPerMs = zoom().dp.toPx() / 1000f
        val now = position()
        val width = constraints.maxWidth
        val height = VIDEO.roundToPx()
        val top = RULER.roundToPx()
        val handle = HANDLE.roundToPx()
        val spans = buildList<Pair<Int, Int>> {
            var start = 0L
            clips.forEach { clip ->
                val left = width / 2f + (start - now) * pixelsPerMs
                start += Timeline.length(clip)
                val right = width / 2f + (start - now) * pixelsPerMs
                add(left.roundToInt() to right.roundToInt())
            }
            if (selectedIndex >= 0) {
                val (left, right) = this[selectedIndex]
                add(left - handle to left)
                add(right to right + handle)
            }
        }
        // Each box covers just the part that is on screen.
        val placed = measurables.mapIndexed { index, measurable ->
            val (left, right) = spans[index]
            val from = left.coerceIn(0, width)
            val to = right.coerceIn(0, width)
            val visible = abs(to - from)
            from to measurable.measure(Constraints.fixed(visible, if (visible > 0) height else 0))
        }
        layout(width, constraints.maxHeight) {
            placed.forEach { (x, box) -> if (box.width > 0) box.place(x, top) }
        }
    }
}
