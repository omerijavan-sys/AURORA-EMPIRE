package ke.co.primegramx.studio

import android.content.Context
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.data.StudioDatabase
import ke.co.primegramx.studio.data.TemplateRepository
import ke.co.primegramx.studio.export.ExportController
import ke.co.primegramx.studio.export.Exporter
import ke.co.primegramx.studio.export.Gallery
import ke.co.primegramx.studio.media.FrameStrip
import ke.co.primegramx.studio.media.Imports
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.media.SoundReader
import ke.co.primegramx.studio.primegram.PrimegramAccount
import ke.co.primegramx.studio.primegram.PrimegramMusic
import ke.co.primegramx.studio.songs.CommonsMusic
import ke.co.primegramx.studio.songs.MadeSongs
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

    val templates = TemplateRepository(database.templates(), projects)

    val media = MediaAccess(context.applicationContext)

    val frames = FrameStrip(context.applicationContext)

    val sound = SoundReader(context.applicationContext)

    /** Videos other apps have shared to Studio. */
    val imports = Imports(context.applicationContext)

    /** Songs shared on Primegram. The ones chosen are kept out of the phone's backups. */
    val primegram = PrimegramMusic(File(context.noBackupFilesDir, "primegram"))

    /** Free songs from Wikimedia Commons. */
    val freeSongs = CommonsMusic(File(context.noBackupFilesDir, "free-songs"))

    /** Songs Aurora's song maker has made on this phone. */
    val madeSongs = MadeSongs(File(context.noBackupFilesDir, "made-songs"))

    /** Deletes the songs Studio holds that no project or template uses. */
    suspend fun tidySongs(used: Set<String>) {
        primegram.keepOnly(used)
        freeSongs.keepOnly(used)
        madeSongs.keepOnly(used)
    }

    /** "Sign in with Primegram", used by AI edit. The key is kept out of the phone's backups. */
    val account = PrimegramAccount(File(context.noBackupFilesDir, "primegram-account.json"))

    /** For work that must finish even after its screen has gone, such as saving. */
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    val exports = ExportController(
        context = context.applicationContext,
        exporter = Exporter(context.applicationContext),
        gallery = Gallery(context.applicationContext),
        scope = scope,
    )
}
