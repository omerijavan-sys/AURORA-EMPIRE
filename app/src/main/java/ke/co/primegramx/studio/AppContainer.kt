package ke.co.primegramx.studio

import android.content.Context
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.data.StudioDatabase
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.media.SoundReader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File

class AppContainer(context: Context) {
    private val database = StudioDatabase.create(context)

    val projects = ProjectRepository(
        dao = database.projects(),
        thumbnails = File(context.filesDir, "thumbnails"),
    )

    val media = MediaAccess(context.applicationContext)

    val frames = FrameStrip(context.applicationContext)

    val sound = SoundReader(context.applicationContext)

    /** For work that must finish even after its screen has gone, such as saving. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
}
