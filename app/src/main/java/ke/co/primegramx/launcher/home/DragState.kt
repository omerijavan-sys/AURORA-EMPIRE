package ke.co.primegramx.launcher.home

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset

/**
 * The icon being dragged. [offset] and [targetCell] are only read during layout
 * or in coroutines, so moving a finger does not recompose the screen.
 */
@Stable
class DragState {
    var key by mutableStateOf<String?>(null)
        private set
    var isMoving by mutableStateOf(false)
    var offset by mutableStateOf(Offset.Zero)
    var targetCell by mutableIntStateOf(0)
    var isOverRemove by mutableStateOf(false)

    fun start(key: String, cell: Int) {
        reset()
        targetCell = cell
        this.key = key
    }

    fun reset() {
        key = null
        isMoving = false
        offset = Offset.Zero
        isOverRemove = false
    }
}
