package ke.co.primegramx.launcher.system

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast
import ke.co.primegramx.launcher.AuroraApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Optional. Locks the screen, opens notifications, and enforces the daily limits the user sets.
 * It cannot read what is on screen. It only hears which app's window opened, and only while
 * at least one limit exists.
 */
class AuroraAccessibilityService : AccessibilityService() {
    private var scope: CoroutineScope? = null
    private var limits: Map<String, Int> = emptyMap()
    private var watching: Job? = null

    override fun onServiceConnected() {
        instance = this
        val container = (application as AuroraApp).container
        val newScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        scope?.cancel()
        scope = newScope
        newScope.launch {
            container.usage.limits.collect { current ->
                limits = current
                serviceInfo = serviceInfo?.apply {
                    eventTypes = if (current.isEmpty()) 0 else AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                }
            }
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val packageName = event?.packageName?.toString() ?: return
        // Keyboards and system panels open windows too; they don't end the watch on a limited app.
        if (packageName in limits && packageName != this.packageName) watch(packageName)
    }

    /** Sends the user home once a limited app on screen reaches its limit. */
    private fun watch(packageName: String) {
        val container = (application as AuroraApp).container
        watching?.cancel()
        watching = scope?.launch {
            while (true) {
                delay(700) // let Android's usage log catch up
                if (container.usage.foregroundPackage() != packageName) break
                val limit = limits[packageName] ?: break
                val remaining = limit * 60_000L - (container.usage.today()[packageName] ?: 0L)
                if (remaining <= 0) {
                    performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
                    Toast.makeText(
                        this@AuroraAccessibilityService,
                        "Daily limit reached for ${labelOf(packageName)}",
                        Toast.LENGTH_LONG,
                    ).show()
                    break
                }
                delay(remaining.coerceAtMost(30_000L))
            }
        }
    }

    private fun labelOf(packageName: String): String = runCatching {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
    }.getOrDefault("this app")

    override fun onUnbind(intent: Intent?): Boolean {
        release()
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        release()
        super.onDestroy()
    }

    private fun release() {
        instance = null
        scope?.cancel()
        scope = null
    }

    override fun onInterrupt() = Unit

    companion object {
        // Cleared in onUnbind and onDestroy, so the service is never leaked.
        @SuppressLint("StaticFieldLeak")
        @Volatile
        private var instance: AuroraAccessibilityService? = null

        val isRunning: Boolean get() = instance != null

        fun perform(action: Int): Boolean = instance?.performGlobalAction(action) ?: false
    }
}
