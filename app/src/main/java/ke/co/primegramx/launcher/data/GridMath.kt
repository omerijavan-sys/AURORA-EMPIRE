package ke.co.primegramx.launcher.data

/** Home screen grid rules. Pure Kotlin so they can be unit tested. */
object GridMath {
    const val COLUMNS = 4
    const val ROWS = 5
    const val CELLS = COLUMNS * ROWS

    /** The cell under a point, clamped to the grid. */
    fun cellAt(x: Float, y: Float, cellWidth: Float, cellHeight: Float): Int {
        val column = (x / cellWidth).toInt().coerceIn(0, COLUMNS - 1)
        val row = (y / cellHeight).toInt().coerceIn(0, ROWS - 1)
        return row * COLUMNS + column
    }

    /** Moves [key] to [target]. An icon already there swaps into the old cell. */
    fun move(cells: Map<String, Int>, key: String, target: Int): Map<String, Int> {
        val from = cells[key] ?: return cells
        if (target !in 0 until CELLS || target == from) return cells
        val result = cells.toMutableMap()
        cells.entries.firstOrNull { it.value == target }?.let { result[it.key] = from }
        result[key] = target
        return result
    }

    fun firstFreeCell(occupied: Collection<Int>): Int? = (0 until CELLS).firstOrNull { it !in occupied }
}
