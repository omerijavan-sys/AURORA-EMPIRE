package ke.co.primegramx.studio.data

import ke.co.primegramx.studio.timeline.Footage
import ke.co.primegramx.studio.timeline.Templates
import ke.co.primegramx.studio.util.numberedName
import kotlinx.coroutines.flow.Flow
import java.io.File
import java.util.UUID

/** The templates the user made, and the projects made from them. */
class TemplateRepository(
    private val dao: TemplateDao,
    private val projects: ProjectRepository,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    val all: Flow<List<Template>> = dao.observeAll()

    /** A project made from a template. [shortened] is true when a video was too short for its place. */
    data class Made(val projectId: Long, val shortened: Boolean)

    /** Saves the project as a template. Null when it has no videos to take the shape from. */
    suspend fun saveFrom(projectId: Long, name: String): Template? {
        val project = projects.find(projectId) ?: return null
        val contents = projects.contents(projectId)
        if (contents.clips.isEmpty()) return null
        val recipe = Templates.recipe(contents)
        val template = Template(
            name = numberedName(name.trim().ifEmpty { project.name }, dao.names()),
            aspect = project.aspect,
            slots = recipe.slots.size,
            durationMs = recipe.durationMs,
            musicUri = recipe.music?.uri,
            recipe = TemplateJson.write(recipe),
            createdAt = clock(),
        )
        return template.copy(id = dao.insert(template))
    }

    /**
     * Makes a new project from a template and these videos. Null when the template is gone or can't
     * be read. [picture] is the one [ProjectRepository.save] asks for.
     */
    suspend fun make(templateId: Long, videos: List<Footage>, picture: suspend (Clip, File) -> Boolean): Made? {
        val template = dao.find(templateId) ?: return null
        val recipe = TemplateJson.read(template.recipe) ?: return null
        if (videos.isEmpty()) return null
        val filled = Templates.fill(recipe, videos) { UUID.randomUUID().toString() }
        val id = projects.create(projects.freeName(template.name), template.aspect, null)
        projects.save(id, filled.edit, picture)
        return Made(id, filled.shortened)
    }

    suspend fun rename(id: Long, name: String) {
        val clean = name.trim()
        if (clean.isNotEmpty()) dao.rename(id, clean)
    }

    suspend fun delete(id: Long) = dao.delete(id)
}
