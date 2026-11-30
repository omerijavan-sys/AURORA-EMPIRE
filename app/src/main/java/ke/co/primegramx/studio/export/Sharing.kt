package ke.co.primegramx.studio.export

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import ke.co.primegramx.studio.MainActivity

/** The Primegram X app. */
private const val PRIMEGRAM = "com.primegram.app"

private fun send(video: Uri): Intent =
    Intent(Intent.ACTION_SEND)
        .setType("video/mp4")
        .putExtra(Intent.EXTRA_STREAM, video)
        // Lets the app that receives it read this one video.
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        .apply { clipData = ClipData.newRawUri("video", video) }

/**
 * Opens a new post in Primegram X with the video attached. Nothing is posted until the user posts
 * it there. False when no Primegram X on this phone can take a video.
 */
fun postOnPrimegram(context: Context, video: Uri): Boolean = try {
    context.startActivity(send(video).setPackage(PRIMEGRAM))
    true
} catch (notThere: ActivityNotFoundException) {
    false
} catch (refused: SecurityException) {
    false
}

/** Offers the video to any app on the phone, except this one. */
fun shareVideo(context: Context, video: Uri) {
    val chooser = Intent.createChooser(send(video), "Share video")
        .putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(ComponentName(context, MainActivity::class.java)))
    try {
        context.startActivity(chooser)
    } catch (notThere: ActivityNotFoundException) {
        // Every phone has a share sheet; there is nothing to do on one that doesn't.
    }
}
