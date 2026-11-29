package ke.co.primegramx.launcher.widgets

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Looper
import androidx.core.content.ContextCompat
import ke.co.primegramx.launcher.data.Place
import kotlin.coroutines.resume
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** Finds the place used for weather and sunset, by city name or from an approximate location. */
class PlaceFinder(private val context: Context) {

    val permission = Manifest.permission.ACCESS_COARSE_LOCATION

    fun hasPermission() =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    @Suppress("DEPRECATION") // The replacement needs Android 13.
    suspend fun byName(name: String): Place? = withContext(Dispatchers.IO) {
        runCatching {
            Geocoder(context).getFromLocationName(name.trim(), 1)?.firstOrNull()?.let { found ->
                place(found.locality ?: found.featureName ?: name.trim(), found.latitude, found.longitude)
            }
        }.getOrNull()
    }

    suspend fun current(): Place? {
        if (!hasPermission()) return null
        val location = withTimeoutOrNull(15_000) { location() } ?: return null
        return place(cityAt(location) ?: "My location", location.latitude, location.longitude)
    }

    private fun place(name: String, latitude: Double, longitude: Double) =
        Place(name, (latitude * 100).roundToInt() / 100.0, (longitude * 100).roundToInt() / 100.0)

    @Suppress("DEPRECATION")
    private suspend fun cityAt(location: Location): String? = withContext(Dispatchers.IO) {
        runCatching {
            Geocoder(context).getFromLocation(location.latitude, location.longitude, 1)?.firstOrNull()?.locality
        }.getOrNull()
    }

    @SuppressLint("MissingPermission") // Checked in current().
    private suspend fun location(): Location? {
        val manager = context.getSystemService(LocationManager::class.java)
        val providers = manager.getProviders(true)
        providers.mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
            .maxByOrNull { it.time }
            ?.let { return it }
        val provider = LocationManager.NETWORK_PROVIDER.takeIf { it in providers } ?: return null
        return suspendCancellableCoroutine { continuation ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val signal = CancellationSignal()
                continuation.invokeOnCancellation { signal.cancel() }
                manager.getCurrentLocation(provider, signal, context.mainExecutor) { continuation.resume(it) }
            } else {
                val listener = object : android.location.LocationListener {
                    override fun onLocationChanged(location: Location) {
                        if (continuation.isActive) continuation.resume(location)
                    }

                    // Required on Android 10.
                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) = Unit
                    override fun onProviderEnabled(provider: String) = Unit
                    override fun onProviderDisabled(provider: String) = Unit
                }
                continuation.invokeOnCancellation { manager.removeUpdates(listener) }
                @Suppress("DEPRECATION")
                manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
            }
        }
    }
}
