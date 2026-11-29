package ke.co.primegramx.launcher.privacy

/** Slows down guessing: after five wrong PINs, wait half a minute. */
class PinLock(private val now: () -> Long) {
    private var failures = 0
    private var lockedUntil = 0L

    /** Whole seconds until another try is allowed, or zero. */
    fun secondsLocked(): Int = ((lockedUntil - now() + 999) / 1000).coerceAtLeast(0).toInt()

    fun failed() {
        failures++
        if (failures >= ATTEMPTS) {
            failures = 0
            lockedUntil = now() + WAIT_MILLIS
        }
    }

    fun succeeded() {
        failures = 0
        lockedUntil = 0
    }

    private companion object {
        const val ATTEMPTS = 5
        const val WAIT_MILLIS = 30_000L
    }
}
