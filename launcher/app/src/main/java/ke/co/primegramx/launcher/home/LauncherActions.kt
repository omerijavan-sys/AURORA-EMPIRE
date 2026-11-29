package ke.co.primegramx.launcher.home

import android.content.pm.ShortcutInfo
import android.graphics.Rect
import android.graphics.drawable.Drawable
import androidx.compose.runtime.Stable
import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.AppInfo
import ke.co.primegramx.launcher.data.GestureKind

/** The screens above the home screen. [Search] is the app drawer with the keyboard open. */
enum class Screen { Home, Drawer, Search, Settings, ScreenTime, HiddenApps }

/** Everything the screens can ask the launcher to do. MainActivity implements it. */
@Stable
interface LauncherActions {
    fun launch(app: AppInfo, iconBounds: Rect)
    fun addToHome(app: AppInfo)
    fun removeFromHome(app: AppInfo)
    fun moveOnHome(app: AppInfo, cell: Int)
    fun openAppInfo(app: AppInfo)
    fun uninstall(app: AppInfo)
    fun hide(app: AppInfo)
    fun unhide(app: AppInfo)
    fun moveToFolder(app: AppInfo, category: AppCategory)
    suspend fun shortcuts(app: AppInfo): List<ShortcutInfo>
    suspend fun shortcutIcon(shortcut: ShortcutInfo): Drawable?
    fun startShortcut(shortcut: ShortcutInfo)

    fun show(screen: Screen)
    fun gesture(kind: GestureKind)
    fun openHomeMenu()
    fun toggleFocus()
    fun setAsDefaultLauncher()
    fun openUsageAccess()
    fun dismissUsageHint()
}
