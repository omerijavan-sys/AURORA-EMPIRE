package ke.co.primegramx.studio.data

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * One piece of video on the timeline. The original file is never changed:
 * a clip only remembers which part of it to play, and how fast.
 */
@Entity(
    tableName = "clips",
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
data class Clip(
    @PrimaryKey val id: String,
    val projectId: Long,
    /** Place on the timeline, starting at 0. */
    val position: Int,
    /** Address of the video on the phone. */
    val uri: String,
    /** Length of the whole original video. */
    val sourceDurationMs: Long,
    /** The part used, measured in the original video. */
    val trimStartMs: Long,
    val trimEndMs: Long,
    /** 2 plays twice as fast, 0.5 plays at half speed. */
    val speed: Float = 1f,
)
