package ke.co.primegramx.studio.songs

import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.roundToInt

/** Writes [sound] as an ordinary 16-bit stereo WAV file, which every phone and editor can play. */
fun writeWav(sound: Sound, out: OutputStream) {
    val data = sound.left.size * 4
    val head = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    head.put("RIFF".toByteArray()).putInt(36 + data).put("WAVE".toByteArray())
    head.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(2)
    head.putInt(sound.rate).putInt(sound.rate * 4).putShort(4).putShort(16)
    head.put("data".toByteArray()).putInt(data)
    out.write(head.array())
    val block = ByteBuffer.allocate(16 * 1024).order(ByteOrder.LITTLE_ENDIAN)
    fun sample(value: Float) = (value.coerceIn(-1f, 1f) * Short.MAX_VALUE).roundToInt().toShort()
    for (i in sound.left.indices) {
        block.putShort(sample(sound.left[i])).putShort(sample(sound.right[i]))
        if (!block.hasRemaining()) {
            out.write(block.array())
            block.clear()
        }
    }
    out.write(block.array(), 0, block.position())
}
