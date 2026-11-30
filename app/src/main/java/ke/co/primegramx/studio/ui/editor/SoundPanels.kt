package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Music
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration
import kotlin.math.roundToInt
import kotlin.math.roundToLong

private val FADES = listOf(0L, 1_000L, 2_000L, 4_000L)

private fun fadeName(ms: Long) = if (ms == 0L) "Off" else "${ms / 1000} s"

/** How loud the videos and the song are, and which part of the song plays. */
@Composable
fun SoundPanel(
    state: EditorState,
    editor: EditorViewModel,
    onPickSong: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val music = state.music
    PanelFrame("Sound", onDone, modifier) {
        LabelledSlider(
            label = "Videos ${percent(state.edit.videoVolume)}",
            description = "Video volume slider",
            value = state.edit.videoVolume,
            range = 0f..1f,
            onChange = editor::slideVideoVolume,
            onFinished = editor::finish,
        )
        if (music == null) {
            StudioButton("Choose a song", onClick = onPickSong, modifier = Modifier.fillMaxWidth())
        } else {
            Text(
                music.title,
                style = MaterialTheme.typography.labelLarge,
                color = Brand.Blue,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (music.uri in state.missing) {
                Text(
                    "This song is no longer on your phone. Choose it again, or remove it.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Brand.Danger,
                )
            }
            LabelledSlider(
                label = "Song ${percent(music.volume)}",
                description = "Song volume slider",
                value = music.volume,
                range = 0f..1f,
                onChange = editor::slideSongVolume,
                onFinished = editor::finish,
            )
            SongStart(music, editor::changeSong)
            Text("Fade in", style = MaterialTheme.typography.labelMedium, color = Brand.Text)
            Choices(FADES, music.fadeInMs, ::fadeName) { editor.changeSong(music.copy(fadeInMs = it)) }
            Text("Fade out", style = MaterialTheme.typography.labelMedium, color = Brand.Text)
            Choices(FADES, music.fadeOutMs, ::fadeName) { editor.changeSong(music.copy(fadeOutMs = it)) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StudioButton("Change song", onClick = onPickSong, modifier = Modifier.weight(1f), quiet = true)
                Text(
                    "Remove song",
                    style = MaterialTheme.typography.labelLarge,
                    color = Brand.Danger,
                    modifier = Modifier
                        .align(Alignment.CenterVertically)
                        .pressable(shape = CircleShape, onClick = { editor.delete(MUSIC_ID) })
                        .padding(14.dp),
                )
            }
        }
    }
}

/** Which moment of the song plays first. Applied when the finger lifts. */
@Composable
private fun SongStart(music: Music, onChange: (Music) -> Unit) {
    var from by remember(music.uri, music.trimStartMs) { mutableFloatStateOf(music.trimStartMs.toFloat()) }
    val last = (music.sourceDurationMs - 1_000).coerceAtLeast(1).toFloat()
    LabelledSlider(
        label = "From ${formatDuration(from.roundToLong())}",
        description = "Song start slider",
        value = from,
        range = 0f..last,
        onChange = { from = it },
        onFinished = { onChange(Layers.startSongAt(music, from.roundToLong())) },
    )
}

private fun percent(volume: Float) = "${(volume * 100).roundToInt()}%"

private val CUTS: List<Pair<String, Int?>> = listOf(
    "Nearest beat" to null,
    "Every beat" to 1,
    "Every 2" to 2,
    "Every 4" to 4,
    "Every 8" to 8,
)

/** The beat of the song, and cutting the clips to it. */
@Composable
fun BeatPanel(
    state: EditorState,
    onCut: (Int?) -> Unit,
    onPickSong: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    PanelFrame("Beat sync", onDone, modifier) {
        val beats = state.beats
        when {
            state.music == null -> {
                Hint("Add a song, and Studio finds its beat.")
                StudioButton("Choose a song", onClick = onPickSong, modifier = Modifier.fillMaxWidth())
            }
            state.music?.let { it.uri in state.missing } == true -> Hint("The song is no longer on your phone.")
            beats is Beats.Finding || beats is Beats.None -> Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(Modifier.size(22.dp), color = Brand.Blue, strokeWidth = 2.dp)
                Hint("Finding the beat…")
            }
            beats is Beats.Unreadable -> Hint("This song's sound can't be read on this phone.")
            beats is Beats.Found && beats.moments.isEmpty() -> Hint("Studio found no clear beat in this song.")
            beats is Beats.Found -> {
                Text(
                    "${beats.bpm.roundToInt()} beats a minute",
                    style = MaterialTheme.typography.titleLarge,
                    color = Brand.Blue,
                )
                Hint("Cut the clips to the beat. This only changes where each clip ends, and Undo brings it back.")
                Choices(CUTS, null, { it.first }) { onCut(it.second) }
                Hint("\"Every 4\" gives each clip four beats. The lines on the music track are the beats.")
            }
        }
    }
}

@Composable
private fun Hint(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = Brand.Muted)
}
