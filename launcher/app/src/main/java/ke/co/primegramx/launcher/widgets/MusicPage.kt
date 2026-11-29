package ke.co.primegramx.launcher.widgets

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** Controls whatever is playing on the phone. */
@Composable
fun MusicPage(viewModel: WidgetsViewModel) {
    val playing by viewModel.musicPlaying.collectAsStateWithLifecycle()
    val style = LocalStyle.current
    Column(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = if (playing) "Music is playing" else "Music",
            color = style.content,
            style = MaterialTheme.typography.titleSmall,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            MediaButton("Previous track", viewModel::previous) { colour ->
                bar(colour, 0.18f)
                triangle(colour, from = 0.82f, to = 0.34f)
            }
            MediaButton(if (playing) "Pause" else "Play", viewModel::playPause) { colour ->
                if (playing) {
                    bar(colour, 0.26f)
                    bar(colour, 0.58f)
                } else {
                    triangle(colour, from = 0.28f, to = 0.82f)
                }
            }
            MediaButton("Next track", viewModel::next) { colour ->
                triangle(colour, from = 0.18f, to = 0.66f)
                bar(colour, 0.66f)
            }
        }
    }
}

@Composable
private fun MediaButton(label: String, onClick: () -> Unit, draw: DrawScope.(Color) -> Unit) {
    val colour = LocalStyle.current.content
    IconButton(onClick = onClick, modifier = Modifier.semantics { contentDescription = label }) {
        Canvas(Modifier.size(24.dp)) { draw(colour) }
    }
}

private fun DrawScope.bar(colour: Color, x: Float) {
    drawRect(colour, topLeft = Offset(size.width * x, size.height * 0.18f), size = Size(size.width * 0.16f, size.height * 0.64f))
}

/** A play triangle pointing from [from] to [to], as fractions of the width. */
private fun DrawScope.triangle(colour: Color, from: Float, to: Float) {
    val path = Path().apply {
        moveTo(size.width * from, size.height * 0.18f)
        lineTo(size.width * to, size.height * 0.5f)
        lineTo(size.width * from, size.height * 0.82f)
        close()
    }
    drawPath(path, colour)
}
