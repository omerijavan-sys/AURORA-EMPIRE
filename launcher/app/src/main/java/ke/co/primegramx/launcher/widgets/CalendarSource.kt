package ke.co.primegramx.launcher.widgets

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.compose.runtime.Immutable
import androidx.core.content.ContextCompat
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Immutable
data class CalendarEvent(val id: Long, val title: String, val begin: Long, val allDay: Boolean)

class CalendarSource(private val context: Context) {

    val permission = Manifest.permission.READ_CALENDAR

    fun hasPermission() =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    /** The next few events in the coming week. */
    suspend fun upcoming(limit: Int = 8): List<CalendarEvent> = withContext(Dispatchers.IO) {
        if (!hasPermission()) return@withContext emptyList<CalendarEvent>()
        runCatching {
            val now = System.currentTimeMillis()
            val uri = CalendarContract.Instances.CONTENT_URI.buildUpon().also {
                ContentUris.appendId(it, now)
                ContentUris.appendId(it, now + TimeUnit.DAYS.toMillis(7))
            }.build()
            val columns = arrayOf(
                CalendarContract.Instances.EVENT_ID,
                CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.ALL_DAY,
            )
            context.contentResolver.query(
                uri,
                columns,
                "${CalendarContract.Instances.VISIBLE} = 1",
                null,
                "${CalendarContract.Instances.BEGIN} ASC",
            )?.use { cursor ->
                buildList {
                    while (size < limit && cursor.moveToNext()) {
                        add(
                            CalendarEvent(
                                id = cursor.getLong(0),
                                title = cursor.getString(1)?.takeIf { it.isNotBlank() } ?: "(No title)",
                                begin = cursor.getLong(2),
                                allDay = cursor.getInt(3) == 1,
                            ),
                        )
                    }
                }
            }.orEmpty()
        }.getOrDefault(emptyList())
    }
}
