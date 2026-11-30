package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.drag
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import ke.co.primegramx.studio.timeline.Edge
import kotlin.math.abs

/** Something a finger can take hold of: a trim handle, or (with no [edge]) a whole text or song. */
internal data class Grab(val id: String, val edge: Edge?)

/** What the fingers can do on the timeline. Distances and places are in pixels. */
internal interface TimelineActions {
    /** A new finger arrived, which stops any glide still going. */
    fun touched()

    /** What can be taken hold of at [at], if anything. */
    fun grabAt(at: Offset): Grab?

    fun grabbed(grab: Grab)

    /** [moved] is the whole distance since the finger came down. */
    fun dragged(moved: Float)

    fun dropped()

    fun scrolled(by: Float)

    /** The finger left the timeline moving at [velocity] pixels a second. */
    fun released(velocity: Float)

    fun zoomed(factor: Float)

    fun tapped(at: Offset)

    fun longPressed(at: Offset)
}

private sealed interface Start {
    data object Tap : Start
    data object Zoom : Start
    data object Other : Start
    data class Scroll(val change: PointerInputChange) : Start
}

/**
 * One reader for every timeline gesture, so they never fight each other:
 * drag a handle to trim, drag the selected text or song to move it, drag anywhere else to scroll,
 * pinch to zoom, tap to select, press and hold to split.
 */
internal suspend fun PointerInputScope.timelineGestures(actions: TimelineActions) = awaitEachGesture {
    val down = awaitFirstDown(requireUnconsumed = true)
    actions.touched()

    val grab = actions.grabAt(down.position)
    if (grab != null) {
        if (grab.edge == null) {
            moveOrTap(down, grab, actions)
        } else {
            down.consume()
            actions.grabbed(grab)
            var moved = 0f
            try {
                drag(down.id) { change ->
                    moved += change.positionChange().x
                    change.consume()
                    actions.dragged(moved)
                }
            } finally {
                actions.dropped()
            }
        }
        return@awaitEachGesture
    }

    // Still, the press is a long press. Anything else shows itself before that time is up.
    val start = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
        var result: Start? = null
        while (result == null) {
            val event = awaitPointerEvent()
            val finger = event.changes.firstOrNull { it.id == down.id }
            result = when {
                event.changes.count { it.pressed } > 1 -> Start.Zoom
                finger == null || finger.isConsumed -> Start.Other
                !finger.pressed -> Start.Tap.also { finger.consume() }
                abs(finger.position.x - down.position.x) > viewConfiguration.touchSlop -> Start.Scroll(finger)
                abs(finger.position.y - down.position.y) > viewConfiguration.touchSlop -> Start.Other
                else -> null
            }
        }
        result
    }

    when (start) {
        null -> {
            actions.longPressed(down.position)
            consumeUntilLifted()
        }
        Start.Tap -> actions.tapped(down.position)
        Start.Zoom -> pinch(actions)
        Start.Other -> Unit
        is Start.Scroll -> scroll(down.id, down.position, start.change, actions)
    }
}

/** A finger on the selected text or song: sliding moves it, lifting straight away is still a tap. */
private suspend fun AwaitPointerEventScope.moveOrTap(
    down: PointerInputChange,
    grab: Grab,
    actions: TimelineActions,
) {
    var held = false
    try {
        while (true) {
            val event = awaitPointerEvent()
            if (!held && event.changes.count { it.pressed } > 1) return pinch(actions)
            val finger = event.changes.firstOrNull { it.id == down.id } ?: return
            if (!finger.pressed) {
                if (!held) actions.tapped(down.position)
                finger.consume()
                return
            }
            val across = finger.position.x - down.position.x
            if (!held) {
                if (abs(across) > viewConfiguration.touchSlop) {
                    held = true
                    actions.grabbed(grab)
                } else if (abs(finger.position.y - down.position.y) > viewConfiguration.touchSlop) {
                    return
                }
            }
            if (held) {
                actions.dragged(across)
                finger.consume()
            }
        }
    } finally {
        if (held) actions.dropped()
    }
}

private suspend fun AwaitPointerEventScope.scroll(
    id: PointerId,
    from: Offset,
    first: PointerInputChange,
    actions: TimelineActions,
) {
    val velocity = VelocityTracker()
    velocity.addPosition(first.uptimeMillis, first.position)
    actions.scrolled(first.position.x - from.x)
    first.consume()
    while (true) {
        val event = awaitPointerEvent()
        // A second finger turns the scroll into a pinch.
        if (event.changes.count { it.pressed } > 1) return pinch(actions)
        val finger = event.changes.firstOrNull { it.id == id } ?: return
        velocity.addPosition(finger.uptimeMillis, finger.position)
        if (!finger.pressed) break
        actions.scrolled(finger.positionChange().x)
        finger.consume()
    }
    actions.released(velocity.calculateVelocity().x)
}

private suspend fun AwaitPointerEventScope.pinch(actions: TimelineActions) {
    do {
        val event = awaitPointerEvent()
        val zoom = event.calculateZoom()
        if (zoom != 1f) actions.zoomed(zoom)
        event.changes.forEach { it.consume() }
    } while (event.changes.any { it.pressed })
    actions.released(0f)
}

private suspend fun AwaitPointerEventScope.consumeUntilLifted() {
    do {
        val event = awaitPointerEvent()
        event.changes.forEach { it.consume() }
    } while (event.changes.any { it.pressed })
}
