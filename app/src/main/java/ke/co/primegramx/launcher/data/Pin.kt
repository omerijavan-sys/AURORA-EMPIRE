package ke.co.primegramx.launcher.data

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/** The PIN that protects hidden apps. Only a salted hash is ever stored. */
object Pin {
    private const val ITERATIONS = 60_000
    private const val KEY_BITS = 256

    val lengths = 4..8

    fun isAcceptable(pin: String) = pin.length in lengths && pin.all { it in '0'..'9' }

    fun create(pin: String): String {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        return "${salt.toHex()}:${hash(pin, salt).toHex()}"
    }

    fun matches(pin: String, stored: String): Boolean {
        val parts = stored.split(':')
        if (parts.size != 2 || pin.isEmpty()) return false
        return MessageDigest.isEqual(hash(pin, parts[0].fromHex()), parts[1].fromHex())
    }

    private fun hash(pin: String, salt: ByteArray): ByteArray =
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            .generateSecret(PBEKeySpec(pin.toCharArray(), salt, ITERATIONS, KEY_BITS))
            .encoded

    private fun ByteArray.toHex() = joinToString("") { "%02x".format(it.toInt() and 0xff) }

    private fun String.fromHex() = chunked(2).map { it.toInt(16).toByte() }.toByteArray()
}
