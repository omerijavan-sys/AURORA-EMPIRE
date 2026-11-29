package ke.co.primegramx.launcher.home

import android.graphics.Rect
import androidx.compose.runtime.Stable
import ke.co.primegramx.launcher.data.AppInfo

/** Everything the home screen can ask for. MainActivity implements it. */
@Stable
interface HomeActions {
    fun launch(app: AppInfo, iconBounds: Rect)
    fun addToHome(app: AppInfo)
    fun removeFromHome(app: AppInfo)
    fun moveOnHome(app: AppInfo, cell: Int)
    fun openAppInfo(app: AppInfo)
    fun uninstall(app: AppInfo)
    fun openNotifications()
    fun lockScreen()
    fun setAsDefaultLauncher()
    fun openUsageAccess()
    fun dismissUsageHint()
}
