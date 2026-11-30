package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.render.TextPainter
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.ui.theme.Brand

/**
 * The words on top of the preview, and the fingers on them: tap a text to select it, tap it again
 * to change it, drag it to move it, pinch to resize the selected one. A tap anywhere else is
 * passed on as [onTap] with no text.
 */
@Composable
fun TextOverlay(
    texts: List<TextItem>,
    selectedId: String?,
    position: () -> Long,
    playing: Boolean,
    onTap: (String?) -> Unit,
    onGrab: (String) -> Unit,
    onMove: (id: String, dx: Float, dy: Float, zoom: Float) -> Unit,
    onDrop: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val painter = remember { TextPainter() }
    val latestTexts by rememberUpdatedState(texts)
    val latestSelected by rememberUpdatedState(selectedId)
    val latestPosition by rememberUpdatedState(position)
    val tap by rememberUpdatedState(onTap)
    val grab by rememberUpdatedState(onGrab)
    val move by rememberUpdatedState(onMove)
    val drop by rememberUpdatedState(onDrop)
    // Changes only when different words come on screen, not on every frame.
    val showing by remember {
        derivedStateOf { Layers.visible(latestTexts, latestPosition()).joinToString(", ") { it.text } }
    }

    Canvas(
        modifier
            .semantics {
                contentDescription = if (showing.isBlank()) "Preview" else "Preview, showing $showing"
                onClick("Play or pause") {
                    tap(null)
                    true
                }
            }
            .pointerInput(painter) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    val slack = 12.dp.toPx()
                    val hit = Layers.visible(latestTexts, latestPosition()).lastOrNull {
                        val box = painter.bounds(it, size.width, size.height)
                        down.position.x >= box.left - slack && down.position.x <= box.right + slack &&
                            down.position.y >= box.top - slack && down.position.y <= box.bottom + slack
                    }?.id
                    var held: String? = null
                    var wandered = false
                    try {
                        while (true) {
                            val event = awaitPointerEvent()
                            val fingers = event.changes.filter { it.pressed }
                            if (fingers.isEmpty()) break
                            val first = fingers.firstOrNull { it.id == down.id }
                            if (first != null && (first.position - down.position).getDistance() > viewConfiguration.touchSlop) {
                                wandered = true
                            }
                            if (fingers.size > 1) {
                                wandered = true
                                val target = held ?: latestSelected?.takeIf { id -> latestTexts.any { it.id == id } } ?: hit
                                if (target != null) {
                                    if (held == null) {
                                        held = target
                                        grab(target)
                                    }
                                    val zoom = event.calculateZoom()
                                    if (zoom != 1f) move(target, 0f, 0f, zoom)
                                    event.changes.forEach { it.consume() }
                                }
                            } else if (first != null && wandered && hit != null && (held == null || held == hit)) {
                                // The first step includes the distance travelled before it counted as a drag.
                                val step = if (held == null) first.position - down.position else first.positionChange()
                                if (held == null) {
                                    held = hit
                                    grab(hit)
                                }
                                move(hit, step.x / size.width, step.y / size.height, 1f)
                                first.consume()
                            }
                        }
                    } finally {
                        if (held != null) drop()
                    }
                    if (!wandered) tap(hit)
                }
            },
    ) {
        val now = position()
        val width = size.width.toInt()
        val height = size.height.toInt()
        val visible = Layers.visible(texts, now)
        drawIntoCanvas { canvas ->
            visible.forEach {
                painter.draw(canvas.nativeCanvas, it, width, height, if (playing) now - it.startMs else null)
            }
        }
        val chosen = visible.firstOrNull { it.id == selectedId && it.text.isNotBlank() }
        if (chosen != null && !playing) {
            val box = painter.bounds(chosen, width, height)
            drawRect(
                Brand.Blue,
                Offset(box.left, box.top),
                Size(box.width(), box.height()),
                style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx()))),
            )
        }
    }
}
