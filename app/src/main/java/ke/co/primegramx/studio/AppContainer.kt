package ke.co.primegramx.studio

import android.content.Context
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.data.StudioDatabase
import java.io.File

class AppContainer(context: Context) {
    private val database = StudioDatabase.create(context)

    val projects = ProjectRepository(
        dao = database.projects(),
        thumbnails = File(context.filesDir, "thumbnails"),
    )
}
