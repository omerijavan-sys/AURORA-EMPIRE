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
    entities = [Project::class, Clip::class, TextItem::class, Music::class, SongBeats::class],
    version = 3,
    exportSchema = true,
    // Version 2 added clips. Version 3 added text, music, beats and the video volume.
    autoMigrations = [AutoMigration(from = 1, to = 2), AutoMigration(from = 2, to = 3)],
)
abstract class StudioDatabase : RoomDatabase() {
    abstract fun projects(): ProjectDao

    companion object {
        fun create(context: Context): StudioDatabase =
            Room.databaseBuilder(context.applicationContext, StudioDatabase::class.java, "studio.db").build()
    }
}
