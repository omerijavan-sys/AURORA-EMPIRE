package ke.co.primegramx.launcher.system

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Intent
import android.view.accessibility.AccessibilityEvent

/**
 * Android only lets an ordinary app lock the screen through an accessibility service.
 * This one subscribes to no events and cannot read the screen.
 */
class LockScreenService : AccessibilityService() {
    override fun onServiceConnected() {
        instance = this
    }

    override fun onUnbind(intent: Intent?): Boolean {
        instance = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit

    override fun onInterrupt() = Unit

    companion object {
        // Cleared in onUnbind and onDestroy, so the service is never leaked.
        @SuppressLint("StaticFieldLeak")
        @Volatile
        private var instance: LockScreenService? = null

        fun lockScreen(): Boolean = instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN) ?: false

        fun openNotifications(): Boolean = instance?.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS) ?: false
    }
}
