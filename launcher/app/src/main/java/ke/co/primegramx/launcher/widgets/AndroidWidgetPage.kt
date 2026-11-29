package ke.co.primegramx.launcher.widgets

import android.os.Bundle
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.math.roundToInt

/** A widget from another app. */
@Composable
fun AndroidWidgetPage(id: Int, host: WidgetHost) {
    val context = LocalContext.current
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val width = maxWidth.value.roundToInt()
        val height = maxHeight.value.roundToInt()
        key(id) {
            val view = remember(context) { host.createView(context, id) }
            if (view == null) {
                Prompt("This widget isn't available")
            } else {
                AndroidView(
                    factory = { view },
                    update = {
                        // Tells the widget how much room it has, so it can pick a layout.
                        @Suppress("DEPRECATION")
                        it.updateAppWidgetSize(Bundle(), width, height, width, height)
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
    }
}
