package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.timeline.Edge
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.ui.components.CopyIcon
import ke.co.primegramx.studio.ui.components.EndHereIcon
import ke.co.primegramx.studio.ui.components.SpeedIcon
import ke.co.primegramx.studio.ui.components.SplitIcon
import ke.co.primegramx.studio.ui.components.StartHereIcon
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatPrecise
import ke.co.primegramx.studio.util.formatSpeed
import kotlin.math.log2
import kotlin.math.pow
import kotlin.math.roundToInt

private val PRESETS = listOf(0.25f, 0.5f, 1f, 1.5f, 2f, 3f, 4f)

/** The row of tools under the timeline. Selecting a clip brings out the tools that act on it. */
@Composable
fun EditorTools(
    hasClips: Boolean,
    selected: String?,
    editor: EditorViewModel,
    onAdd: () -> Unit,
    onSpeed: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(Brand.Surface)
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 6.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (selected == null) Tool(Icons.Filled.Add, "Add", onClick = onAdd)
        Tool(SplitIcon, "Split", hasClips, onClick = editor::splitAtPlayhead)
        Tool(SpeedIcon, "Speed", hasClips, onClick = onSpeed)
        Tool(StartHereIcon, "Start here", hasClips) { editor.trimToPlayhead(Edge.START) }
        Tool(EndHereIcon, "End here", hasClips) { editor.trimToPlayhead(Edge.END) }
        if (selected != null) {
            Tool(Icons.Filled.Delete, "Delete", tint = Brand.Danger) { editor.delete(selected) }
            Tool(CopyIcon, "Duplicate") { editor.duplicate(selected) }
            Tool(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Earlier") { editor.move(selected, -1) }
            Tool(Icons.AutoMirrored.Filled.KeyboardArrowRight, "Later") { editor.move(selected, 1) }
        }
    }
}

@Composable
private fun Tool(
    icon: ImageVector,
    label: String,
    enabled: Boolean = true,
    tint: Color = Brand.Text,
    onClick: () -> Unit,
) {
    Column(
        Modifier
            .alpha(if (enabled) 1f else 0.4f)
            .pressable(shape = RoundedCornerShape(12.dp), onClick = { if (enabled) onClick() })
            .semantics(mergeDescendants = true) { if (!enabled) disabled() }
            .widthIn(min = 60.dp)
            .height(56.dp)
            .padding(horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
        Text(label, style = MaterialTheme.typography.labelSmall, color = tint, maxLines = 1)
    }
}

/** How fast the selected clip plays. The slider doubles the speed in equal steps. */
@Composable
fun SpeedPanel(clip: Clip, onSpeed: (Float) -> Unit, onDone: () -> Unit) {
    var level by remember(clip.id, clip.speed) { mutableFloatStateOf(log2(clip.speed)) }
    val shown = speedAt(level)
    val length = Timeline.length(clip.copy(speed = shown))

    Column(Modifier.fillMaxWidth().background(Brand.Surface).padding(horizontal = 16.dp, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Speed ${formatSpeed(shown)}, clip lasts ${formatPrecise(length)}",
                style = MaterialTheme.typography.labelLarge,
                color = Brand.Text,
                modifier = Modifier.weight(1f),
            )
            Text(
                "Done",
                style = MaterialTheme.typography.labelLarge,
                color = Brand.Blue,
                modifier = Modifier
                    .pressable(shape = RoundedCornerShape(10.dp), onClick = onDone)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }
        Slider(
            value = level,
            onValueChange = { level = it },
            // Read when the finger lifts, so the very last movement counts.
            onValueChangeFinished = { onSpeed(speedAt(level)) },
            valueRange = log2(Timeline.MIN_SPEED)..log2(Timeline.MAX_SPEED),
            colors = SliderDefaults.colors(
                thumbColor = Color.White,
                activeTrackColor = Brand.Purple,
                inactiveTrackColor = Brand.Line,
            ),
            modifier = Modifier.semantics { contentDescription = "Speed slider" },
        )
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            PRESETS.forEach { speed ->
                val on = speed == clip.speed
                Text(
                    formatSpeed(speed),
                    style = MaterialTheme.typography.labelLarge,
                    color = Color.White,
                    modifier = Modifier
                        .pressable(shape = RoundedCornerShape(10.dp), onClick = { onSpeed(speed) })
                        .background(if (on) Brand.Purple else Brand.SurfaceHigh)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                )
            }
        }
    }
}

/** Moves in steps of 0.05, which also lets the slider land exactly on 1x. */
private fun speedAt(level: Float): Float = (2f.pow(level) * 20).roundToInt() / 20f
