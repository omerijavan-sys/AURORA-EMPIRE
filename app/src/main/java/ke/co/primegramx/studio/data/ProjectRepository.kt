package ke.co.primegramx.studio.data

import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.util.copyName
import ke.co.primegramx.studio.util.nextProjectName
import ke.co.primegramx.studio.util.numberedName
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

    /** Everything on the project's timeline. */
    suspend fun contents(projectId: Long): Edit = Edit(
        clips = dao.clips(projectId),
        texts = dao.texts(projectId),
        music = dao.music(projectId),
        videoVolume = dao.find(projectId)?.videoVolume ?: 1f,
    )

    suspend fun usedUris(): Set<String> = dao.usedUris().toSet()

    suspend fun beats(uri: String): SongBeats? = dao.beats(uri)

    suspend fun saveBeats(beats: SongBeats) = dao.saveBeats(beats)

    suspend fun suggestName(): String = nextProjectName(dao.names())

    /** [base], or [base] with a number when a project already has that name. */
    suspend fun freeName(base: String): String = numberedName(base, dao.names())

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
    suspend fun save(projectId: Long, edit: Edit, picture: suspend (Clip, File) -> Boolean) {
        val project = dao.find(projectId) ?: return
        val first = edit.clips.firstOrNull()
        var path: String? = null
        if (first != null) {
            // The name says what the picture shows, so it is only made again when that changes.
            val file = File(thumbnails, "$projectId-${(first.uri + first.trimStartMs).hashCode()}.jpg")
            withContext(Dispatchers.IO) { thumbnails.mkdirs() }
            path = if (file.exists() || picture(first, file)) file.path else null
        }
        dao.saveContents(
            id = projectId,
            clips = edit.clips.mapIndexed { index, clip -> clip.copy(projectId = projectId, position = index) },
            // A text still being typed into is only kept once it says something.
            texts = edit.texts.filter { it.text.isNotBlank() }.map { it.copy(projectId = projectId) },
            music = edit.music?.copy(projectId = projectId),
            videoVolume = edit.videoVolume,
            durationMs = edit.durationMs,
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
        val contents = contents(id)
        val now = clock()
        val copy = original.copy(
            id = 0,
            name = copyName(original.name, dao.names()),
            // Each project owns its picture, so deleting one never breaks the other.
            thumbnailPath = original.thumbnailPath?.let { copyThumbnail(it) },
            createdAt = now,
            updatedAt = now,
        )
        dao.insertWithContents(
            copy,
            clips = contents.clips.map { it.copy(id = UUID.randomUUID().toString()) },
            texts = contents.texts.map { it.copy(id = UUID.randomUUID().toString()) },
            music = contents.music,
        )
    }

    suspend fun delete(id: Long) {
        val project = dao.find(id) ?: return
        // The project's clips, texts and music go with it.
        dao.delete(id)
        dao.forgetUnusedBeats()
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
