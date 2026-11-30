package ke.co.primegramx.studio.media

import android.content.Intent
import android.net.Uri
import androidx.core.content.IntentCompat

/** The most videos one share may bring. */
private const val MOST = 20

/**
 * The videos another app is sharing to Studio with [intent]; empty for every other kind of start.
 * Only content another app hands over is accepted: never a file path, and nothing under this app's
 * own name, [own].
 */
fun sharedVideos(intent: Intent?, own: String): List<Uri> {
    if (intent == null || intent.type?.startsWith("video/") != true) return emptyList()
    // Opening the app again from the recent list repeats the old intent.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return emptyList()
    val videos = when (intent.action) {
        Intent.ACTION_SEND -> listOfNotNull(
            IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java),
        )
        Intent.ACTION_SEND_MULTIPLE ->
            IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
        else -> emptyList()
    }
    return videos.filter { it.scheme == "content" && it.authority?.startsWith(own) == false }.take(MOST)
}
