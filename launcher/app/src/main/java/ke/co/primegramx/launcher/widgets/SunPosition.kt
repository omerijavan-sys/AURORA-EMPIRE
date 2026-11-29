package ke.co.primegramx.launcher.widgets

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

/**
 * Whether the sun is up, from the standard low-precision solar position formulae
 * (good to a minute or two). Pure Kotlin so it can be unit tested.
 */
object SunPosition {
    private const val RADIANS = PI / 180
    private const val SUNSET_ELEVATION = -0.833

    /** Height of the sun above the horizon, in degrees. */
    fun elevation(epochMillis: Long, latitude: Double, longitude: Double): Double {
        val days = epochMillis / 86_400_000.0 - 10_957.5 // since noon UTC on 1 January 2000
        val anomaly = (357.529 + 0.98560028 * days) * RADIANS
        val meanLongitude = 280.459 + 0.98564736 * days
        val eclipticLongitude = (meanLongitude + 1.915 * sin(anomaly) + 0.020 * sin(2 * anomaly)) * RADIANS
        val obliquity = (23.439 - 0.00000036 * days) * RADIANS
        val rightAscension = atan2(cos(obliquity) * sin(eclipticLongitude), cos(eclipticLongitude))
        val declination = asin(sin(obliquity) * sin(eclipticLongitude))
        val siderealDegrees = (18.697374558 + 24.06570982441908 * days) * 15
        val hourAngle = (siderealDegrees + longitude) * RADIANS - rightAscension
        val lat = latitude * RADIANS
        return asin(sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(hourAngle)) / RADIANS
    }

    fun isDaytime(epochMillis: Long, latitude: Double, longitude: Double): Boolean =
        elevation(epochMillis, latitude, longitude) > SUNSET_ELEVATION
}
