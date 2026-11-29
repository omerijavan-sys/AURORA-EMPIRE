package ke.co.primegramx.launcher.widgets

import androidx.compose.runtime.Stable

/** What the widget stack needs from the activity. */
@Stable
interface WidgetActions {
    fun chooseCity()
    fun openEvent(eventId: Long)
    fun removeWidget(id: Int)
    fun setStackHeight(height: Int)
}
