package ke.co.primegramx.launcher.data

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import androidx.core.graphics.drawable.toBitmap
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sign
import kotlin.math.sin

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

            IconShape.Ios -> addSuperellipse(size, 5f)

            IconShape.Harmony -> addSuperellipse(size, 4f)

            IconShape.Teardrop -> {
                val tip = size * 0.12f
                // Corner radii in pairs: top left, top right, bottom right, bottom left.
                val radii = floatArrayOf(half, half, half, half, tip, tip, half, half)
                addRoundRect(RectF(0f, 0f, size, size), radii, Path.Direction.CW)
            }
        }
    }

    /** A smooth-cornered square: |x|^n + |y|^n = 1. A higher [n] gives squarer corners. */
    private fun Path.addSuperellipse(size: Float, n: Float) {
        val half = size / 2
        val steps = 120
        for (i in 0..steps) {
            val angle = 2.0 * Math.PI * i / steps
            val c = cos(angle).toFloat()
            val s = sin(angle).toFloat()
            val x = half + half * sign(c) * abs(c).pow(2f / n)
            val y = half + half * sign(s) * abs(s).pow(2f / n)
            if (i == 0) moveTo(x, y) else lineTo(x, y)
        }
        close()
    }

    /** [rim] adds the thin light edge of glass icons. */
    fun render(icon: Drawable, shape: IconShape, size: Int, rim: Boolean = false): Bitmap {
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
        if (rim) {
            val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = max(1f, size * 0.014f)
                shader = LinearGradient(
                    0f, 0f, size.toFloat(), size.toFloat(),
                    intArrayOf(0xAAFFFFFF.toInt(), 0x00FFFFFF, 0x55FFFFFF),
                    floatArrayOf(0f, 0.5f, 1f),
                    Shader.TileMode.CLAMP,
                )
            }
            val inset = stroke.strokeWidth / 2
            val edge = path(shape, size - 2 * inset)
            edge.offset(inset, inset)
            masked.drawPath(edge, stroke)
        }
        return result
    }
}
