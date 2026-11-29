package ke.co.primegramx.studio.ui.home

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ke.co.primegramx.studio.StudioApp
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.data.ProjectRepository
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.media.MediaAccess
import ke.co.primegramx.studio.util.nextProjectName
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class HomeUiState(
    val projects: List<Project> = emptyList(),
    /** False until the database has answered, so "no projects" never flashes on start. */
    val loaded: Boolean = false,
) {
    val suggestedName: String get() = nextProjectName(projects.map { it.name })
}

class HomeViewModel(
    private val repository: ProjectRepository,
    private val media: MediaAccess,
    private val saved: SavedStateHandle,
) : ViewModel() {

    val state: StateFlow<HomeUiState> = repository.all
        .map { HomeUiState(it, loaded = true) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HomeUiState())

    /** Survives Android closing the app in the background. */
    val openProjectId: StateFlow<Long?> = saved.getStateFlow<Long?>(OPEN, null)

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
            media.releaseAllExcept(repository.usedUris())
        }
    }

    companion object {
        private const val OPEN = "openProject"

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                HomeViewModel(app.container.projects, app.container.media, createSavedStateHandle())
            }
        }
    }
}
