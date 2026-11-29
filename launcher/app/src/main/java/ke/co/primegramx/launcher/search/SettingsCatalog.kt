package ke.co.primegramx.launcher.search

/** A page of the launcher that search can open. */
enum class LauncherPage { Settings, ScreenTime, HiddenApps }

/** A settings screen search can find: either an Android settings [action] or a launcher [page]. */
data class SettingEntry(
    val title: String,
    val keywords: String,
    val action: String? = null,
    val page: LauncherPage? = null,
)

object SettingsCatalog {
    private fun android(title: String, action: String, keywords: String = "") =
        SettingEntry(title, keywords, action = "android.settings.$action")

    val entries: List<SettingEntry> = listOf(
        SettingEntry("Launcher settings", "aurora theme icons gestures widgets", page = LauncherPage.Settings),
        SettingEntry("Screen time", "usage limit digital wellbeing", page = LauncherPage.ScreenTime),
        SettingEntry("Hidden apps", "private vault pin", page = LauncherPage.HiddenApps),
        android("Wi-Fi", "WIFI_SETTINGS", "wifi internet network wlan"),
        android("Bluetooth", "BLUETOOTH_SETTINGS", "pair devices headphones"),
        android("Mobile network", "DATA_ROAMING_SETTINGS", "roaming sim cellular"),
        android("Data usage", "DATA_USAGE_SETTINGS", "mobile data bundles"),
        android("Airplane mode", "AIRPLANE_MODE_SETTINGS", "flight"),
        android("Network and internet", "WIRELESS_SETTINGS", "hotspot tethering vpn"),
        android("Display", "DISPLAY_SETTINGS", "brightness screen dark mode font"),
        android("Sound", "SOUND_SETTINGS", "volume ringtone vibration"),
        android("Battery saver", "BATTERY_SAVER_SETTINGS", "power"),
        android("Storage", "INTERNAL_STORAGE_SETTINGS", "space memory"),
        android("Apps", "APPLICATION_SETTINGS", "applications uninstall permissions"),
        android("Default apps", "MANAGE_DEFAULT_APPS_SETTINGS", "browser launcher home"),
        android("Home app", "HOME_SETTINGS", "default launcher"),
        android("Location", "LOCATION_SOURCE_SETTINGS", "gps"),
        android("Security", "SECURITY_SETTINGS", "lock password fingerprint"),
        android("Privacy", "PRIVACY_SETTINGS", "permissions"),
        android("Accessibility", "ACCESSIBILITY_SETTINGS", "talkback services"),
        android("Usage access", "USAGE_ACCESS_SETTINGS", "screen time permission"),
        android("Date and time", "DATE_SETTINGS", "clock timezone"),
        android("Language", "LOCALE_SETTINGS", "region"),
        android("Keyboard", "INPUT_METHOD_SETTINGS", "typing input"),
        android("NFC", "NFC_SETTINGS", "contactless"),
        android("About phone", "DEVICE_INFO_SETTINGS", "version model"),
    )

    fun search(query: String, limit: Int = 4): List<SettingEntry> {
        if (query.trim().length < 2) return emptyList()
        return entries
            .map { entry ->
                // A match on the title counts for more than one on the keywords.
                val title = SearchRanker.score(entry.title, query)
                val words = SearchRanker.normalize(entry.keywords).split(' ')
                val keyword = if (words.any { it.startsWith(SearchRanker.normalize(query).trim()) }) 350 else 0
                entry to maxOf(title, keyword)
            }
            .filter { it.second > 0 }
            .sortedByDescending { it.second }
            .take(limit)
            .map { it.first }
    }
}
