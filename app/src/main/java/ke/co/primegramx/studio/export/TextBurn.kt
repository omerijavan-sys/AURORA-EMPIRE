package ke.co.primegramx.studio.export

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.render.TextPainter
import ke.co.primegramx.studio.timeline.FrameSize
import ke.co.primegramx.studio.timeline.Layers
import ke.co.primegramx.studio.timeline.TextTiming

/**
 * Lays the project's words over the video as it is written. The picture of the words is only drawn
 * again when it changes. Used from the video processing thread.
 */
@OptIn(UnstableApi::class)
internal class TextBurn(private val texts: List<TextItem>, private val size: FrameSize) : BitmapOverlay() {
    private val painter = TextPainter()

    /** Shown while there are no words: one clear pixel. */
    private val nothing = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    private var words: Bitmap? = null
    private var drawn: List<Pair<String, Long?>>? = null

    override fun getBitmap(presentationTimeUs: Long): Bitmap {
        val time = presentationTimeUs / 1000
        val shown = Layers.visible(texts, time)
        if (shown.isEmpty()) return nothing
        val looks = shown.map { it.id to TextTiming.moving(it, time - it.startMs) }
        val picture = words ?: Bitmap.createBitmap(size.width, size.height, Bitmap.Config.ARGB_8888)
            .also { words = it }
        if (looks != drawn) {
            picture.eraseColor(0)
            val canvas = Canvas(picture)
            shown.forEachIndexed { index, item ->
                painter.draw(canvas, item, size.width, size.height, looks[index].second)
            }
            drawn = looks
        }
        return picture
    }
}
