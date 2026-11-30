package ke.co.primegramx.studio.ui.editor

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.export.ExportState
import ke.co.primegramx.studio.export.Gallery
import ke.co.primegramx.studio.timeline.ExportQuality
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration

private const val PRIMEGRAM_SITE = "https://primegramx.co.ke/"

/**
 * Making the finished video, from choosing how sharp it is to sending it on.
 * [state] is [ExportState.Idle] while the user is still choosing.
 */
@Composable
fun ExportDialog(
    state: ExportState,
    aspect: AspectRatio,
    durationMs: Long,
    onStart: (ExportQuality) -> Unit,
    onStop: () -> Unit,
    onAgain: () -> Unit,
    /** False when no Primegram X on this phone can take the video. */
    onPost: (Uri) -> Boolean,
    onShare: (Uri) -> Unit,
    onClose: () -> Unit,
) {
    val working = state is ExportState.Working
    Dialog(
        onDismissRequest = onClose,
        // Nothing but "Stop" ends an export, so a stray tap can't waste the work.
        properties = DialogProperties(dismissOnBackPress = !working, dismissOnClickOutside = state == ExportState.Idle),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(20.dp))
                .background(Brand.Surface)
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            when (state) {
                ExportState.Idle -> Choosing(aspect, durationMs, onStart, onClose)
                is ExportState.Working -> Working(state.percent, onStop)
                is ExportState.Saved -> Saved(state.video, onPost, onShare, onClose)
                is ExportState.Failed -> {
                    Title("The video couldn't be made")
                    Words(state.reason)
                    StudioButton("Try again", onClick = onAgain, modifier = Modifier.fillMaxWidth())
                    TextAction("Close", onClose)
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.Choosing(aspect: AspectRatio, durationMs: Long, onStart: (ExportQuality) -> Unit, onClose: () -> Unit) {
    var quality by rememberSaveable { mutableStateOf(ExportQuality.FULL) }
    Title("Export video")
    Words("${formatDuration(durationMs)} long, ${aspect.label}. It is saved on your phone.")
    Choices(ExportQuality.entries, quality, { it.label }) { quality = it }
    StudioButton("Export video", onClick = { onStart(quality) }, modifier = Modifier.fillMaxWidth())
    TextAction("Cancel", onClose)
}

@Composable
private fun ColumnScope.Working(percent: Int, onStop: () -> Unit) {
    Title("Making your video")
    LinearProgressIndicator(
        progress = { percent / 100f },
        color = Brand.Blue,
        trackColor = Brand.SurfaceHigh,
        modifier = Modifier.fillMaxWidth(),
    )
    Text("$percent%", style = MaterialTheme.typography.labelLarge, color = Brand.Text)
    Words("Keep Aurora Studio open until it finishes.")
    TextAction("Stop", onStop)
}

@Composable
private fun ColumnScope.Saved(video: Uri, onPost: (Uri) -> Boolean, onShare: (Uri) -> Unit, onClose: () -> Unit) {
    var cannotPost by remember(video) { mutableStateOf(false) }
    val links = LocalUriHandler.current
    Title("Video saved")
    Words("It is in your gallery, in ${Gallery.FOLDER}.")
    StudioButton(
        "Post on Primegram",
        onClick = { cannotPost = !onPost(video) },
        modifier = Modifier.fillMaxWidth(),
    )
    if (cannotPost) {
        Text(
            "Primegram X on this phone can't take a video yet. Get the newest Primegram X, or use Share.",
            style = MaterialTheme.typography.bodyMedium,
            color = Brand.Text,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        TextAction("Get Primegram X") { runCatching { links.openUri(PRIMEGRAM_SITE) } }
    }
    StudioButton("Share", onClick = { onShare(video) }, quiet = true, modifier = Modifier.fillMaxWidth())
    TextAction("Done", onClose)
}

@Composable
private fun Title(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.titleLarge,
        color = Brand.Text,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
private fun Words(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = Brand.Muted)
}

@Composable
private fun ColumnScope.TextAction(text: String, onClick: () -> Unit) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        color = Brand.Blue,
        modifier = Modifier
            .align(Alignment.CenterHorizontally)
            .pressable(shape = RoundedCornerShape(10.dp), onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 12.dp),
    )
}
