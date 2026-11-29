package ke.co.primegramx.studio.data

import ke.co.primegramx.studio.util.copyName
import ke.co.primegramx.studio.util.nextProjectName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.UUID

/** The only place that changes projects and the files that belong to them. */
class ProjectRepository(
    private val dao: ProjectDao,
    private val thumbnails: File,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    val all: Flow<List<Project>> = dao.observeAll()

    suspend fun suggestName(): String = nextProjectName(dao.names())

    suspend fun create(name: String, aspect: AspectRatio, template: TemplateCategory?): Long {
        val now = clock()
        return dao.insert(
            Project(
                name = name.trim().ifEmpty { suggestName() },
                aspect = aspect,
                template = template,
                createdAt = now,
                updatedAt = now,
            )
        )
    }

    suspend fun rename(id: Long, name: String) {
        val clean = name.trim()
        if (clean.isNotEmpty()) dao.rename(id, clean, clock())
    }

    suspend fun duplicate(id: Long) {
        val original = dao.find(id) ?: return
        val now = clock()
        dao.insert(
            original.copy(
                id = 0,
                name = copyName(original.name, dao.names()),
                // Each project owns its picture, so deleting one never breaks the other.
                thumbnailPath = original.thumbnailPath?.let { copyThumbnail(it) },
                createdAt = now,
                updatedAt = now,
            )
        )
    }

    suspend fun delete(id: Long) {
        val project = dao.find(id) ?: return
        dao.delete(id)
        withContext(Dispatchers.IO) { project.thumbnailPath?.let { File(it).delete() } }
    }

    private suspend fun copyThumbnail(path: String): String? = withContext(Dispatchers.IO) {
        try {
            thumbnails.mkdirs()
            File(path).copyTo(File(thumbnails, "${UUID.randomUUID()}.jpg")).path
        } catch (missing: IOException) {
            null
        }
    }
}
