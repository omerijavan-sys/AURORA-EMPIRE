package ke.co.primegramx.studio

import ke.co.primegramx.studio.songs.MadeSongs
import ke.co.primegramx.studio.songs.SongIdea
import ke.co.primegramx.studio.songs.SongStyle
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class MadeSongsTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val folder: File by lazy { File(temporary.root, "made") }
    private val idea = SongIdea(SongStyle.POP, lengthMs = 6_000, seed = 4)

    @Test
    fun aSongIsSavedOnceAsSound() = runBlocking {
        val songs = MadeSongs(folder, spare = 0)
        val file = songs.make(idea)!!
        assertEquals(44L + 6 * 44_100 * 4, file.length())
        assertEquals("RIFF", String(file.readBytes(), 0, 4))
        val when_ = file.lastModified()
        assertEquals(file, songs.make(idea))
        assertEquals(when_, file.lastModified())
        assertNotEquals(file, songs.make(idea.copy(seed = 5)))
        assertNotEquals(file, songs.make(idea.copy(happy = false)))
        assertEquals(3, folder.list()?.size)
    }

    @Test
    fun aFullPhoneGetsNoSong() = runBlocking {
        assertNull(MadeSongs(folder, spare = Long.MAX_VALUE / 2).make(idea))
        assertEquals(emptyList<String>(), folder.list().orEmpty().toList())
    }
}
