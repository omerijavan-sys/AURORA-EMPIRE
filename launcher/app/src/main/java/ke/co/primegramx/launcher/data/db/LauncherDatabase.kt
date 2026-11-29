package ke.co.primegramx.launcher.data.db

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(
    entities = [HomeItemEntity::class, LaunchCountEntity::class, TodoEntity::class, AppLimitEntity::class],
    version = 2,
    exportSchema = false,
)
abstract class LauncherDatabase : RoomDatabase() {
    abstract fun homeDao(): HomeDao
    abstract fun usageDao(): UsageDao
    abstract fun todoDao(): TodoDao
    abstract fun limitDao(): LimitDao
}
