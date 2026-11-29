package ke.co.primegramx.launcher

import android.app.Application

class AuroraApp : Application() {
    /** Built on first use, so process start stays cheap. */
    val container: AppContainer by lazy { AppContainer(this) }
}
