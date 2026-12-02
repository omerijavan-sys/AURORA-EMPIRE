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
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.ui.theme.LocalLook
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import kotlin.math.roundToInt

/** An app icon. Shows a soft placeholder until the icon has been loaded off the main thread. */
// Lint misses the assignment to value below.
@Suppress("ProduceStateDoesNotAssignValue")
@Composable
fun AppIcon(app: AppInfo, icons: IconCache, size: Dp, modifier: Modifier = Modifier) {
    val sizePx = with(LocalDensity.current) { size.roundToPx() }
    val style = icons.style
    val image by produceState(initialValue = icons.peek(app, sizePx, style), app, sizePx, style) {
        value = icons.load(app, sizePx, style)
    }
    Box(modifier.size(size)) {
        val loaded = image
        if (loaded != null) {
            Image(bitmap = loaded, contentDescription = null, modifier = Modifier.fillMaxSize())
        } else {
            Box(Modifier.fillMaxSize().background(LocalStyle.current.content.copy(alpha = 0.12f), CircleShape))
        }
    }
}

/** Icon with its name underneath. */
@Composable
fun AppTile(
    app: AppInfo,
    icons: IconCache,
    iconSize: Dp,
    modifier: Modifier = Modifier,
    iconModifier: Modifier = Modifier,
    showLabel: Boolean = true,
) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        val named = if (showLabel) iconModifier else iconModifier.semantics { contentDescription = app.label }
        AppIcon(app, icons, iconSize, named)
        if (showLabel) {
            val style = LocalStyle.current
            val look = LocalLook.current
            Text(
                text = app.label,
                color = style.label,
                style = MaterialTheme.typography.labelMedium.copy(
                    shadow = if (look.labelShadow) style.labelShadow else null,
                    fontSize = look.labelSp.sp,
                    fontWeight = look.labelWeight,
                ),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(start = 4.dp, top = 6.dp, end = 4.dp),
            )
        }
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
