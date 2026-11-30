package ke.co.primegramx.studio.data

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * A template the user made from a project: where the cuts fall, the speeds, titles, song and volumes.
 * New videos are put into it to make another project like the first one.
 */
@Entity(tableName = "templates")
data class Template(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val aspect: AspectRatio,
    /** How many videos it has places for. */
    val slots: Int,
    val durationMs: Long,
    /** The song it brings. Kept apart from [recipe] so that tidying knows the file is in use. */
    val musicUri: String?,
    /** The rest of what it remembers, written by [TemplateJson]. */
    val recipe: String,
    val createdAt: Long,
)
