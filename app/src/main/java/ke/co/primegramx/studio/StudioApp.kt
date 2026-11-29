package ke.co.primegramx.studio

import android.app.Application

class StudioApp : Application() {
    /** Shared objects, created when first used so the app starts quickly. */
    val container by lazy { AppContainer(this) }
}
