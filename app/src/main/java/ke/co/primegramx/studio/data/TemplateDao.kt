package ke.co.primegramx.studio.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface TemplateDao {
    @Query("SELECT * FROM templates ORDER BY createdAt DESC, id DESC")
    fun observeAll(): Flow<List<Template>>

    @Query("SELECT * FROM templates WHERE id = :id")
    suspend fun find(id: Long): Template?

    @Query("SELECT name FROM templates")
    suspend fun names(): List<String>

    @Insert
    suspend fun insert(template: Template): Long

    @Query("UPDATE templates SET name = :name WHERE id = :id")
    suspend fun rename(id: Long, name: String)

    @Query("DELETE FROM templates WHERE id = :id")
    suspend fun delete(id: Long)
}
