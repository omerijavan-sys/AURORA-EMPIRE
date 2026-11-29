package ke.co.primegramx.launcher.data

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import androidx.core.graphics.drawable.toBitmap

/** Cuts an icon to the chosen shape. */
object IconShapes {
    fun path(shape: IconShape, size: Float): Path = Path().apply {
        val half = size / 2
        when (shape) {
            IconShape.System, IconShape.Circle -> addCircle(half, half, half, Path.Direction.CW)

            IconShape.Rounded ->
                addRoundRect(RectF(0f, 0f, size, size), size * 0.26f, size * 0.26f, Path.Direction.CW)

            IconShape.Squircle -> {
                val near = size * 0.05f
                val far = size - near
                moveTo(half, 0f)
                cubicTo(far, 0f, size, near, size, half)
                cubicTo(size, far, far, size, half, size)
                cubicTo(near, size, 0f, far, 0f, half)
                cubicTo(0f, near, near, 0f, half, 0f)
                close()
            }

            IconShape.Teardrop -> {
                val tip = size * 0.12f
                // Corner radii in pairs: top left, top right, bottom right, bottom left.
                val radii = floatArrayOf(half, half, half, half, tip, tip, half, half)
                addRoundRect(RectF(0f, 0f, size, size), radii, Path.Direction.CW)
            }
        }
    }

    fun render(icon: Drawable, shape: IconShape, size: Int): Bitmap {
        val content = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(content)
        if (icon is AdaptiveIconDrawable) {
            // Adaptive layers are 108 units wide, of which the middle 72 show.
            val inset = size / 4
            listOfNotNull(icon.background, icon.foreground).forEach { layer ->
                layer.setBounds(-inset, -inset, size + inset, size + inset)
                layer.draw(canvas)
            }
        } else {
            // Older icons sit on a light plate so they fill the shape.
            canvas.drawColor(Color.rgb(0xF4, 0xF2, 0xFF))
            val side = (size * 0.74f).toInt()
            val margin = (size - side) / 2
            canvas.drawBitmap(icon.toBitmap(side, side), margin.toFloat(), margin.toFloat(), null)
        }

        // Drawing through a filled path, rather than clipping, keeps the edge smooth.
        val result = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val masked = Canvas(result)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        masked.drawPath(path(shape, size.toFloat()), paint)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
        masked.drawBitmap(content, 0f, 0f, paint)
        content.recycle()
        return result
    }
}
