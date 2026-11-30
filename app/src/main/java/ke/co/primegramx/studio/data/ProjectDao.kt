package ke.co.primegramx.studio.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface ProjectDao {
    @Query("SELECT * FROM projects ORDER BY updatedAt DESC, id DESC")
    fun observeAll(): Flow<List<Project>>

    @Query("SELECT * FROM projects WHERE id = :id")
    suspend fun find(id: Long): Project?

    @Query("SELECT name FROM projects")
    suspend fun names(): List<String>

    @Insert
    suspend fun insert(project: Project): Long

    @Query("UPDATE projects SET name = :name, updatedAt = :now WHERE id = :id")
    suspend fun rename(id: Long, name: String, now: Long)

    @Query("DELETE FROM projects WHERE id = :id")
    suspend fun delete(id: Long)

    @Query("SELECT * FROM clips WHERE projectId = :projectId ORDER BY position")
    suspend fun clips(projectId: Long): List<Clip>

    @Query("SELECT * FROM texts WHERE projectId = :projectId ORDER BY startMs, id")
    suspend fun texts(projectId: Long): List<TextItem>

    @Query("SELECT * FROM music WHERE projectId = :projectId")
    suspend fun music(projectId: Long): Music?

    /** Every video and song any project or template still uses. */
    @Query("SELECT uri FROM clips UNION SELECT uri FROM music UNION SELECT musicUri FROM templates WHERE musicUri IS NOT NULL")
    suspend fun usedUris(): List<String>

    @Insert
    suspend fun insertClips(clips: List<Clip>)

    @Insert
    suspend fun insertTexts(texts: List<TextItem>)

    @Insert
    suspend fun insertMusic(music: Music)

    @Query("DELETE FROM clips WHERE projectId = :projectId")
    suspend fun deleteClips(projectId: Long)

    @Query("DELETE FROM texts WHERE projectId = :projectId")
    suspend fun deleteTexts(projectId: Long)

    @Query("DELETE FROM music WHERE projectId = :projectId")
    suspend fun deleteMusic(projectId: Long)

    @Query("SELECT * FROM beats WHERE uri = :uri")
    suspend fun beats(uri: String): SongBeats?

    @Upsert
    suspend fun saveBeats(beats: SongBeats)

    @Query("DELETE FROM beats WHERE uri NOT IN (SELECT uri FROM music)")
    suspend fun forgetUnusedBeats()

    @Query(
        "UPDATE projects SET durationMs = :durationMs, thumbnailPath = :thumbnailPath, " +
            "videoVolume = :videoVolume, updatedAt = :now WHERE id = :id",
    )
    suspend fun summarise(id: Long, durationMs: Long, thumbnailPath: String?, videoVolume: Float, now: Long)

    /** Saves the whole project in one step: either all of it is written or none of it. */
    @Transaction
    suspend fun saveContents(
        id: Long,
        clips: List<Clip>,
        texts: List<TextItem>,
        music: Music?,
        videoVolume: Float,
        durationMs: Long,
        thumbnailPath: String?,
        now: Long,
    ) {
        deleteClips(id)
        insertClips(clips)
        deleteTexts(id)
        insertTexts(texts)
        deleteMusic(id)
        if (music != null) insertMusic(music)
        summarise(id, durationMs, thumbnailPath, videoVolume, now)
    }

    /** Adds a new project that already has contents, giving them its number. */
    @Transaction
    suspend fun insertWithContents(project: Project, clips: List<Clip>, texts: List<TextItem>, music: Music?): Long {
        val id = insert(project)
        insertClips(clips.map { it.copy(projectId = id) })
        insertTexts(texts.map { it.copy(projectId = id) })
        if (music != null) insertMusic(music.copy(projectId = id))
        return id
    }
}
