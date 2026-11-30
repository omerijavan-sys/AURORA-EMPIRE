package ke.co.primegramx.studio

import ke.co.primegramx.studio.primegram.Person
import ke.co.primegramx.studio.primegram.PrimegramAccount
import ke.co.primegramx.studio.primegram.PrimegramServer
import ke.co.primegramx.studio.primegram.SignIn
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.Base64

class PrimegramAccountTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val server = Server()
    private val file: File by lazy { File(temporary.root, "account/primegram.json") }
    private var time = 1_800_000_000_000L

    private fun account() = PrimegramAccount(
        file = file,
        server = PrimegramServer(server.address) { false },
        site = "https://example.test",
        now = { time },
    )

    private val card = """{"token":"the-key","expires_at":"2027-02-01T10:00:00.5+00:00",
        "profile":{"username":"kip","display_name":null,"is_verified":true,"avatar_url":null}}"""

    private fun reply(status: Int, body: String) {
        server.answer = { Server.Answer(status, body.toByteArray()) }
    }

    private fun query(address: String) = URI(address).rawQuery.split('&').associate { it.substringBefore('=') to it.substringAfter('=') }

    @After
    fun stop() = server.stop()

    @Test
    fun signsInWithACodeAndASecretThatStayedHere() = runBlocking {
        val account = account()
        assertNull(account.person.value)
        val page = account.begin()
        assertTrue(page.startsWith("https://example.test/connect?"))
        val asked = query(page)
        assertEquals("aurora-studio", asked["app"])
        assertEquals("android", asked["channel"])
        assertTrue(Regex("[A-Za-z0-9_-]{16,64}").matches(asked.getValue("state")))
        assertTrue(Regex("[A-Za-z0-9_-]{43}").matches(asked.getValue("challenge")))
        assertTrue(server.asked.isEmpty())

        reply(200, card)
        val result = account.finish("aurorastudio://signin?code=one-code&state=${asked["state"]}")
        assertEquals(SignIn.Done(Person("kip", "kip", true)), result)
        assertEquals("the-key", account.key())
        val request = server.asked.single()
        assertTrue(request.line.startsWith("POST /rest/v1/rpc/connect_exchange "))
        val sent = JSONObject(request.body)
        assertEquals("aurora-studio", sent.getString("p_app"))
        assertEquals("one-code", sent.getString("p_code"))
        val secret = sent.getString("p_verifier")
        assertTrue(Regex("[A-Za-z0-9_-]{43}").matches(secret))
        val hashed = Base64.getUrlEncoder().withoutPadding()
            .encodeToString(MessageDigest.getInstance("SHA-256").digest(secret.toByteArray()))
        assertEquals(asked["challenge"], hashed)
        assertTrue(secret !in page)
        // Kept for next time.
        assertEquals(Person("kip", "kip", true), account().person.value)
        assertEquals("the-key", account().key())
    }

    @Test
    fun onlyTheAnswerToItsOwnSignInIsListenedTo() = runBlocking {
        val account = account()
        reply(200, card)
        assertEquals(SignIn.Stale, account.finish("aurorastudio://signin?code=c&state=never-started-here"))
        val state = query(account.begin()).getValue("state")
        for (link in listOf(
            "aurorastudio://signin?code=c&state=someone-elses-state",
            "aurorastudio://signin?code=c",
            "aurorastudio://signin?state=$state",
            "aurorastudio://other?code=c&state=$state",
            "https://signin?code=c&state=$state",
            "aurorastudio://signin?code=%zz&state=$state",
            "not a link",
        )) {
            assertEquals(link, SignIn.Stale, account.finish(link))
        }
        assertTrue(server.asked.isEmpty())
        // Sixteen minutes is too late.
        time += 16 * 60_000
        assertEquals(SignIn.Stale, account.finish("aurorastudio://signin?code=c&state=$state"))
        assertTrue(server.asked.isEmpty())
        assertNull(account.person.value)
    }

    @Test
    fun aSecondSignInStartsAfresh() {
        val account = account()
        val first = query(account.begin())
        val second = query(account.begin())
        assertNotEquals(first["state"], second["state"])
        assertNotEquals(first["challenge"], second["challenge"])
    }

    @Test
    fun cancellingAndRefusalsSignNobodyIn() = runBlocking {
        val account = account()
        var state = query(account.begin()).getValue("state")
        assertEquals(SignIn.Cancelled, account.finish("aurorastudio://signin?error=cancelled&state=$state"))
        assertTrue(server.asked.isEmpty())
        // The sign-in is over, so the same link means nothing now.
        assertEquals(SignIn.Stale, account.finish("aurorastudio://signin?code=c&state=$state"))

        state = query(account.begin()).getValue("state")
        reply(200, "null")
        assertEquals(SignIn.Stale, account.finish("aurorastudio://signin?code=used&state=$state"))
        state = query(account.begin()).getValue("state")
        reply(500, "{}")
        assertEquals(SignIn.Failed, account.finish("aurorastudio://signin?code=c&state=$state"))
        // A server that stumbled can be tried again with the same link.
        reply(200, card)
        assertTrue(account.finish("aurorastudio://signin?code=c&state=$state") is SignIn.Done)
    }

    @Test
    fun saysWhenTheServerCannotBeReached() = runBlocking {
        val nobody = java.net.ServerSocket(0).use { it.localPort }
        for ((barred, expected) in listOf(false to SignIn.Offline, true to SignIn.Barred)) {
            val account = PrimegramAccount(file, PrimegramServer("http://127.0.0.1:$nobody") { barred }, now = { time })
            val state = query(account.begin()).getValue("state")
            assertEquals(expected, account.finish("aurorastudio://signin?code=c&state=$state"))
        }
    }

    @Test
    fun theKeyRunsOutAndSigningOutEndsIt() = runBlocking {
        val account = account()
        val state = query(account.begin()).getValue("state")
        reply(200, card)
        account.finish("aurorastudio://signin?code=c&state=$state")
        reply(204, "")
        account.signOut()
        assertNull(account.key())
        assertNull(account.person.value)
        assertNull(account().person.value)
        val ended = server.asked.last()
        assertTrue(ended.line.startsWith("POST /rest/v1/rpc/connect_sign_out "))
        assertEquals("the-key", JSONObject(ended.body).getString("p_token"))

        val again = query(account.begin()).getValue("state")
        reply(200, card)
        account.finish("aurorastudio://signin?code=c&state=$again")
        // After the date Primegram gave.
        time = 1_900_000_000_000L
        assertNull(account.key())
        assertNull(account.person.value)
    }

    @Test
    fun aSpoiledFileMeansSignedOut() {
        file.parentFile?.mkdirs()
        file.writeText("{ half a fi")
        assertNull(account().person.value)
        assertNull(account().key())
    }
}
