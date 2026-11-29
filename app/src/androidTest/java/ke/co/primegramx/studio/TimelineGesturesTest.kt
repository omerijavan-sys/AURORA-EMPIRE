package ke.co.primegramx.studio

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pinch
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.ui.editor.TimelineView
import ke.co.primegramx.studio.ui.theme.StudioTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Fingers on the real timeline, with two pretend clips of four seconds each. */
@RunWith(AndroidJUnit4::class)
class TimelineGesturesTest {
    @get:Rule
    val rule = createComposeRule()

    private val clips = listOf("a", "b").map {
        Clip(it, 1, 0, "content://nowhere/$it", 10_000, 1_000, 5_000)
    }

    private var position by mutableLongStateOf(2_000L)
    private var zoom by mutableFloatStateOf(50f)
    private var selected by mutableStateOf<String?>(null)
    private val splits = mutableListOf<Long>()
    private val trims = mutableListOf<String>()
    private var trimmed = 0f
    private var scrubEnds = 0

    private fun show() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        rule.setContent {
            StudioTheme {
                TimelineView(
                    clips = clips,
                    missing = emptySet(),
                    selectedId = selected,
                    position = { position },
                    zoom = { zoom },
                    frames = FrameStrip(context),
                    compact = false,
                    onScrub = { position = it },
                    onScrubEnd = { scrubEnds++ },
                    onZoom = { zoom *= it },
                    onSelect = { selected = it },
                    onSplit = {
                        splits += it
                        true
                    },
                    onTrimStart = { id: String, edge: Edge -> trims += "$id $edge" },
                    onTrim = { trimmed = it },
                    onTrimEnd = { trims += "end" },
                    onAdd = {},
                    onLane = {},
                )
            }
        }
    }

    /** The point [ms] after the playhead, halfway down the video track. */
    private fun TouchInjectionScope.at(ms: Long) = Offset(centerX + ms * zoom.dp.toPx() / 1000f, 52.dp.toPx())

    private fun touch(block: TouchInjectionScope.() -> Unit) {
        rule.onNodeWithTag("timeline").performTouchInput(block)
        rule.waitForIdle()
    }

    @Test
    fun tapSelectsAndTapAgainDeselects() {
        show()
        // Clip "b" starts two seconds after the playhead. Further right is the add button.
        touch {
            down(at(2_500))
            up()
        }
        assertEquals("b", selected)
        touch {
            advanceEventTime(1_000)
            down(at(2_500))
            up()
        }
        assertNull(selected)
    }

    @Test
    fun pressAndHoldSplitsWhereTheFingerIs() {
        show()
        touch { longClick(at(1_000)) }
        assertEquals(1, splits.size)
        assertTrue("split at ${splits[0]}", splits[0] in 2_950L..3_050L)
        assertNull(selected)
    }

    @Test
    fun draggingScrollsAndSettles() {
        show()
        touch {
            down(at(1_000))
            repeat(10) { moveBy(Offset(-20.dp.toPx(), 0f), delayMillis = 40) }
            advanceEventTime(300)
            up()
        }
        // 200dp at 50dp a second is four seconds, less the slack before a drag starts.
        assertTrue("position $position", position in 5_400L..7_000L)
        assertEquals(1, scrubEnds)
        assertTrue(splits.isEmpty())
    }

    @Test
    fun pinchingZooms() {
        show()
        touch {
            pinch(
                start0 = Offset(centerX - 40.dp.toPx(), 52.dp.toPx()),
                end0 = Offset(centerX - 140.dp.toPx(), 52.dp.toPx()),
                start1 = Offset(centerX + 40.dp.toPx(), 52.dp.toPx()),
                end1 = Offset(centerX + 140.dp.toPx(), 52.dp.toPx()),
            )
        }
        assertTrue("zoom $zoom", zoom > 90f)
        assertEquals(2_000L, position)
        assertTrue(splits.isEmpty())
    }

    @Test
    fun draggingTheRightHandleTrimsTheEnd() {
        selected = "a"
        show()
        // Clip "a" ends two seconds after the playhead; its handle sits just beyond.
        touch {
            down(at(2_000) + Offset(8.dp.toPx(), 0f))
            repeat(5) { moveBy(Offset(-10.dp.toPx(), 0f), delayMillis = 40) }
            up()
        }
        assertEquals(listOf("a END", "end"), trims)
        assertTrue("moved $trimmed", trimmed in -1_050f..-950f)
        assertEquals(2_000L, position)
    }

    @Test
    fun draggingTheLeftHandleTrimsTheStart() {
        selected = "a"
        show()
        touch {
            down(at(-2_000) - Offset(8.dp.toPx(), 0f))
            repeat(5) { moveBy(Offset(10.dp.toPx(), 0f), delayMillis = 40) }
            up()
        }
        assertEquals(listOf("a START", "end"), trims)
        assertTrue("moved $trimmed", trimmed in 950f..1_050f)
    }
}
