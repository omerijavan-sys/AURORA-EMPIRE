package ke.co.primegramx.studio.render

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * Draws text items onto a video frame of any size. The preview uses it now, and export will use
 * the same drawing, so the finished video looks like the editor.
 */
class TextPainter {
    private class Laid(val layout: StaticLayout, val paint: TextPaint, val left: Float, val top: Float) {
        val width get() = layout.width.toFloat()
        val height get() = layout.height.toFloat()
    }

    private data class Shape(val text: String, val size: Float, val look: TextLook, val x: Float, val y: Float, val width: Int, val height: Int)

    private val laid = object : LinkedHashMap<Shape, Laid>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Shape, Laid>) = size > 48
    }

    private val plate = Paint(Paint.ANTI_ALIAS_FLAG)

    /** The space [item] takes up in a frame of [width] by [height], for touching and outlining. */
    fun bounds(item: TextItem, width: Int, height: Int): RectF {
        val text = layOut(item, width, height)
        var widest = 0f
        for (line in 0 until text.layout.lineCount) widest = max(widest, text.layout.getLineWidth(line))
        val middle = text.left + text.width / 2
        val pad = text.paint.textSize * 0.35f
        return RectF(middle - widest / 2 - pad, text.top - pad / 2, middle + widest / 2 + pad, text.top + text.height + pad / 2)
    }

    /**
     * Draws [item]. [sinceMs] is how long it has been on screen, which places it in its entrance;
     * null draws it settled, as when editing.
     */
    fun draw(canvas: Canvas, item: TextItem, width: Int, height: Int, sinceMs: Long?) {
        if (width <= 0 || height <= 0 || item.text.isBlank()) return
        val text = layOut(item, width, height)
        val size = text.paint.textSize
        val length = item.endMs - item.startMs

        var alpha = 1f
        var scale = 1f
        var drop = 0f
        var letters = item.text.length
        if (sinceMs != null) {
            val arrived = (sinceMs / ENTRANCE_MS).coerceIn(0f, 1f)
            when (item.motion) {
                TextMotion.NONE -> Unit
                TextMotion.FADE -> alpha = min(arrived, ((length - sinceMs) / LEAVING_MS).coerceIn(0f, 1f))
                TextMotion.POP -> {
                    // Grows past its size and settles back.
                    val t = arrived - 1f
                    scale = 0.5f + 0.5f * (1f + 2.7f * t * t * t + 1.7f * t * t)
                    alpha = min(1f, arrived * 2)
                }
                TextMotion.RISE -> {
                    val remaining = 1f - arrived
                    drop = remaining * remaining * size * 1.5f
                    alpha = arrived
                }
                TextMotion.TYPE -> {
                    val typing = min(1_500f, length * 0.6f)
                    letters = ceil(item.text.length * (sinceMs / typing).coerceIn(0f, 1f)).toInt()
                }
            }
        }
        if (alpha <= 0f || letters <= 0) return

        val box = bounds(item, width, height)
        val reach = size
        val saved = if (alpha < 1f) {
            canvas.saveLayerAlpha(
                box.left - reach,
                box.top - reach + drop,
                box.right + reach,
                box.bottom + reach + drop,
                (alpha * 255).toInt(),
            )
        } else {
            canvas.save()
        }
        canvas.translate(0f, drop)
        if (scale != 1f) canvas.scale(scale, scale, box.centerX(), box.centerY())
        if (letters < item.text.length) canvas.clipPath(typed(text, letters, reach))
        paint(canvas, item, text, box)
        canvas.restoreToCount(saved)
    }

    private fun paint(canvas: Canvas, item: TextItem, text: Laid, box: RectF) {
        val paint = text.paint
        val size = paint.textSize
        paint.clearShadowLayer()
        paint.style = Paint.Style.FILL

        if (item.look == TextLook.BOX || item.look == TextLook.MONO) {
            plate.color = if (item.look == TextLook.BOX) item.color else PLATE
            canvas.drawRoundRect(box, size * 0.28f, size * 0.28f, plate)
        }

        canvas.save()
        canvas.translate(text.left, text.top)
        when (item.look) {
            TextLook.CLEAN, TextLook.SERIF -> {
                paint.color = item.color
                paint.setShadowLayer(size * 0.16f, 0f, size * 0.05f, SHADOW)
                text.layout.draw(canvas)
            }
            TextLook.BOLD -> {
                // An outline in black or white, whichever shows the colour better.
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = size * 0.18f
                paint.strokeJoin = Paint.Join.ROUND
                paint.color = against(item.color)
                text.layout.draw(canvas)
                paint.style = Paint.Style.FILL
                paint.color = item.color
                text.layout.draw(canvas)
            }
            TextLook.BOX -> {
                paint.color = against(item.color)
                text.layout.draw(canvas)
            }
            TextLook.NEON -> {
                paint.color = item.color
                paint.setShadowLayer(size * 0.55f, 0f, 0f, item.color)
                text.layout.draw(canvas)
                paint.setShadowLayer(size * 0.22f, 0f, 0f, item.color)
                text.layout.draw(canvas)
                paint.color = WHITE
                paint.setShadowLayer(size * 0.08f, 0f, 0f, item.color)
                text.layout.draw(canvas)
            }
            TextLook.MONO -> {
                paint.color = item.color
                text.layout.draw(canvas)
            }
        }
        canvas.restore()
    }

    /** The part of the text typed so far, as an area to draw inside. */
    private fun typed(text: Laid, letters: Int, reach: Float): Path {
        val layout = text.layout
        val area = Path()
        for (line in 0 until layout.lineCount) {
            val start = layout.getLineStart(line)
            if (start >= letters) break
            val whole = layout.getLineEnd(line) <= letters
            val right = if (whole) text.width + reach else layout.getPrimaryHorizontal(letters)
            area.addRect(
                text.left - reach,
                text.top + layout.getLineTop(line) - if (line == 0) reach else 0f,
                text.left + right,
                text.top + layout.getLineBottom(line) + if (line == layout.lineCount - 1) reach else 0f,
                Path.Direction.CW,
            )
        }
        return area
    }

    private fun layOut(item: TextItem, width: Int, height: Int): Laid {
        val shape = Shape(item.text, item.size, item.look, item.x, item.y, width, height)
        return laid.getOrPut(shape) {
            val paint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
            paint.textSize = max(1f, item.size * min(width, height))
            paint.typeface = typeface(item.look)
            val room = max(1, (width * 0.88f).toInt())
            val wanted = ceil(Layout.getDesiredWidth(item.text, paint)).toInt()
            val across = wanted.coerceIn(1, room)
            val layout = StaticLayout.Builder.obtain(item.text, 0, item.text.length, paint, across)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .setIncludePad(false)
                .build()
            Laid(layout, paint, item.x * width - across / 2f, item.y * height - layout.height / 2f)
        }
    }

    private fun typeface(look: TextLook): Typeface = when (look) {
        TextLook.CLEAN -> Typeface.create("sans-serif-medium", Typeface.NORMAL)
        TextLook.BOLD -> Typeface.create("sans-serif-black", Typeface.NORMAL)
        TextLook.BOX, TextLook.NEON -> Typeface.create("sans-serif", Typeface.BOLD)
        TextLook.SERIF -> Typeface.create(Typeface.SERIF, Typeface.BOLD_ITALIC)
        TextLook.MONO -> Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
    }

    /** Black behind light colours and white behind dark ones. */
    private fun against(color: Int): Int {
        val red = color shr 16 and 0xFF
        val green = color shr 8 and 0xFF
        val blue = color and 0xFF
        return if (red * 299 + green * 587 + blue * 114 > 140_000) BLACK else WHITE
    }

    private companion object {
        const val ENTRANCE_MS = 350f
        const val LEAVING_MS = 250f
        const val WHITE = -0x1
        const val BLACK = -0x1000000
        const val SHADOW = 0xB3000000.toInt()
        const val PLATE = 0x99000000.toInt()
    }
}
