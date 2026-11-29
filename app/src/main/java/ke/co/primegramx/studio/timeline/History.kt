package ke.co.primegramx.studio.timeline

/** Undo and redo. Remember the state from before each change. */
class History<T>(private val limit: Int = 60) {
    private val past = ArrayDeque<T>()
    private val future = ArrayDeque<T>()

    val canUndo: Boolean get() = past.isNotEmpty()
    val canRedo: Boolean get() = future.isNotEmpty()

    fun record(before: T) {
        past.addLast(before)
        if (past.size > limit) past.removeFirst()
        future.clear()
    }

    fun undo(current: T): T? = past.removeLastOrNull()?.also { future.addLast(current) }

    fun redo(current: T): T? = future.removeLastOrNull()?.also { past.addLast(current) }
}
