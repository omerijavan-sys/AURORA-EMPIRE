package ke.co.primegramx.launcher.home

import android.graphics.Rect
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.IconCache
import kotlin.math.roundToInt

/** An app icon. Shows a soft placeholder until the icon has been loaded off the main thread. */
@Composable
fun AppIcon(app: AppInfo, icons: IconCache, size: Dp, modifier: Modifier = Modifier) {
    val sizePx = with(LocalDensity.current) { size.roundToPx() }
    val image by produceState(initialValue = icons.peek(app, sizePx), app, sizePx) {
        value = icons.load(app, sizePx)
    }
    Box(modifier.size(size)) {
        val loaded = image
        if (loaded != null) {
            Image(bitmap = loaded, contentDescription = null, modifier = Modifier.fillMaxSize())
        } else {
            Box(Modifier.fillMaxSize().background(Color.White.copy(alpha = 0.12f), CircleShape))
        }
    }
}

private val LabelShadow = Shadow(color = Color.Black.copy(alpha = 0.6f), offset = Offset(0f, 1f), blurRadius = 4f)

/** Icon with its name underneath. */
@Composable
fun AppTile(
    app: AppInfo,
    icons: IconCache,
    iconSize: Dp,
    modifier: Modifier = Modifier,
    iconModifier: Modifier = Modifier,
) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        AppIcon(app, icons, iconSize, iconModifier)
        Text(
            text = app.label,
            color = Color.White,
            style = MaterialTheme.typography.labelMedium.copy(shadow = LabelShadow),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(start = 4.dp, top = 6.dp, end = 4.dp),
        )
    }
}

/** Remembers where an icon is, so the app can open out of it. Writes to [target] without recomposing. */
fun Modifier.trackBounds(target: Rect): Modifier = onGloballyPositioned { coordinates ->
    val bounds = coordinates.boundsInWindow()
    target.set(
        bounds.left.roundToInt(),
        bounds.top.roundToInt(),
        bounds.right.roundToInt(),
        bounds.bottom.roundToInt(),
    )
}
