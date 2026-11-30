package ke.co.primegramx.studio.ui.music

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.songs.Composer
import ke.co.primegramx.studio.songs.SongStyle
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.editor.Choices
import ke.co.primegramx.studio.ui.editor.LabelledSlider
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration
import kotlin.math.roundToInt

/** The whole screen for Aurora's song maker. [videoMs] is how long the project's video is. */
@Composable
fun SongMaker(
    state: MakerState,
    maker: SongMakerViewModel,
    videoMs: Long,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxSize().background(Brand.Black)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onClose) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to the editor", tint = Brand.Text)
            }
            Text(
                "Make a song",
                style = MaterialTheme.typography.titleLarge,
                color = Brand.Text,
                modifier = Modifier.semantics { heading() },
            )
        }
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                "Aurora makes a new instrumental on your phone, with no internet. It has a simple " +
                    "electronic sound and no singing.",
                style = MaterialTheme.typography.bodyLarge,
                color = Brand.Muted,
            )
            Heading("Kind of music")
            Choices(SongStyle.entries, state.style, { it.label }, maker::style)
            Heading("Mood")
            Choices(listOf(true, false), state.happy, { if (it) "Happy" else "Moody" }, maker::mood)
            LabelledSlider(
                label = "${state.bpm} bpm",
                description = "Speed of the song in beats a minute",
                value = state.bpm.toFloat(),
                range = Composer.MIN_BPM.toFloat()..Composer.MAX_BPM.toFloat(),
                onChange = { maker.speed(it.roundToInt()) },
            )
            val length = formatDuration(SongMakerViewModel.length(videoMs))
            Text(
                when {
                    videoMs <= 0 -> "Idea ${state.idea}, $length long. With videos added, a song matches their length."
                    videoMs > Composer.MAX_LENGTH_MS -> "Idea ${state.idea}, $length long: the longest a song can be."
                    videoMs < Composer.MIN_LENGTH_MS -> "Idea ${state.idea}, $length long: the shortest a song can be."
                    else -> "Idea ${state.idea}, $length long, to match your video."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = Brand.Text,
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StudioButton(
                    if (state.playing) "Stop" else "Listen",
                    onClick = { maker.listen(videoMs) },
                    quiet = true,
                    modifier = Modifier.weight(1f),
                )
                StudioButton("New idea", onClick = maker::another, quiet = true, modifier = Modifier.weight(1f))
            }
            StudioButton("Use this song", onClick = { maker.use(videoMs) }, modifier = Modifier.fillMaxWidth())
            if (state.making) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    CircularProgressIndicator(color = Brand.Blue, modifier = Modifier.size(24.dp))
                    Said("Aurora is making your song…")
                }
            }
            if (state.note != null) Said(state.note)
        }
    }
}

@Composable
private fun Heading(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, color = Brand.Text, modifier = Modifier.semantics { heading() })
}

@Composable
private fun Said(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyMedium,
        color = Brand.Text,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}
