package ke.co.primegramx.launcher.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

/** An icon on the home screen. */
@Entity(tableName = "home_items")
data class HomeItemEntity(
    @PrimaryKey val appKey: String,
    val cell: Int,
)

/** How often an app was opened from this launcher. */
@Entity(tableName = "launch_counts")
data class LaunchCountEntity(
    @PrimaryKey val appKey: String,
    val count: Int,
    val lastLaunched: Long,
)

@Entity(tableName = "todos")
data class TodoEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val text: String,
    val done: Boolean = false,
)

/** Minutes a day an app may be used. */
@Entity(tableName = "app_limits")
data class AppLimitEntity(
    @PrimaryKey val packageName: String,
    val minutes: Int,
)
