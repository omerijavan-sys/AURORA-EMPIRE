package ke.co.primegramx.studio.primegram

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.URI
import java.net.URISyntaxException
import java.net.URLDecoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.util.Base64

/** Who is signed in. */
data class Person(val name: String, val username: String?, val verified: Boolean)

sealed interface SignIn {
    data class Done(val person: Person) : SignIn
    data object Cancelled : SignIn
    /** The link doesn't answer the sign-in Studio started, or answers it too late. */
    data object Stale : SignIn
    data object Offline : SignIn
    data object Barred : SignIn
    data object Failed : SignIn
}

/**
 * "Sign in with Primegram". The person allows it on Primegram's own page in the browser, so Studio never
 * sees a password. Primegram sends back a one-time code, which is only any use together with a secret
 * that never left this phone, and Studio trades the two for a key that lasts 30 days.
 *
 * The key is kept in [file], which is inside Studio and left out of the phone's backups.
 */
class PrimegramAccount(
    private val file: File,
    private val server: PrimegramServer = PrimegramServer(),
    private val site: String = SITE,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val lock = Any()
    private val random = SecureRandom()
    private val mutablePerson = MutableStateFlow(session()?.let(::personIn))

    /** The person signed in, or null. */
    val person: StateFlow<Person?> = mutablePerson.asStateFlow()

    /** The key that shows who is asking, or null when nobody is signed in or the 30 days are over. */
    fun key(): String? {
        val session = session()
        if (session == null && mutablePerson.value != null) mutablePerson.value = null
        return session?.optString(KEY_NAME)?.ifEmpty { null }
    }

    /** Starts a sign-in and returns the page to open in the browser. */
    fun begin(): String {
        val secret = randomWords(32)
        val state = randomWords(16)
        change { it.put(PENDING, JSONObject().put("secret", secret).put("state", state).put("at", now())) }
        val challenge = words(MessageDigest.getInstance("SHA-256").digest(secret.toByteArray(Charsets.US_ASCII)))
        return "$site/connect?app=$APP&channel=android&state=$state&challenge=$challenge"
    }

    /** Takes the answer the browser brought back, such as aurorastudio://signin?code=…&state=… */
    suspend fun finish(link: String): SignIn = withContext(Dispatchers.IO) {
        val answer = parameters(link) ?: return@withContext SignIn.Stale
        val pending = read().optJSONObject(PENDING)
        // Only the answer to the sign-in started on this phone is listened to, and only once.
        if (pending == null || answer["state"] != pending.optString("state") ||
            now() - pending.optLong("at") !in 0..PENDING_MS
        ) {
            return@withContext SignIn.Stale
        }
        if (answer["error"] != null) {
            change { it.remove(PENDING) }
            return@withContext SignIn.Cancelled
        }
        val code = answer["code"] ?: return@withContext SignIn.Stale
        val ask = JSONObject().put("p_app", APP).put("p_code", code).put("p_verifier", pending.optString("secret"))
        try {
            val reply = server.call("connect_exchange", ask)
            if (!reply.ok) return@withContext SignIn.Failed
            change { it.remove(PENDING) }
            // The server answers "null" for a code that is wrong, used or old.
            if (reply.text.trim() == "null") return@withContext SignIn.Stale
            val card = JSONObject(reply.text)
            val key = card.optString("token").ifEmpty { return@withContext SignIn.Failed }
            val profile = card.optJSONObject("profile") ?: JSONObject()
            fun text(name: String) = if (profile.isNull(name)) null else profile.optString(name).trim().ifEmpty { null }
            val session = JSONObject()
                .put(KEY_NAME, key)
                .put("until", expiry(card.optString("expires_at")))
                .put("name", text("display_name") ?: text("username") ?: "Primegram user")
                .put("username", text("username") ?: JSONObject.NULL)
                .put("verified", profile.optBoolean("is_verified"))
            change { it.put(SESSION, session) }
            val person = personIn(session)
            mutablePerson.value = person
            SignIn.Done(person)
        } catch (unreachable: IOException) {
            if (server.barred()) SignIn.Barred else SignIn.Offline
        } catch (unexpected: JSONException) {
            SignIn.Failed
        }
    }

    /** Signs out here straight away, and tells Primegram to end the key. */
    suspend fun signOut() {
        val key = key()
        forget()
        if (key == null) return
        withContext(Dispatchers.IO) {
            try {
                server.call("connect_sign_out", JSONObject().put("p_token", key))
            } catch (unreachable: IOException) {
                // The key is gone from this phone, and runs out by itself.
            }
        }
    }

    /** Drops the key, for instance after Primegram stopped accepting it. */
    fun forget() {
        change { it.remove(SESSION) }
        mutablePerson.value = null
    }

    private fun session(): JSONObject? = read().optJSONObject(SESSION)?.takeIf { it.optLong("until") > now() }

    private fun personIn(session: JSONObject) = Person(
        name = session.optString("name"),
        username = if (session.isNull("username")) null else session.optString("username").ifEmpty { null },
        verified = session.optBoolean("verified"),
    )

    private fun read(): JSONObject = synchronized(lock) {
        try {
            if (file.isFile) JSONObject(file.readText()) else JSONObject()
        } catch (broken: JSONException) {
            JSONObject()
        } catch (unreadable: IOException) {
            JSONObject()
        }
    }

    private fun change(edit: (JSONObject) -> Unit) = synchronized(lock) {
        val all = read().also(edit)
        try {
            file.parentFile?.mkdirs()
            // Written beside the old one first, so a full phone can't leave half a file.
            val next = File(file.path + ".new")
            next.writeText(all.toString())
            if (!next.renameTo(file)) next.delete()
        } catch (failed: IOException) {
            // Signing in simply won't be remembered.
        }
    }

    private fun expiry(written: String): Long = try {
        OffsetDateTime.parse(written).toInstant().toEpochMilli()
    } catch (unreadable: DateTimeParseException) {
        now() + SESSION_MS
    }

    private fun randomWords(bytes: Int) = words(ByteArray(bytes).also(random::nextBytes))

    private fun words(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    private fun parameters(link: String): Map<String, String>? = try {
        val address = URI(link)
        if (address.scheme != SCHEME || address.host != HOST) {
            null
        } else {
            address.rawQuery.orEmpty().split('&').mapNotNull { pair ->
                val at = pair.indexOf('=')
                if (at <= 0) null else pair.take(at) to URLDecoder.decode(pair.drop(at + 1), "UTF-8")
            }.toMap()
        }
    } catch (broken: URISyntaxException) {
        null
    } catch (broken: IllegalArgumentException) {
        null
    }

    companion object {
        const val SITE = "https://primegramx.co.ke"
        const val SCHEME = "aurorastudio"
        const val HOST = "signin"
        private const val APP = "aurora-studio"
        private const val PENDING = "pending"
        private const val SESSION = "session"
        private const val KEY_NAME = "key"
        private const val PENDING_MS = 15 * 60_000L
        private const val SESSION_MS = 30 * 24 * 60 * 60_000L
    }
}
