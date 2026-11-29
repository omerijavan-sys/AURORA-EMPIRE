package ke.co.primegramx.launcher.widgets

import android.content.Context
import ke.co.primegramx.launcher.data.Place
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Forecasts from MET Norway, fetched through the AURORA EMPIRE site as MET asks of mobile apps.
 * It only runs when the home screen is showing, and keeps each answer for an hour.
 */
class WeatherRepository(context: Context) {
    private val cache = context.getSharedPreferences("weather", Context.MODE_PRIVATE)

    /** A fresh or recently saved forecast. Throws if there is neither. */
    suspend fun forecast(place: Place): Weather = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val query = String.format(Locale.US, "lat=%.2f&lon=%.2f", place.latitude, place.longitude)
        val saved = cache.getString("json", null)?.takeIf { cache.getString("query", null) == query }
        val age = now - cache.getLong("fetched", 0)
        if (saved != null && age in 0 until FRESH_FOR) return@withContext WeatherParser.parse(saved, now)

        try {
            val json = download("$ENDPOINT?$query")
            val weather = WeatherParser.parse(json, now)
            cache.edit().putString("json", json).putString("query", query).putLong("fetched", now).apply()
            weather
        } catch (e: Exception) {
            // Offline: yesterday's forecast still covers today.
            if (saved == null || age > USABLE_FOR) throw e
            WeatherParser.parse(saved, now)
        }
    }

    private fun download(address: String): String {
        val connection = URL(address).openConnection() as HttpURLConnection
        return try {
            connection.connectTimeout = 10_000
            connection.readTimeout = 10_000
            check(connection.responseCode == HttpURLConnection.HTTP_OK) { "HTTP ${connection.responseCode}" }
            connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        const val ENDPOINT = "https://aurora-empire.vercel.app/api/weather"
        val FRESH_FOR = TimeUnit.HOURS.toMillis(1)
        val USABLE_FOR = TimeUnit.HOURS.toMillis(24)
    }
}
