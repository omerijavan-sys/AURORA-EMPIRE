package ke.co.primegramx.launcher

import ke.co.primegramx.launcher.home.DayPart
import org.junit.Assert.assertEquals
import org.junit.Test

class DayPartTest {
    @Test
    fun `changes at five, noon and six`() {
        assertEquals(DayPart.Night, DayPart.of(4))
        assertEquals(DayPart.Morning, DayPart.of(5))
        assertEquals(DayPart.Morning, DayPart.of(11))
        assertEquals(DayPart.Afternoon, DayPart.of(12))
        assertEquals(DayPart.Afternoon, DayPart.of(17))
        assertEquals(DayPart.Night, DayPart.of(18))
        assertEquals(DayPart.Night, DayPart.of(0))
    }
}
