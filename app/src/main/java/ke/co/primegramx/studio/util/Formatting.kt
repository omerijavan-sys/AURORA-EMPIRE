package ke.co.primegramx.studio.util

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

/** 0:07, 1:05 or 1:02:03. */
fun formatDuration(ms: Long): String {
    val total = ms.coerceAtLeast(0) / 1000
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    return if (hours > 0) {
        String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
    } else {
        String.format(Locale.US, "%d:%02d", minutes, seconds)
    }
}

/** The words that follow "Edited". */
fun editedAgo(then: Long, now: Long, zone: ZoneId = ZoneId.systemDefault()): String {
    val minutes = (now - then).coerceAtLeast(0) / 60_000
    val thenDay = Instant.ofEpochMilli(then).atZone(zone).toLocalDate()
    val days = ChronoUnit.DAYS.between(thenDay, Instant.ofEpochMilli(now).atZone(zone).toLocalDate())
    return when {
        minutes < 1 -> "just now"
        minutes < 60 -> "$minutes min ago"
        minutes < 24 * 60 -> "${minutes / 60} h ago"
        days <= 1 -> "yesterday"
        days < 7 -> "$days days ago"
        else -> "on " + thenDay.format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.US))
    }
}

/** "Project 1", then one higher than the highest number in use. */
fun nextProjectName(existing: Collection<String>): String {
    val highest = existing.mapNotNull { name ->
        Regex("""Project (\d{1,6})""").matchEntire(name)?.groupValues?.get(1)?.toInt()
    }.maxOrNull() ?: 0
    return "Project ${highest + 1}"
}

/** "Shared video", then "Shared video 2". */
fun numberedName(base: String, existing: Collection<String>): String {
    if (base !in existing) return base
    return generateSequence(2) { it + 1 }.map { "$base $it" }.first { it !in existing }
}

/** "Holiday copy", then "Holiday copy 2". */
fun copyName(name: String, existing: Collection<String>): String {
    val base = name.replace(Regex(""" copy( \d+)?$"""), "") + " copy"
    if (base !in existing) return base
    return generateSequence(2) { it + 1 }.map { "$base $it" }.first { it !in existing }
}

/** 0:03.2, for the editor where tenths of a second matter. */
fun formatPrecise(ms: Long): String {
    val tenths = ms.coerceAtLeast(0) / 100
    return String.format(Locale.US, "%d:%02d.%d", tenths / 600, (tenths / 10) % 60, tenths % 10)
}

/** 1x, 0.5x or 2.25x. */
fun formatSpeed(speed: Float): String =
    String.format(Locale.US, "%.2f", speed).trimEnd('0').trimEnd('.') + "x"
