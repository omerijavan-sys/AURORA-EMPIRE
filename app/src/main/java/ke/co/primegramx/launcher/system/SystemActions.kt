package ke.co.primegramx.launcher.system

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import ke.co.primegramx.launcher.data.AppInfo

/** Things the launcher asks Android to do. */
class SystemActions(private val context: Context) {

    // There is no public API for these panels. The calls below are what launchers commonly use;
    // if a phone blocks them, the accessibility service does the same job when enabled.
    fun openNotifications(): Boolean =
        statusBar("expandNotificationsPanel") ||
            AuroraAccessibilityService.perform(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS)

    fun openQuickSettings(): Boolean =
        statusBar("expandSettingsPanel") ||
            AuroraAccessibilityService.perform(AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS)

    @SuppressLint("WrongConstant", "PrivateApi")
    private fun statusBar(method: String): Boolean = runCatching {
        val service = context.getSystemService("statusbar")
        Class.forName("android.app.StatusBarManager").getMethod(method).invoke(service)
    }.isSuccess

    fun lockScreen(): Boolean =
        AuroraAccessibilityService.perform(AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN)

    fun openAccessibilitySettings() = open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))

    fun openUsageAccessSettings() = open(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))

    /** An Android settings screen by action name. */
    fun openSettings(action: String): Boolean = open(Intent(action))

    fun openAppDetails() = open(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
    )

    fun uninstall(app: AppInfo) = open(
        Intent(Intent.ACTION_DELETE, Uri.fromParts("package", app.packageName, null))
            .putExtra(Intent.EXTRA_USER, app.user),
    )

    fun searchWeb(query: String): Boolean = open(
        Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=" + Uri.encode(query))),
    )

    fun openUri(uri: Uri): Boolean = open(Intent(Intent.ACTION_VIEW, uri))

    fun openFile(uri: Uri, mimeType: String): Boolean = open(
        Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, mimeType)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
    )

    /** Opens the dialler with the number filled in; the user presses call. */
    fun dial(number: String): Boolean = open(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null)))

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

    private fun open(intent: Intent): Boolean =
        runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
}
