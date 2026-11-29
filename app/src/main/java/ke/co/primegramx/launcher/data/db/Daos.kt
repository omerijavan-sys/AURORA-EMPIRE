package ke.co.primegramx.launcher.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface HomeDao {
    @Query("SELECT * FROM home_items")
    fun observeAll(): Flow<List<HomeItemEntity>>

    @Query("SELECT * FROM home_items")
    suspend fun getAll(): List<HomeItemEntity>

    @Upsert
    suspend fun upsert(items: List<HomeItemEntity>)

    @Query("DELETE FROM home_items WHERE appKey = :appKey")
    suspend fun delete(appKey: String)
}

@Dao
interface UsageDao {
    @Query("SELECT * FROM launch_counts")
    fun observeAll(): Flow<List<LaunchCountEntity>>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertIfMissing(entry: LaunchCountEntity)

    @Query("UPDATE launch_counts SET count = count + 1, lastLaunched = :now WHERE appKey = :appKey")
    suspend fun increment(appKey: String, now: Long)

    // Written as two steps because Android 10's SQLite has no UPSERT.
    @Transaction
    suspend fun recordLaunch(appKey: String, now: Long) {
        insertIfMissing(LaunchCountEntity(appKey, 0, now))
        increment(appKey, now)
    }
}

@Dao
interface TodoDao {
    @Query("SELECT * FROM todos ORDER BY done, id")
    fun observeAll(): Flow<List<TodoEntity>>

    @Insert
    suspend fun insert(todo: TodoEntity)

    @Query("UPDATE todos SET done = :done WHERE id = :id")
    suspend fun setDone(id: Long, done: Boolean)

    @Query("DELETE FROM todos WHERE id = :id")
    suspend fun delete(id: Long)
}

@Dao
interface LimitDao {
    @Query("SELECT * FROM app_limits")
    fun observeAll(): Flow<List<AppLimitEntity>>

    @Upsert
    suspend fun upsert(limit: AppLimitEntity)

    @Query("DELETE FROM app_limits WHERE packageName = :packageName")
    suspend fun delete(packageName: String)
}
