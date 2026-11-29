package ke.co.primegramx.launcher.data

/** Chooses the dock apps. Pure Kotlin so it can be unit tested. */
object DockRanker {
    const val SIZE = 5

    /**
     * Screen time comes first. Without usage access it counts launches made from
     * this launcher, then falls back to the default apps and finally any app.
     */
    fun <T> pick(
        apps: List<T>,
        screenTimeMillis: (T) -> Long,
        launchCount: (T) -> Int,
        defaults: List<T>,
        size: Int = SIZE,
    ): List<T> {
        val byTime = apps.filter { screenTimeMillis(it) > 0 }.sortedByDescending(screenTimeMillis)
        val byLaunches = apps.filter { launchCount(it) > 0 }.sortedByDescending(launchCount)
        return (byTime + byLaunches + defaults + apps).distinct().take(size)
    }
}
