package ke.co.primegramx.studio.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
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

val PauseIcon: ImageVector by lazy {
    filled("Pause") {
        moveTo(7f, 5f); lineTo(10f, 5f); lineTo(10f, 19f); lineTo(7f, 19f); close()
        moveTo(14f, 5f); lineTo(17f, 5f); lineTo(17f, 19f); lineTo(14f, 19f); close()
    }
}

val UndoIcon: ImageVector by lazy {
    outlined("Undo") {
        moveTo(9f, 5f); lineTo(4f, 10f); lineTo(9f, 15f)
        moveTo(4f, 10f); lineTo(14f, 10f)
        quadTo(20f, 10f, 20f, 15f)
        quadTo(20f, 19f, 15f, 19f)
    }
}

val RedoIcon: ImageVector by lazy {
    outlined("Redo") {
        moveTo(15f, 5f); lineTo(20f, 10f); lineTo(15f, 15f)
        moveTo(20f, 10f); lineTo(10f, 10f)
        quadTo(4f, 10f, 4f, 15f)
        quadTo(4f, 19f, 9f, 19f)
    }
}

/** A cut line between two pieces of film. */
val SplitIcon: ImageVector by lazy {
    outlined("Split") {
        moveTo(12f, 3f); lineTo(12f, 21f)
        moveTo(8f, 6f); lineTo(3f, 6f); lineTo(3f, 18f); lineTo(8f, 18f)
        moveTo(16f, 6f); lineTo(21f, 6f); lineTo(21f, 18f); lineTo(16f, 18f)
    }
}

val SpeedIcon: ImageVector by lazy {
    outlined("Speed") {
        moveTo(4.5f, 18f)
        curveTo(1f, 12f, 5f, 5f, 12f, 5f)
        curveTo(19f, 5f, 23f, 12f, 19.5f, 18f)
        moveTo(12f, 14f); lineTo(16.5f, 9.5f)
    }
}

val CopyIcon: ImageVector by lazy {
    outlined("Copy") {
        moveTo(9f, 9f); lineTo(20f, 9f); lineTo(20f, 20f); lineTo(9f, 20f); close()
        moveTo(5f, 15f); lineTo(4f, 15f); lineTo(4f, 4f); lineTo(15f, 4f); lineTo(15f, 5f)
    }
}

/** A bracket where the clip will now begin, with the unwanted part dotted off. */
val StartHereIcon: ImageVector by lazy {
    outlined("StartHere") {
        moveTo(13f, 5f); lineTo(9f, 5f); lineTo(9f, 19f); lineTo(13f, 19f)
        moveTo(3f, 12f); lineTo(5f, 12f)
        moveTo(13f, 12f); lineTo(21f, 12f)
    }
}

val EndHereIcon: ImageVector by lazy {
    outlined("EndHere") {
        moveTo(11f, 5f); lineTo(15f, 5f); lineTo(15f, 19f); lineTo(11f, 19f)
        moveTo(19f, 12f); lineTo(21f, 12f)
        moveTo(3f, 12f); lineTo(11f, 12f)
    }
}

/** A capital T. */
val TextIcon: ImageVector by lazy {
    outlined("Text") {
        moveTo(5f, 7f); lineTo(5f, 5f); lineTo(19f, 5f); lineTo(19f, 7f)
        moveTo(12f, 5f); lineTo(12f, 19f)
        moveTo(9.5f, 19f); lineTo(14.5f, 19f)
    }
}

/** A screen with two lines of words along the bottom. */
val CaptionsIcon: ImageVector by lazy {
    outlined("Captions") {
        moveTo(3f, 5f); lineTo(21f, 5f); lineTo(21f, 19f); lineTo(3f, 19f); close()
        moveTo(7f, 12f); lineTo(11f, 12f)
        moveTo(14f, 12f); lineTo(17f, 12f)
        moveTo(7f, 15.5f); lineTo(17f, 15.5f)
    }
}

val MusicIcon: ImageVector by lazy {
    outlined("Music") {
        moveTo(9f, 17.5f); lineTo(9f, 5.5f); lineTo(19f, 3.5f); lineTo(19f, 15.5f)
        moveTo(9f, 17.5f)
        curveTo(9f, 21f, 3.5f, 21f, 3.5f, 17.5f)
        curveTo(3.5f, 14.5f, 9f, 14.5f, 9f, 17.5f)
        moveTo(19f, 15.5f)
        curveTo(19f, 19f, 13.5f, 19f, 13.5f, 15.5f)
        curveTo(13.5f, 12.5f, 19f, 12.5f, 19f, 15.5f)
    }
}

/** Bars of different heights, like a level meter. */
val BeatIcon: ImageVector by lazy {
    outlined("Beat") {
        moveTo(4f, 10f); lineTo(4f, 14f)
        moveTo(8f, 6f); lineTo(8f, 18f)
        moveTo(12f, 3f); lineTo(12f, 21f)
        moveTo(16f, 8f); lineTo(16f, 16f)
        moveTo(20f, 11f); lineTo(20f, 13f)
    }
}

val VolumeIcon: ImageVector by lazy {
    outlined("Volume") {
        moveTo(4f, 9f); lineTo(8f, 9f); lineTo(13f, 5f); lineTo(13f, 19f); lineTo(8f, 15f); lineTo(4f, 15f); close()
        moveTo(16.5f, 9f)
        quadTo(18.5f, 12f, 16.5f, 15f)
        moveTo(19f, 6.5f)
        quadTo(23f, 12f, 19f, 17.5f)
    }
}

private fun filled(name: String, draw: PathBuilder.() -> Unit): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        .apply { path(fill = SolidColor(Color.White), pathBuilder = draw) }
        .build()

private fun outlined(name: String, draw: PathBuilder.() -> Unit): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        .apply {
            path(
                stroke = SolidColor(Color.White),
                strokeLineWidth = 1.8f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
                pathBuilder = draw,
            )
        }
        .build()
