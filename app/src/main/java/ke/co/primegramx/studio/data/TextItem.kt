package ke.co.primegramx.studio.data

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

/** A title is something added for effect. Captions are what is being said, and share one look. */
enum class TextKind { TITLE, CAPTION }

enum class TextLook(val label: String) {
    CLEAN("Clean"),
    BOLD("Bold"),
    BOX("Box"),
    NEON("Neon"),
    SERIF("Serif"),
    MONO("Mono"),
}

/** How the text arrives on screen. */
enum class TextMotion(val label: String) {
    NONE("Still"),
    FADE("Fade"),
    POP("Pop"),
    RISE("Rise"),
    TYPE("Typing"),
}

/** Words shown over the video from [startMs] to [endMs] on the timeline. */
@Entity(
    tableName = "texts",
    foreignKeys = [
        ForeignKey(
            entity = Project::class,
            parentColumns = ["id"],
            childColumns = ["projectId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("projectId")],
)
data class TextItem(
    @PrimaryKey val id: String,
    val projectId: Long,
    val kind: TextKind,
    val text: String,
    val startMs: Long,
    val endMs: Long,
    /** The middle of the text, as a part of the frame's width and height. */
    val x: Float = 0.5f,
    val y: Float = 0.5f,
    /** Height of the letters, as a part of the frame's shorter side, so every format matches. */
    val size: Float = 0.08f,
    val look: TextLook = TextLook.CLEAN,
    /** ARGB. White unless changed. */
    val color: Int = -1,
    val motion: TextMotion = TextMotion.NONE,
)
