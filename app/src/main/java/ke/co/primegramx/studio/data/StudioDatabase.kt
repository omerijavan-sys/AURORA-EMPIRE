package ke.co.primegramx.studio.data

import android.content.Context
import androidx.room.AutoMigration
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

/**
 * Every change to the tables needs a new version and a migration.
 * There is deliberately no destructive fallback: an update must never delete someone's projects.
 */
@Database(
    entities = [Project::class, Clip::class],
    version = 2,
    exportSchema = true,
    // Version 2 added the clips table.
    autoMigrations = [AutoMigration(from = 1, to = 2)],
)
abstract class StudioDatabase : RoomDatabase() {
    abstract fun projects(): ProjectDao

    companion object {
        fun create(context: Context): StudioDatabase =
            Room.databaseBuilder(context.applicationContext, StudioDatabase::class.java, "studio.db").build()
    }
}
