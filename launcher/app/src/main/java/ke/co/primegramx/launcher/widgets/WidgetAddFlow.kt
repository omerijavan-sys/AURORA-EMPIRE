package ke.co.primegramx.launcher.widgets

import android.app.Activity
import android.appwidget.AppWidgetProviderInfo
import android.content.Intent
import android.os.Bundle

/**
 * Adding another app's widget takes up to three steps: reserve an id, ask permission to use the
 * widget, and run its own setup screen. Survives the activity being recreated in between.
 */
class WidgetAddFlow(
    private val activity: Activity,
    private val host: WidgetHost,
    private val onAdded: (id: Int) -> Unit,
    private val onFailed: (message: String) -> Unit,
) {
    private var pending = NONE

    fun save(state: Bundle) {
        state.putInt(KEY, pending)
    }

    fun restore(state: Bundle?) {
        pending = state?.getInt(KEY, NONE) ?: NONE
    }

    fun start(provider: AppWidgetProviderInfo) {
        cancel()
        runCatching {
            pending = host.allocate()
            if (host.bind(pending, provider)) {
                setUp()
            } else {
                @Suppress("DEPRECATION")
                activity.startActivityForResult(host.bindRequest(pending, provider), REQUEST_BIND)
            }
        }.onFailure {
            cancel()
            onFailed("This widget can't be added")
        }
    }

    /** Returns true if the result belonged to this flow. */
    fun onResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        if (requestCode != REQUEST_BIND && requestCode != REQUEST_SETUP) return false
        when {
            pending == NONE -> Unit
            resultCode != Activity.RESULT_OK -> cancel()
            requestCode == REQUEST_BIND -> setUp()
            else -> finish()
        }
        return true
    }

    private fun setUp() {
        val info = host.info(pending)
        if (info == null) {
            cancel()
            onFailed("This widget can't be added")
        } else if (!host.needsSetup(info)) {
            finish()
        } else if (!host.startSetup(activity, pending, REQUEST_SETUP)) {
            cancel()
            onFailed("This widget's setup screen can't be opened")
        }
    }

    private fun finish() {
        val id = pending
        pending = NONE
        onAdded(id)
    }

    private fun cancel() {
        if (pending != NONE) host.delete(pending)
        pending = NONE
    }

    private companion object {
        const val NONE = 0
        const val KEY = "pendingWidget"
        const val REQUEST_BIND = 41
        const val REQUEST_SETUP = 42
    }
}
