package ke.co.primegramx.launcher.widgets

import androidx.compose.runtime.Immutable
import java.time.Instant
import org.json.JSONObject

@Immutable
data class Weather(val temperature: Double, val high: Double, val low: Double, val symbol: String) {
    val description: String get() = WeatherParser.describe(symbol)
}

/** Reads MET Norway's "compact" forecast. */
object WeatherParser {
    private const val HOUR = 3_600_000L

    fun parse(json: String, now: Long): Weather {
        val series = JSONObject(json).getJSONObject("properties").getJSONArray("timeseries")
        require(series.length() > 0) { "empty forecast" }
        val entries = (0 until series.length()).map { series.getJSONObject(it) }
        val timed = entries.map { Instant.parse(it.getString("time")).toEpochMilli() to it.getJSONObject("data") }
        // The entry for the current hour, or the first one if the forecast starts later.
        val current = (timed.lastOrNull { it.first <= now } ?: timed.first()).second
        val temperature = temperature(current)
        val nextDay = timed.filter { it.first in (now - HOUR)..(now + 24 * HOUR) }.map { temperature(it.second) }
        val symbol = listOf("next_1_hours", "next_6_hours", "next_12_hours")
            .firstNotNullOfOrNull { current.optJSONObject(it)?.optJSONObject("summary")?.optString("symbol_code") }
            .orEmpty()
        return Weather(
            temperature = temperature,
            high = nextDay.maxOrNull() ?: temperature,
            low = nextDay.minOrNull() ?: temperature,
            symbol = symbol,
        )
    }

    private fun temperature(data: JSONObject): Double =
        data.getJSONObject("instant").getJSONObject("details").getDouble("air_temperature")

    /** "partlycloudy_night" becomes "Partly cloudy". */
    fun describe(symbol: String): String {
        val name = symbol.substringBefore('_')
        return when {
            name.isEmpty() -> "Forecast"
            "thunder" in name -> "Thunderstorms"
            name == "clearsky" -> "Clear sky"
            name == "fair" -> "Mostly clear"
            name == "partlycloudy" -> "Partly cloudy"
            name == "cloudy" -> "Cloudy"
            name == "fog" -> "Fog"
            "sleet" in name -> "Sleet"
            "snow" in name -> "Snow"
            name.startsWith("heavyrain") -> "Heavy rain"
            name.startsWith("lightrain") -> "Light rain"
            "rain" in name -> "Rain"
            else -> "Forecast"
        }
    }
}
