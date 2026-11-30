package ke.co.primegramx.studio.songs

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import java.io.File

/** The songs Aurora has made on this phone. */
class MadeSongs(folder: File, spare: Long = SongFolder.SPARE) {
    private val kept = SongFolder(folder, spare = spare)

    /** Makes the song, which takes a few seconds. Null when the phone has no room for it. */
    suspend fun make(idea: SongIdea): File? = withContext(Dispatchers.Default) {
        val name = with(idea) { "aurora-${style.name.lowercase()}-${if (happy) "happy" else "moody"}-$bpm-$lengthMs-$seed.wav" }
        val caller = currentCoroutineContext()
        val sound = Composer.make(idea) { !caller.isActive } ?: return@withContext null
        kept.create(name, 44L + sound.left.size * 4L) { file ->
            file.outputStream().use { writeWav(sound, it) }
        }
    }

    /** The song is now part of a project, or has been given up. */
    fun settle(file: File) = kept.settle(file)

    fun discard(file: File) = kept.discard(file)

    suspend fun keepOnly(used: Set<String>) = kept.keepOnly(used)
}
