package ke.co.primegramx.studio.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/** A large and a small spark, used for Auto Edit. */
val SparkIcon: ImageVector by lazy {
    ImageVector.Builder("Spark", 24.dp, 24.dp, 24f, 24f).apply {
        path(fill = SolidColor(Color.White)) {
            moveTo(10f, 3f)
            quadTo(11f, 10f, 18f, 12f)
            quadTo(11f, 14f, 10f, 21f)
            quadTo(9f, 14f, 2f, 12f)
            quadTo(9f, 10f, 10f, 3f)
            close()
            moveTo(18.5f, 2f)
            quadTo(19f, 5f, 22f, 5.5f)
            quadTo(19f, 6f, 18.5f, 9f)
            quadTo(18f, 6f, 15f, 5.5f)
            quadTo(18f, 5f, 18.5f, 2f)
            close()
        }
    }.build()
}
