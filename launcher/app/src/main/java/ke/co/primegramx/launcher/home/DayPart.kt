package ke.co.primegramx.launcher.home

/** The three looks of the wallpaper. */
enum class DayPart(val greeting: String) {
    Morning("Good morning"),
    Afternoon("Good afternoon"),
    Night("Good evening");

    companion object {
        /** Morning is 05:00 to 11:59, afternoon 12:00 to 17:59, night the rest. */
        fun of(hour: Int): DayPart = when (hour) {
            in 5..11 -> Morning
            in 12..17 -> Afternoon
            else -> Night
        }
    }
}
