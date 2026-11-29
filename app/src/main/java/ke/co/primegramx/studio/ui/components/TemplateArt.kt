package ke.co.primegramx.studio.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.ui.theme.Brand
import kotlin.math.cos
import kotlin.math.sin

/** Artwork drawn in code, one picture per template, so it is sharp at any size and adds no files. */
@Composable
fun TemplateArt(category: TemplateCategory?, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        when (category) {
            TemplateCategory.TRENDING -> trending()
            TemplateCategory.AESTHETIC -> aesthetic()
            TemplateCategory.AURA -> aura()
            TemplateCategory.ANIME -> anime()
            TemplateCategory.FOOTBALL -> football()
            TemplateCategory.MUSIC -> music()
            null -> blank()
        }
    }
}

private fun DrawScope.fill(top: Color, bottom: Color) = drawRect(Brush.verticalGradient(listOf(top, bottom)))

/** A faint play shape for a project that has no clips or template. */
private fun DrawScope.blank() {
    fill(Color(0xFF26262E), Color(0xFF16161A))
    val side = size.minDimension * 0.3f
    val play = Path().apply {
        moveTo(center.x - side * 0.35f, center.y - side * 0.5f)
        lineTo(center.x + side * 0.55f, center.y)
        lineTo(center.x - side * 0.35f, center.y + side * 0.5f)
        close()
    }
    drawPath(play, Color.White.copy(alpha = 0.22f))
}

/** Bars climbing to the right. */
private fun DrawScope.trending() {
    fill(Color(0xFF2A0F5C), Color(0xFF0B0B14))
    val bar = size.width / 8f
    listOf(0.18f, 0.28f, 0.24f, 0.42f, 0.56f).forEachIndexed { index, height ->
        drawRoundRect(
            brush = Brush.verticalGradient(listOf(Brand.Blue, Brand.Purple)),
            topLeft = Offset(bar * (0.75f + index * 1.35f), size.height * (0.72f - height)),
            size = Size(bar, size.height * height),
            cornerRadius = CornerRadius(bar / 2),
        )
    }
}

/** A low sun over soft hills. */
private fun DrawScope.aesthetic() {
    fill(Color(0xFFE9A6C1), Color(0xFF5B4A8A))
    drawCircle(Color(0xFFFFE2B8), radius = size.width * 0.24f, center = Offset(size.width * 0.5f, size.height * 0.40f))
    listOf(0.54f to Color(0xFF8A6BA8), 0.63f to Color(0xFF43346B)).forEach { (top, color) ->
        val hill = Path().apply {
            moveTo(0f, size.height * (top + 0.07f))
            quadraticTo(size.width * 0.35f, size.height * (top - 0.08f), size.width, size.height * (top + 0.05f))
            lineTo(size.width, size.height)
            lineTo(0f, size.height)
            close()
        }
        drawPath(hill, color)
    }
}

/** Rings of light around a point. */
private fun DrawScope.aura() {
    fill(Color(0xFF0A0A0A), Color(0xFF0A0A0A))
    val middle = Offset(size.width * 0.5f, size.height * 0.42f)
    drawCircle(
        Brush.radialGradient(listOf(Brand.Purple, Color.Transparent), center = middle, radius = size.width * 0.75f),
        radius = size.width * 0.75f,
        center = middle,
    )
    listOf(0.16f, 0.27f, 0.39f).forEachIndexed { index, radius ->
        drawCircle(
            Brand.Blue.copy(alpha = 0.9f - index * 0.3f),
            radius = size.width * radius,
            center = middle,
            style = Stroke(width = size.width * 0.018f),
        )
    }
}

/** Speed lines rushing from the centre. */
private fun DrawScope.anime() {
    fill(Color(0xFFFF4D6D), Color(0xFF3B0A45))
    val middle = Offset(size.width * 0.5f, size.height * 0.42f)
    repeat(28) { index ->
        val angle = index * (2 * Math.PI / 28).toFloat()
        val inner = size.width * if (index % 2 == 0) 0.22f else 0.33f
        val outer = size.height
        drawLine(
            Color.White.copy(alpha = 0.75f),
            start = middle + Offset(cos(angle) * inner, sin(angle) * inner),
            end = middle + Offset(cos(angle) * outer, sin(angle) * outer),
            strokeWidth = size.width * if (index % 3 == 0) 0.03f else 0.012f,
        )
    }
}

/** A floodlit pitch with its centre circle. */
private fun DrawScope.football() {
    fill(Color(0xFF0E7A46), Color(0xFF05301C))
    val line = Color.White.copy(alpha = 0.8f)
    val stroke = size.width * 0.018f
    val middle = Offset(size.width * 0.5f, size.height * 0.42f)
    drawLine(line, Offset(0f, middle.y), Offset(size.width, middle.y), stroke)
    drawCircle(line, radius = size.width * 0.28f, center = middle, style = Stroke(stroke))
    drawCircle(Color.White, radius = size.width * 0.075f, center = middle)
}

/** A sound wave. */
private fun DrawScope.music() {
    fill(Color(0xFF06283D), Color(0xFF0A0A0A))
    val heights = listOf(0.10f, 0.22f, 0.36f, 0.18f, 0.46f, 0.28f, 0.14f, 0.32f, 0.12f)
    val step = size.width / (heights.size + 1)
    heights.forEachIndexed { index, height ->
        val x = step * (index + 1)
        val half = size.height * height / 2
        drawLine(
            if (index % 2 == 0) Brand.Blue else Brand.Purple,
            start = Offset(x, size.height * 0.42f - half),
            end = Offset(x, size.height * 0.42f + half),
            strokeWidth = step * 0.5f,
            cap = StrokeCap.Round,
        )
    }
}
