package ke.co.primegramx.launcher.data

/** Which apps may be shown. Pure Kotlin so it can be unit tested. */
object AppFilter {
    /**
     * Hidden apps never show. In Focus Mode only Work apps show, plus the [essentials]
     * (phone and settings), so the phone stays usable.
     */
    fun <T> visible(
        apps: List<T>,
        key: (T) -> String,
        packageName: (T) -> String,
        category: (T) -> AppCategory,
        hidden: Set<String>,
        focus: Boolean,
        essentials: Set<String>,
    ): List<T> = apps.filter { app ->
        key(app) !in hidden && (!focus || category(app) == AppCategory.Work || packageName(app) in essentials)
    }
}
