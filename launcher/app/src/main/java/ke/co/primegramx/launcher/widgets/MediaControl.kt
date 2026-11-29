package ke.co.primegramx.launcher.widgets

import android.content.Context
import android.media.AudioManager
import android.view.KeyEvent

/** Sends the same keys a headset button does, so no special permission is needed. */
class MediaControl(context: Context) {
    private val audio = context.getSystemService(AudioManager::class.java)

    fun isPlaying(): Boolean = audio.isMusicActive

    fun press(keyCode: Int) {
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
    }
}
