package ke.co.primegramx.launcher.data

import android.content.ComponentName
import android.os.UserHandle
import androidx.compose.runtime.Immutable

/** One launchable activity. Work-profile copies of an app are separate entries. */
@Immutable
data class AppInfo(
    val key: String,
    val label: String,
    val component: ComponentName,
    val user: UserHandle,
    val isSystemApp: Boolean,
    val category: AppCategory,
    /** Goes up when the package changes, so its icon is loaded again. */
    val revision: Int,
) {
    val packageName: String get() = component.packageName
}
