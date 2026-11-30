package ke.co.primegramx.studio.primegram

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.SocketException
import java.net.URL

/** What the server answered: its status, and the words that came with it. */
data class Answer(val status: Int, val text: String) {
    val ok: Boolean get() = status in 200..299
}

/** Primegram X's server: where the shared songs are, and where signing in and Aurora's edits are answered. */
class PrimegramServer(
    private val address: String = ADDRESS,
    /** True when the phone refuses Studio any connection at all. */
    val barred: () -> Boolean = ::refusesConnections,
) {
    /** Calls one of the database's functions. Throws [IOException] when the server can't be reached. */
    fun call(name: String, body: JSONObject): Answer = post("/rest/v1/rpc/$name", body)

    fun post(path: String, body: JSONObject, waitMs: Int = WAIT_MS): Answer {
        val connection = open(URL("$address$path"), waitMs)
        try {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("apikey", KEY)
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "application/json")
            connection.outputStream.use { it.write(body.toString().toByteArray()) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.use { String(it.upTo(LARGEST_ANSWER), Charsets.UTF_8) }.orEmpty()
            return Answer(status, text)
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val ADDRESS = "https://nrtvvddlnreqskzqksss.supabase.co"

        /** Primegram's public key. Every Primegram app carries it; what it may do is decided by the server. */
        private const val KEY = "sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI"
        private const val LARGEST_ANSWER = 1_000_000
    }
}

private const val WAIT_MS = 20_000

/** A connection that goes only where it was pointed: nothing may send Studio elsewhere. */
internal fun open(url: URL, waitMs: Int = WAIT_MS) = (url.openConnection() as HttpURLConnection).apply {
    connectTimeout = WAIT_MS
    readTimeout = waitMs
    instanceFollowRedirects = false
}

/**
 * True when the phone won't let Studio open any connection. Android 10 does that after an update which
 * first asks for the internet, until the phone is restarted. Opening a socket sends nothing.
 */
internal fun refusesConnections(): Boolean = try {
    DatagramSocket().close()
    false
} catch (refused: SocketException) {
    refused.message.orEmpty().let { "EPERM" in it || "EACCES" in it }
}

/** The whole answer, unless it is longer than [limit], which no answer Studio asks for is. */
internal fun InputStream.upTo(limit: Int): ByteArray {
    val all = ByteArrayOutputStream()
    val buffer = ByteArray(8 * 1024)
    while (true) {
        val read = read(buffer)
        if (read < 0) return all.toByteArray()
        all.write(buffer, 0, read)
        if (all.size() > limit) throw IOException("The answer is too long")
    }
}
