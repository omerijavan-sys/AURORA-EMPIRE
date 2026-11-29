package ke.co.primegramx.launcher

import ke.co.primegramx.launcher.data.GridMath
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GridMathTest {
    @Test
    fun `finds the cell under a point`() {
        assertEquals(0, GridMath.cellAt(10f, 10f, 100f, 100f))
        assertEquals(6, GridMath.cellAt(250f, 150f, 100f, 100f))
        assertEquals(19, GridMath.cellAt(399f, 499f, 100f, 100f))
    }

    @Test
    fun `points outside the grid stick to the edge`() {
        assertEquals(0, GridMath.cellAt(-50f, -50f, 100f, 100f))
        assertEquals(19, GridMath.cellAt(5000f, 5000f, 100f, 100f))
    }

    @Test
    fun `moving to an empty cell keeps the others`() {
        assertEquals(mapOf("a" to 5, "b" to 1), GridMath.move(mapOf("a" to 0, "b" to 1), "a", 5))
    }

    @Test
    fun `moving onto an icon swaps them`() {
        assertEquals(mapOf("a" to 1, "b" to 0), GridMath.move(mapOf("a" to 0, "b" to 1), "a", 1))
    }

    @Test
    fun `impossible moves change nothing`() {
        val cells = mapOf("a" to 0)
        assertEquals(cells, GridMath.move(cells, "missing", 3))
        assertEquals(cells, GridMath.move(cells, "a", GridMath.CELLS))
        assertEquals(cells, GridMath.move(cells, "a", -1))
    }

    @Test
    fun `new icons take the first gap`() {
        assertEquals(0, GridMath.firstFreeCell(emptyList()))
        assertEquals(1, GridMath.firstFreeCell(listOf(0, 2)))
        assertNull(GridMath.firstFreeCell((0 until GridMath.CELLS).toList()))
    }
}
