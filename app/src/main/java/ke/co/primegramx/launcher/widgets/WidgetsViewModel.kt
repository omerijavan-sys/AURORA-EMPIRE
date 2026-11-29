package ke.co.primegramx.launcher.widgets

import android.view.KeyEvent
import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ke.co.primegramx.launcher.AppContainer
import ke.co.primegramx.launcher.AuroraApp
import ke.co.primegramx.launcher.data.Place
import ke.co.primegramx.launcher.data.db.TodoEntity
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@Immutable
sealed interface WeatherState {
    data object NoPlace : WeatherState
    data object Loading : WeatherState
    data object Failed : WeatherState
    data class Ready(val place: String, val weather: Weather) : WeatherState
}

@Immutable
data class CalendarState(val hasPermission: Boolean = false, val events: List<CalendarEvent> = emptyList())

class WidgetsViewModel(private val container: AppContainer) : ViewModel() {

    private val _weather = MutableStateFlow<WeatherState>(WeatherState.NoPlace)
    val weather: StateFlow<WeatherState> = _weather.asStateFlow()

    private val _calendar = MutableStateFlow(CalendarState())
    val calendar: StateFlow<CalendarState> = _calendar.asStateFlow()

    private val _musicPlaying = MutableStateFlow(false)
    val musicPlaying: StateFlow<Boolean> = _musicPlaying.asStateFlow()

    val todos: StateFlow<List<TodoEntity>> = container.database.todoDao().observeAll()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(1_000), emptyList())

    private var weatherJob: Job? = null

    /** Called when the home screen appears and when the chosen place changes. */
    fun refreshWeather(place: Place?) {
        weatherJob?.cancel()
        if (place == null) {
            _weather.value = WeatherState.NoPlace
            return
        }
        if (_weather.value !is WeatherState.Ready) _weather.value = WeatherState.Loading
        weatherJob = viewModelScope.launch {
            _weather.value = try {
                WeatherState.Ready(place.name, container.weather.forecast(place))
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                WeatherState.Failed
            }
        }
    }

    fun refreshDevice() {
        viewModelScope.launch {
            _calendar.value = CalendarState(container.calendar.hasPermission(), container.calendar.upcoming())
        }
        _musicPlaying.value = container.media.isPlaying()
    }

    fun mediaKey(code: Int) {
        container.media.press(code)
        viewModelScope.launch {
            // Players take a moment to start or stop.
            delay(600)
            _musicPlaying.value = container.media.isPlaying()
        }
    }

    fun playPause() = mediaKey(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)

    fun next() = mediaKey(KeyEvent.KEYCODE_MEDIA_NEXT)

    fun previous() = mediaKey(KeyEvent.KEYCODE_MEDIA_PREVIOUS)

    fun addTodo(text: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return
        viewModelScope.launch { container.database.todoDao().insert(TodoEntity(text = trimmed)) }
    }

    fun setTodoDone(todo: TodoEntity, done: Boolean) {
        viewModelScope.launch { container.database.todoDao().setDone(todo.id, done) }
    }

    fun deleteTodo(todo: TodoEntity) {
        viewModelScope.launch { container.database.todoDao().delete(todo.id) }
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { WidgetsViewModel((this[APPLICATION_KEY] as AuroraApp).container) }
        }
    }
}
