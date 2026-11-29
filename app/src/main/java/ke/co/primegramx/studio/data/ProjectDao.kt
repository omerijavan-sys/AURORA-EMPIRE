package ke.co.primegramx.studio.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Transaction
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

    /** Every video any project still uses. */
    @Query("SELECT DISTINCT uri FROM clips")
    suspend fun usedUris(): List<String>

    @Insert
    suspend fun insertClips(clips: List<Clip>)

    @Query("DELETE FROM clips WHERE projectId = :projectId")
    suspend fun deleteClips(projectId: Long)

    @Query(
        "UPDATE projects SET durationMs = :durationMs, thumbnailPath = :thumbnailPath, updatedAt = :now " +
            "WHERE id = :id",
    )
    suspend fun summarise(id: Long, durationMs: Long, thumbnailPath: String?, now: Long)

    /** Saves the whole timeline in one step: either all of it is written or none of it. */
    @Transaction
    suspend fun saveTimeline(id: Long, clips: List<Clip>, durationMs: Long, thumbnailPath: String?, now: Long) {
        deleteClips(id)
        insertClips(clips)
        summarise(id, durationMs, thumbnailPath, now)
    }

    /** Adds a new project that already has clips, giving them its number. */
    @Transaction
    suspend fun insertWithClips(project: Project, clips: List<Clip>): Long {
        val id = insert(project)
        insertClips(clips.map { it.copy(projectId = id) })
        return id
    }
}
