package ke.co.primegramx.launcher.data

enum class AppCategory(val title: String) {
    Social("Social"),
    Games("Games"),
    Work("Work"),
    Finance("Finance"),
    Media("Media"),
    Other("Other");

    companion object {
        /** The folders shown in the app drawer. */
        val folders = listOf(Social, Games, Work, Finance, Media)
    }
}

/**
 * Sorts apps into folders: well-known apps first, then what the app says about itself,
 * then words in its name. People can move any app, so a wrong guess is easy to fix.
 * Pure Kotlin so it can be unit tested.
 */
object Categorizer {
    // The values of ApplicationInfo.category.
    private const val ANDROID_GAME = 0
    private const val ANDROID_AUDIO = 1
    private const val ANDROID_VIDEO = 2
    private const val ANDROID_IMAGE = 3
    private const val ANDROID_SOCIAL = 4
    private const val ANDROID_PRODUCTIVITY = 7

    private val known: List<Pair<AppCategory, List<String>>> = listOf(
        AppCategory.Finance to listOf(
            "com.safaricom.mpesa", "com.safaricom.mysafaricom", "ke.co.equitybank", "com.equitybank", "com.kcb",
            "com.coopbank", "com.paypal", "com.binance", "com.google.android.apps.walletnfcrel",
            "com.google.android.apps.nbu.paisa", "com.samsung.android.spay", "com.wave", "com.remitly",
            "com.transferwise", "com.revolut",
        ),
        AppCategory.Social to listOf(
            "com.whatsapp", "com.facebook", "com.instagram", "com.twitter", "com.snapchat", "com.zhiliaoapp",
            "com.ss.android.ugc", "org.telegram", "com.discord", "org.thoughtcrime.securesms", "com.reddit",
            "com.pinterest", "com.tencent.mm", "com.viber", "com.imo.android", "com.primegram",
            "ke.co.primegramx.vibecheck",
        ),
        AppCategory.Work to listOf(
            "com.google.android.gm", "com.google.android.apps.docs", "com.google.android.calendar",
            "com.google.android.keep", "com.google.android.apps.meetings", "com.google.android.apps.tachyon",
            "com.google.android.apps.tasks", "com.microsoft.office", "com.microsoft.teams", "com.microsoft.skydrive",
            "com.microsoft.todos", "com.Slack", "us.zoom", "com.linkedin.android", "notion.id", "com.trello",
            "com.asana", "com.dropbox", "com.adobe.reader", "cn.wps",
        ),
        AppCategory.Media to listOf(
            "com.google.android.youtube", "com.google.android.apps.youtube", "com.spotify", "com.netflix",
            "com.google.android.apps.photos", "com.boomplay", "com.audiomack", "org.videolan", "com.mxtech",
            "deezer.android", "com.soundcloud", "ke.co.primegramx.motion",
        ),
        AppCategory.Games to listOf(
            "com.supercell", "com.king", "com.activision", "com.dts.freefire", "com.tencent.ig", "com.roblox",
            "com.mojang", "com.ea.game", "com.gameloft", "ke.co.primegramx.chase",
        ),
    )

    private val words: List<Pair<AppCategory, List<String>>> = listOf(
        AppCategory.Finance to listOf("bank", "mpesa", "m-pesa", "wallet", "loan", "sacco", "forex", "crypto"),
        AppCategory.Games to listOf("game"),
        AppCategory.Media to listOf("music", "video", "gallery", "camera", "photo", "player", "radio"),
        AppCategory.Work to listOf("office", "calendar", "mail"),
    )

    fun categorize(packageName: String, label: String, androidCategory: Int, isGame: Boolean): AppCategory {
        for ((category, prefixes) in known) {
            if (prefixes.any { packageName == it || packageName.startsWith("$it.") }) return category
        }
        if (isGame || androidCategory == ANDROID_GAME) return AppCategory.Games
        val text = "$packageName ${label.lowercase()}"
        // Money apps rarely declare a category, so their names are checked first.
        if (words.first().second.any { it in text }) return AppCategory.Finance
        when (androidCategory) {
            ANDROID_SOCIAL -> return AppCategory.Social
            ANDROID_PRODUCTIVITY -> return AppCategory.Work
            ANDROID_AUDIO, ANDROID_VIDEO, ANDROID_IMAGE -> return AppCategory.Media
        }
        return words.drop(1).firstOrNull { (_, list) -> list.any { it in text } }?.first ?: AppCategory.Other
    }
}
