package ke.co.primegramx.studio.data

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Where the beats fall in a song. This belongs to the file rather than to a project,
 * so it is worked out once and kept.
 */
@Entity(tableName = "beats")
data class SongBeats(
    @PrimaryKey val uri: String,
    /** Beats a minute, or 0 when no beat was found. */
    val bpm: Float,
    /** Moments in the song in milliseconds, separated by commas. */
    val times: String,
) {
    fun moments(): List<Long> = times.split(',').mapNotNull { it.toLongOrNull() }

    companion object {
        fun of(uri: String, bpm: Float, moments: List<Long>) = SongBeats(uri, bpm, moments.joinToString(","))
    }
}
