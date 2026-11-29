package ke.co.primegramx.studio.data

import ke.co.primegramx.studio.timeline.Timeline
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

    suspend fun find(id: Long): Project? = dao.find(id)

    suspend fun clips(projectId: Long): List<Clip> = dao.clips(projectId)

    suspend fun usedUris(): Set<String> = dao.usedUris().toSet()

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

    /**
     * Saves the timeline, the project's length and its picture.
     * [picture] writes a frame of the given clip into the given file and says whether it worked.
     */
    suspend fun saveTimeline(projectId: Long, clips: List<Clip>, picture: suspend (Clip, File) -> Boolean) {
        val project = dao.find(projectId) ?: return
        val first = clips.firstOrNull()
        var path: String? = null
        if (first != null) {
            // The name says what the picture shows, so it is only made again when that changes.
            val file = File(thumbnails, "$projectId-${(first.uri + first.trimStartMs).hashCode()}.jpg")
            withContext(Dispatchers.IO) { thumbnails.mkdirs() }
            path = if (file.exists() || picture(first, file)) file.path else null
        }
        dao.saveTimeline(
            id = projectId,
            clips = clips.mapIndexed { index, clip -> clip.copy(projectId = projectId, position = index) },
            durationMs = Timeline.duration(clips),
            thumbnailPath = path,
            now = clock(),
        )
        val old = project.thumbnailPath
        if (old != null && old != path) withContext(Dispatchers.IO) { File(old).delete() }
    }

    suspend fun rename(id: Long, name: String) {
        val clean = name.trim()
        if (clean.isNotEmpty()) dao.rename(id, clean, clock())
    }

    suspend fun duplicate(id: Long) {
        val original = dao.find(id) ?: return
        val clips = dao.clips(id)
        val now = clock()
        val copy = original.copy(
            id = 0,
            name = copyName(original.name, dao.names()),
            // Each project owns its picture, so deleting one never breaks the other.
            thumbnailPath = original.thumbnailPath?.let { copyThumbnail(it) },
            createdAt = now,
            updatedAt = now,
        )
        dao.insertWithClips(copy, clips.map { it.copy(id = UUID.randomUUID().toString()) })
    }

    suspend fun delete(id: Long) {
        val project = dao.find(id) ?: return
        // The project's clips go with it.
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
