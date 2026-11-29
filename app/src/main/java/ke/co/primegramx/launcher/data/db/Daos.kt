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
