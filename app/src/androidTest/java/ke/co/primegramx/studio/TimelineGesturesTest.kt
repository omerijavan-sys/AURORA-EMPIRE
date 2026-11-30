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
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Edit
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

    /** One title from the playhead onwards, and a song under the whole video. */
    private val edit = Edit(
        clips = clips,
        texts = listOf(TextItem("title", 1, TextKind.TITLE, "Hello", 2_000, 4_000)),
        music = Music(1, "content://nowhere/song", "Song", 20_000, 0, 8_000),
    )

    private var position by mutableLongStateOf(2_000L)
    private var zoom by mutableFloatStateOf(50f)
    private var selected by mutableStateOf<String?>(null)
    private val splits = mutableListOf<Long>()
    private val grabs = mutableListOf<String>()
    private val lanes = mutableListOf<String>()
    private var dragged = 0f
    private var scrubEnds = 0

    private fun show() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        rule.setContent {
            StudioTheme {
                TimelineView(
                    edit = edit,
                    missing = emptySet(),
                    selectedId = selected,
                    beats = listOf(500, 1_000, 1_500),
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
                    onGrab = { id: String, edge: Edge? -> grabs += "$id $edge" },
                    onDrag = { dragged = it },
                    onDrop = { grabs += "drop" },
                    onAdd = {},
                    onLane = { lanes += it },
                )
            }
        }
    }

    /** The point [ms] after the playhead, halfway down the video track. */
    private fun TouchInjectionScope.at(ms: Long) = Offset(centerX + ms * zoom.dp.toPx() / 1000f, 52.dp.toPx())

    /** The text track starts 86dp down and the music track 126dp down. */
    private fun TouchInjectionScope.onTrack(ms: Long, down: Int) = Offset(at(ms).x, down.dp.toPx())

    private fun tap(where: TouchInjectionScope.() -> Offset) = touch {
        advanceEventTime(1_000)
        down(where())
        up()
    }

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
        assertEquals(listOf("a END", "drop"), grabs)
        assertTrue("moved $dragged", dragged in -1_050f..-950f)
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
        assertEquals(listOf("a START", "drop"), grabs)
        assertTrue("moved $dragged", dragged in 950f..1_050f)
    }

    @Test
    fun tappingATrackSelectsWhatIsOnIt() {
        show()
        tap { onTrack(1_000, 104) }
        assertEquals("title", selected)
        tap { onTrack(1_000, 140) }
        assertEquals("music", selected)
        tap { onTrack(1_000, 140) }
        assertNull(selected)
        assertTrue(lanes.isEmpty())
        // Effects are not made yet, so their track only says so.
        tap { onTrack(1_000, 170) }
        assertEquals(listOf("Effects"), lanes)
    }

    @Test
    fun draggingTheSelectedTextMovesIt() {
        selected = "title"
        show()
        touch {
            down(onTrack(1_000, 104))
            repeat(5) { moveBy(Offset(10.dp.toPx(), 0f), delayMillis = 40) }
            up()
        }
        assertEquals(listOf("title null", "drop"), grabs)
        assertTrue("moved $dragged", dragged in 950f..1_050f)
        assertEquals(2_000L, position)
        assertEquals("title", selected)
    }

    @Test
    fun draggingATextHandleTrimsIt() {
        selected = "title"
        show()
        // The title ends two seconds after the playhead.
        touch {
            down(onTrack(2_000, 104) + Offset(8.dp.toPx(), 0f))
            repeat(5) { moveBy(Offset(-10.dp.toPx(), 0f), delayMillis = 40) }
            up()
        }
        assertEquals(listOf("title END", "drop"), grabs)
        assertTrue("moved $dragged", dragged in -1_050f..-950f)
    }

    @Test
    fun anUnselectedTextScrollsLikeEmptySpace() {
        show()
        touch {
            down(onTrack(1_000, 104))
            repeat(10) { moveBy(Offset(-20.dp.toPx(), 0f), delayMillis = 40) }
            advanceEventTime(300)
            up()
        }
        assertTrue(grabs.isEmpty())
        assertTrue("position $position", position > 5_000L)
    }
}
