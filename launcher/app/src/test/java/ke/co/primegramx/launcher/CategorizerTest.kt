package ke.co.primegramx.launcher

import ke.co.primegramx.launcher.data.AppCategory
import ke.co.primegramx.launcher.data.AppFilter
import ke.co.primegramx.launcher.data.Categorizer
import org.junit.Assert.assertEquals
import org.junit.Test

class CategorizerTest {
    private fun sort(packageName: String, label: String = "App", category: Int = -1, game: Boolean = false) =
        Categorizer.categorize(packageName, label, category, game)

    @Test
    fun wellKnownApps() {
        assertEquals(AppCategory.Social, sort("com.whatsapp", "WhatsApp"))
        assertEquals(AppCategory.Social, sort("com.whatsapp.w4b", "WhatsApp Business"))
        assertEquals(AppCategory.Finance, sort("com.safaricom.mpesa.lifestyle", "M-PESA"))
        assertEquals(AppCategory.Work, sort("com.google.android.gm", "Gmail"))
        assertEquals(AppCategory.Media, sort("com.google.android.youtube", "YouTube"))
        assertEquals(AppCategory.Games, sort("com.supercell.clashofclans", "Clash of Clans"))
    }

    @Test
    fun usesWhatTheAppDeclares() {
        assertEquals(AppCategory.Games, sort("x.y", category = 0))
        assertEquals(AppCategory.Games, sort("x.y", game = true))
        assertEquals(AppCategory.Social, sort("x.y", category = 4))
        assertEquals(AppCategory.Work, sort("x.y", category = 7))
        assertEquals(AppCategory.Media, sort("x.y", category = 1))
    }

    @Test
    fun fallsBackToNames() {
        assertEquals(AppCategory.Finance, sort("x.y", "Family Bank", category = 7))
        assertEquals(AppCategory.Media, sort("x.y", "Photo Editor"))
        assertEquals(AppCategory.Other, sort("x.y", "Settings"))
    }

    @Test
    fun prefixMustBeAWholeSegment() {
        // "com.kingsoft" is not the games company "com.king".
        assertEquals(AppCategory.Other, sort("com.kingsoft.tool"))
    }

    private data class App(val name: String, val category: AppCategory)

    private fun visible(hidden: Set<String>, focus: Boolean) = AppFilter.visible(
        apps = listOf(App("chat", AppCategory.Social), App("mail", AppCategory.Work), App("phone", AppCategory.Other)),
        key = { it.name },
        packageName = { it.name },
        category = { it.category },
        hidden = hidden,
        focus = focus,
        essentials = setOf("phone"),
    ).map { it.name }

    @Test
    fun hiddenAndFocusFiltering() {
        assertEquals(listOf("chat", "mail", "phone"), visible(emptySet(), focus = false))
        assertEquals(listOf("mail", "phone"), visible(emptySet(), focus = true))
        assertEquals(listOf("phone"), visible(setOf("mail"), focus = true))
    }
}
