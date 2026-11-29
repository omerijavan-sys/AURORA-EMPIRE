package ke.co.primegramx.studio.ui.editor

import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.annotation.OptIn
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import ke.co.primegramx.studio.R

/** Where the preview's pictures appear. */
@OptIn(UnstableApi::class)
@Composable
fun PlayerSurface(player: Player?, modifier: Modifier = Modifier) {
    AndroidView(
        modifier = modifier,
        factory = { context ->
            val view = LayoutInflater.from(context).inflate(R.layout.preview_player, null) as PlayerView
            view.apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
                // Taps go to the app's own play control.
                isClickable = false
                isFocusable = false
            }
        },
        update = { it.player = player },
        onRelease = { it.player = null },
    )
}
