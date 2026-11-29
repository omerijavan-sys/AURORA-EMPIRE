package ke.co.primegramx.launcher.home

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.GestureKind
import kotlin.math.abs

private val SwipeDistance = 64.dp

/**
 * Swipes, pinch, double tap and long press on the home screen.
 * The callbacks are captured once, so they must stay valid for the life of the screen.
 */
fun Modifier.homeGestures(
    onGesture: (GestureKind) -> Unit,
    onLongPress: () -> Unit,
): Modifier = this
    .pointerInput(Unit) { detectSwipeAndPinch(onGesture) }
    .pointerInput(Unit) {
        detectTapGestures(
            onDoubleTap = { onGesture(GestureKind.DoubleTap) },
            onLongPress = { onLongPress() },
        )
    }

/**
 * One finger swipes in four directions, two fingers pinch. It gives way as soon as something
 * on the screen (a dragged icon, the widget pager, a list) takes the movement for itself.
 */
private suspend fun PointerInputScope.detectSwipeAndPinch(onGesture: (GestureKind) -> Unit) = awaitEachGesture {
    awaitFirstDown(requireUnconsumed = false)
    var travelled = Offset.Zero
    var zoom = 1f
    var twoFingers = false
    var fired = false
    while (true) {
        val event = awaitPointerEvent()
        val pressed = event.changes.filter { it.pressed }
        if (pressed.isEmpty() || event.changes.any { it.isConsumed }) break

        if (pressed.size > 1) {
            twoFingers = true
            zoom *= event.calculateZoom()
            event.changes.forEach { it.consume() }
            if (!fired && (zoom < 0.75f || zoom > 1.35f)) {
                fired = true
                onGesture(GestureKind.Pinch)
            }
        } else if (!twoFingers) {
            val change = pressed.first()
            travelled += change.positionChange()
            // Waits well past the usual slop, so a slightly slanted swipe still turns the widget pages.
            if (travelled.getDistance() > viewConfiguration.touchSlop * 2.5f) change.consume()
            if (!fired && travelled.getDistance() >= SwipeDistance.toPx()) {
                fired = true
                val horizontal = abs(travelled.x) > abs(travelled.y)
                onGesture(
                    when {
                        horizontal && travelled.x < 0 -> GestureKind.SwipeLeft
                        horizontal -> GestureKind.SwipeRight
                        travelled.y < 0 -> GestureKind.SwipeUp
                        else -> GestureKind.SwipeDown
                    },
                )
            }
        }
    }
}

/** What one icon reacts to. */
class IconGestureHandler(
    val onTap: () -> Unit,
    val onLongPress: () -> Unit,
    /** Movement since the long press started. */
    val onDrag: (total: Offset) -> Unit = {},
    val onRelease: () -> Unit,
    val onCancel: () -> Unit = {},
)

/**
 * Tap, or long press followed by an optional drag, in a single detector.
 * The first touch is consumed so it never counts as a tap or long press on the home screen.
 * A swipe that starts on an icon still reaches [homeGestures], which cancels the icon's gesture.
 */
suspend fun PointerInputScope.detectIconGestures(handler: () -> IconGestureHandler) = awaitEachGesture {
    val down = awaitFirstDown()
    down.consume()

    var up: PointerInputChange? = null
    val endedBeforeLongPress = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
        up = waitForUpOrCancellation()
        true
    } == true

    if (endedBeforeLongPress) {
        up?.let {
            it.consume()
            handler().onTap()
        }
        return@awaitEachGesture
    }

    handler().onLongPress()
    var released = false
    try {
        var total = Offset.Zero
        val lifted = drag(down.id) { change ->
            total += change.positionChange()
            change.consume()
            handler().onDrag(total)
        }
        if (lifted) {
            currentEvent.changes.forEach { it.consume() }
            released = true
            handler().onRelease()
        }
    } finally {
        if (!released) handler().onCancel()
    }
}

/** The same actions for screen readers, which don't use the raw touch detector. */
fun Modifier.iconSemantics(onOpen: () -> Unit, onOptions: () -> Unit): Modifier =
    semantics(mergeDescendants = true) {
        role = Role.Button
        onClick(label = "Open") {
            onOpen()
            true
        }
        onLongClick(label = "Show options") {
            onOptions()
            true
        }
    }
