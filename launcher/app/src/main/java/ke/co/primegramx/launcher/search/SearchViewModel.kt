package ke.co.primegramx.launcher.search

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ke.co.primegramx.launcher.AppContainer
import ke.co.primegramx.launcher.AuroraApp
import ke.co.primegramx.launcher.data.AppInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn

@Immutable
data class SearchResults(
    /** The query these results answer. */
    val query: String = "",
    val apps: List<AppInfo> = emptyList(),
    val calculation: String? = null,
    val contacts: List<ContactResult> = emptyList(),
    val files: List<FileResult> = emptyList(),
    val settings: List<SettingEntry> = emptyList(),
    val canAskContacts: Boolean = false,
    val canAskFiles: Boolean = false,
)

/**
 * Aurora Search. App names are matched at once; contacts and files follow a moment later
 * so typing never waits for them.
 */
class SearchViewModel(private val container: AppContainer) : ViewModel() {

    /** What is in the search box. Compose state, so the text field never lags. */
    var query by mutableStateOf("")
        private set

    val contactPermissions: Array<String> get() = arrayOf(container.search.contactPermission)
    val filePermissions: Array<String> get() = container.search.filePermissions

    private val queries = MutableStateFlow("")
    private val permissionChanges = MutableStateFlow(0)

    fun onQueryChange(value: String) {
        query = value
        queries.value = value
    }

    fun onPermissionsChanged() {
        permissionChanges.value++
    }

    private data class Found(val query: String, val contacts: List<ContactResult>, val files: List<FileResult>)

    @OptIn(ExperimentalCoroutinesApi::class)
    private val onPhone = combine(queries, permissionChanges) { query, _ -> query.trim() }
        .flatMapLatest { query ->
            flow {
                if (query.length >= 2) {
                    delay(150) // wait for a pause in typing
                    emit(Found(query, container.search.contacts(query), container.search.files(query)))
                }
            }.onStart { emit(Found(query, emptyList(), emptyList())) }
        }

    val results: StateFlow<SearchResults> = combine(
        queries,
        container.library.visible,
        container.database.usageDao().observeAll(),
        onPhone,
    ) { raw, apps, counts, found ->
        val query = raw.trim()
        if (query.isEmpty()) return@combine SearchResults()
        val launches = counts.associate { it.appKey to it.count }
        val current = found.query == query
        SearchResults(
            query = query,
            apps = SearchRanker.rank(apps, query, { it.label }, { launches[it.key] ?: 0 }).take(8),
            calculation = Calculator.evaluate(query),
            contacts = if (current) found.contacts else emptyList(),
            files = if (current) found.files else emptyList(),
            settings = SettingsCatalog.search(query),
            canAskContacts = !container.search.canReadContacts(),
            canAskFiles = !container.search.canReadFiles(),
        )
    }
        .flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(1_000), SearchResults())

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { SearchViewModel((this[APPLICATION_KEY] as AuroraApp).container) }
        }
    }
}
