package ke.co.primegramx.launcher.system

import android.annotation.SuppressLint
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import ke.co.primegramx.launcher.data.AppInfo

/** Things the launcher asks Android to do. */
class SystemActions(private val context: Context) {

    // There is no public API for this. The call below is what launchers commonly use;
    // if a phone blocks it, the accessibility service does the same job when enabled.
    @SuppressLint("WrongConstant", "PrivateApi")
    fun openNotifications(): Boolean = runCatching {
        val statusBar = context.getSystemService("statusbar")
        Class.forName("android.app.StatusBarManager").getMethod("expandNotificationsPanel").invoke(statusBar)
    }.isSuccess || LockScreenService.openNotifications()

    fun lockScreen(): Boolean = LockScreenService.lockScreen()

    fun openAccessibilitySettings() = open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))

    fun openUsageAccessSettings() = open(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))

    fun uninstall(app: AppInfo) = open(
        Intent(Intent.ACTION_DELETE, Uri.fromParts("package", app.packageName, null))
            .putExtra(Intent.EXTRA_USER, app.user),
    )

    fun isDefaultLauncher(): Boolean =
        context.getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_HOME)

    /** Android's "make this your home app" dialog, or null if the phone doesn't offer it. */
    fun defaultLauncherRequest(): Intent? {
        val roles = context.getSystemService(RoleManager::class.java)
        return if (roles.isRoleAvailable(RoleManager.ROLE_HOME)) {
            roles.createRequestRoleIntent(RoleManager.ROLE_HOME)
        } else {
            null
        }
    }

    private fun open(intent: Intent) {
        runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}
