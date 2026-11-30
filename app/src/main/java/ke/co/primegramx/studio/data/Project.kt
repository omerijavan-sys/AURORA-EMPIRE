package ke.co.primegramx.studio.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "projects")
data class Project(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val aspect: AspectRatio,
    /** The template the project started from, or null for a blank one. */
    val template: TemplateCategory? = null,
    val durationMs: Long = 0,
    /** A picture of the first clip, saved inside the app. Null until the project has clips. */
    val thumbnailPath: String? = null,
    val createdAt: Long,
    val updatedAt: Long,
    /** How loud the videos' own sound plays: 0 is silent. */
    @ColumnInfo(defaultValue = "1.0") val videoVolume: Float = 1f,
)

enum class AspectRatio(val label: String, val width: Int, val height: Int, val uses: String) {
    PORTRAIT("9:16", 9, 16, "Reels, TikTok, Shorts"),
    LANDSCAPE("16:9", 16, 9, "YouTube"),
    SQUARE("1:1", 1, 1, "Feed posts"),
}

enum class TemplateCategory(val label: String) {
    TRENDING("Trending"),
    AESTHETIC("Aesthetic"),
    AURA("Aura"),
    ANIME("Anime"),
    FOOTBALL("Football"),
    MUSIC("Music"),
}
