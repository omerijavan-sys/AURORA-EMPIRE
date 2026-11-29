package ke.co.primegramx.launcher.data.db

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(entities = [HomeItemEntity::class, LaunchCountEntity::class], version = 1, exportSchema = false)
abstract class LauncherDatabase : RoomDatabase() {
    abstract fun homeDao(): HomeDao
    abstract fun usageDao(): UsageDao
}
