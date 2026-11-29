package ke.co.primegramx.launcher.home

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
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
import kotlin.math.abs

private val SwipeDistance = 72.dp

/**
 * Swipe up, swipe down and double tap on the home screen.
 * The callbacks are captured once, so they must stay valid for the life of the screen.
 */
fun Modifier.homeGestures(
    onSwipeUp: () -> Unit,
    onSwipeDown: () -> Unit,
    onDoubleTap: () -> Unit,
): Modifier = this
    .pointerInput(Unit) {
        val threshold = SwipeDistance.toPx()
        var travelled = 0f
        var fired = false
        detectVerticalDragGestures(
            onDragStart = {
                travelled = 0f
                fired = false
            },
            onVerticalDrag = { change, amount ->
                change.consume()
                travelled += amount
                if (!fired && abs(travelled) >= threshold) {
                    fired = true
                    if (travelled < 0) onSwipeUp() else onSwipeDown()
                }
            },
        )
    }
    .pointerInput(Unit) { detectTapGestures(onDoubleTap = { onDoubleTap() }) }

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
 * The first touch is consumed so it never counts towards a home screen double tap.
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
