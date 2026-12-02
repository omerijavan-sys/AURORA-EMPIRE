package ke.co.primegramx.launcher.home

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.theme.LocalLook
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass

/** The "Search" pill that Android and iPhone put near the dock. Opens the drawer with the keyboard up. */
@Composable
fun SearchPill(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val style = LocalStyle.current
    val look = LocalLook.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .fillMaxWidth()
            .height(52.dp)
            .glass(look.searchShape)
            .clickable(onClickLabel = "Search", role = Role.Button) { onClick() }
            .padding(horizontal = 20.dp),
    ) {
        Magnifier(style.contentMuted, 20.dp)
        Spacer(Modifier.width(12.dp))
        Text(text = "Search", color = style.contentMuted, style = MaterialTheme.typography.bodyLarge)
    }
}

/** A magnifying glass, drawn so no icon library is needed. */
@Composable
fun Magnifier(color: Color, size: Dp, modifier: Modifier = Modifier) {
    Canvas(modifier.size(size)) {
        val stroke = this.size.minDimension * 0.11f
        val radius = this.size.minDimension * 0.34f
        val centre = Offset(this.size.width * 0.42f, this.size.height * 0.42f)
        drawCircle(color, radius, centre, style = Stroke(stroke))
        val from = Offset(centre.x + radius * 0.72f, centre.y + radius * 0.72f)
        val to = Offset(this.size.width * 0.9f, this.size.height * 0.9f)
        drawLine(color, from, to, strokeWidth = stroke, cap = StrokeCap.Round)
    }
}
