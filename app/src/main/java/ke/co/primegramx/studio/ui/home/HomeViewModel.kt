package ke.co.primegramx.studio.ui.home

import android.net.Uri
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ke.co.primegramx.studio.StudioApp
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.Clip
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.data.Template
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.data.TemplateRepository
import ke.co.primegramx.studio.export.ExportController
import ke.co.primegramx.studio.media.Imports
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.Footage
import ke.co.primegramx.studio.timeline.Timeline
import ke.co.primegramx.studio.util.nextProjectName
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID

data class HomeUiState(
    val projects: List<Project> = emptyList(),
    /** The templates the user made, newest first. */
    val templates: List<Template> = emptyList(),
    /** False until the database has answered, so "no projects" never flashes on start. */
    val loaded: Boolean = false,
) {
    val suggestedName: String get() = nextProjectName(projects.map { it.name })
}

class HomeViewModel(
    private val repository: ProjectRepository,
    private val media: MediaAccess,
    private val saved: SavedStateHandle,
    private val imports: Imports,
    private val exports: ExportController,
    private val templates: TemplateRepository,
    /** Deletes the songs Studio holds that are not among those given. */
    private val tidySongs: suspend (Set<String>) -> Unit,
) : ViewModel() {

    val state: StateFlow<HomeUiState> = repository.all
        .combine(templates.all) { projects, made -> HomeUiState(projects, made, loaded = true) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HomeUiState())

    /** Survives Android closing the app in the background. */
    val openProjectId: StateFlow<Long?> = saved.getStateFlow<Long?>(OPEN, null)

    private val mutableAdding = MutableStateFlow(false)

    /** True while videos shared by another app are being brought in. */
    val adding: StateFlow<Boolean> = mutableAdding.asStateFlow()

    private val mutableNotice = MutableStateFlow<String?>(null)

    /** Something to tell the user on the home screen, once. */
    val notice: StateFlow<String?> = mutableNotice.asStateFlow()

    private val receiving = Mutex()

    fun noticeShown() {
        mutableNotice.value = null
    }

    /**
     * Makes a new project from videos another app shared, and opens it. While a video is being
     * exported the open project stays, and this returns false: the new one waits in the list.
     */
    fun receive(videos: List<Uri>): Boolean {
        val open = !exports.busy
        if (open) closeProject()
        viewModelScope.launch {
            receiving.withLock {
                mutableAdding.value = true
                try {
                    val id = projectFrom(videos)
                    if (id != null && open && !exports.busy) openProject(id)
                } finally {
                    mutableAdding.value = false
                }
            }
        }
        return open
    }

    private suspend fun projectFrom(videos: List<Uri>): Long? {
        val results = videos.map { imports.copy(it) }
        val clips = results.filterIsInstance<Imports.Result.Copied>().mapNotNull { copy ->
            val uri = Uri.fromFile(copy.file)
            val length = media.duration(uri)
            if (length == null || length < Timeline.MIN_SOURCE_MS) {
                copy.file.delete()
                imports.settle(copy.file)
                null
            } else {
                copy.file to Clip(UUID.randomUUID().toString(), 0, 0, uri.toString(), length, 0, length)
            }
        }
        val failed = videos.size - clips.size
        if (failed > 0) {
            mutableNotice.value = when {
                results.any { it == Imports.Result.NoRoom } -> "There isn't enough free space on this phone"
                videos.size == 1 -> "That video couldn't be opened"
                failed == 1 -> "1 video couldn't be opened"
                else -> "$failed videos couldn't be opened"
            }
        }
        if (clips.isEmpty()) return null
        val aspect = media.shape(Uri.parse(clips.first().second.uri))
        val id = repository.create(repository.freeName("Shared video"), aspect, null)
        repository.save(id, Edit(clips = clips.map { it.second })) { clip, file ->
            media.savePicture(Uri.parse(clip.uri), clip.trimStartMs, file)
        }
        clips.forEach { imports.settle(it.first) }
        return id
    }

    fun openProject(id: Long) {
        saved[OPEN] = id
    }

    fun closeProject() {
        saved[OPEN] = null
    }

    fun create(name: String, aspect: AspectRatio, template: TemplateCategory?) {
        viewModelScope.launch { openProject(repository.create(name, aspect, template)) }
    }

    fun rename(id: Long, name: String) {
        viewModelScope.launch { repository.rename(id, name) }
    }

    fun duplicate(id: Long) {
        viewModelScope.launch { repository.duplicate(id) }
    }

    fun delete(id: Long) {
        viewModelScope.launch {
            repository.delete(id)
            tidy()
        }
    }

    // Templates

    fun saveTemplate(projectId: Long, name: String) {
        viewModelScope.launch {
            val saved = templates.saveFrom(projectId, name)
            mutableNotice.value = if (saved == null) {
                "Add a video to the project first"
            } else {
                "\"${saved.name}\" is now in Templates"
            }
        }
    }

    /** Makes a project from a template and the chosen videos, and opens it. */
    fun useTemplate(templateId: Long, videos: List<Uri>) {
        if (videos.isEmpty()) return
        videos.forEach(media::keep)
        viewModelScope.launch {
            receiving.withLock {
                val footage = videos.mapNotNull { uri ->
                    media.duration(uri)?.takeIf { it >= Timeline.MIN_SOURCE_MS }?.let { Footage(uri.toString(), it) }
                }
                if (footage.isEmpty()) {
                    mutableNotice.value =
                        if (videos.size == 1) "That video couldn't be opened" else "Those videos couldn't be opened"
                    return@withLock
                }
                val made = templates.make(templateId, footage) { clip, file ->
                    media.savePicture(Uri.parse(clip.uri), clip.trimStartMs, file)
                }
                if (made == null) {
                    mutableNotice.value = "That template can't be opened"
                    return@withLock
                }
                mutableNotice.value = when {
                    footage.size < videos.size -> "Some videos couldn't be opened"
                    made.shortened -> "Some videos were short, so this one is shorter than the template"
                    else -> null
                }
                if (!exports.busy) openProject(made.projectId)
            }
        }
    }

    fun renameTemplate(id: Long, name: String) {
        viewModelScope.launch { templates.rename(id, name) }
    }

    fun deleteTemplate(id: Long) {
        viewModelScope.launch {
            templates.delete(id)
            tidy()
        }
    }

    /** Lets go of the files that no project or template uses any more. */
    private suspend fun tidy() {
        val used = repository.usedUris()
        media.releaseAllExcept(used)
        imports.keepOnly(used)
        tidySongs(used)
    }

    companion object {
        private const val OPEN = "openProject"

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                val container = app.container
                HomeViewModel(
                    repository = container.projects,
                    media = container.media,
                    saved = createSavedStateHandle(),
                    imports = container.imports,
                    exports = container.exports,
                    templates = container.templates,
                    tidySongs = container::tidySongs,
                )
            }
        }
    }
}
