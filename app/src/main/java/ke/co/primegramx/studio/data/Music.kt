package ke.co.primegramx.studio.data

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.PrimaryKey

/**
 * The project's song. Like a clip, it only remembers which part of the file to play and where;
 * the file itself is never changed.
 */
@Entity(
    tableName = "music",
    foreignKeys = [
        ForeignKey(
            entity = Project::class,
            parentColumns = ["id"],
            childColumns = ["projectId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
)
data class Music(
    /** One song for each project. */
    @PrimaryKey val projectId: Long,
    /** Address of the song on the phone. */
    val uri: String,
    val title: String,
    /** Length of the whole song. */
    val sourceDurationMs: Long,
    /** The part used, measured in the song. */
    val trimStartMs: Long,
    val trimEndMs: Long,
    /** When it begins on the timeline. */
    val startMs: Long = 0,
    /** 1 is as loud as the file. */
    val volume: Float = 0.8f,
    val fadeInMs: Long = 0,
    val fadeOutMs: Long = 1_000,
)
