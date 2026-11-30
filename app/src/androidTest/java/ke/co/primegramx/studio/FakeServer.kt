package ke.co.primegramx.studio

import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread

/** A stand-in for a web server, on the phone itself. [answer] turns a request's first line into the reply. */
internal class FakeServer(private val answer: (String) -> ByteArray) {
    private val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
    val address = "http://127.0.0.1:${socket.localPort}"

    init {
        thread(isDaemon = true) {
            while (!socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                thread(isDaemon = true) { runCatching { client.use(::reply) } }
            }
        }
    }

    private fun reply(client: Socket) {
        val input = client.getInputStream()
        fun line(): String {
            val text = StringBuilder()
            while (true) {
                val c = input.read()
                if (c < 0 || c == '\n'.code) return text.toString().trimEnd('\r')
                text.append(c.toChar())
            }
        }
        val first = line()
        val headers = generateSequence { line().ifEmpty { null } }.toList()
        var left = headers.firstOrNull { it.startsWith("Content-Length", true) }?.substringAfter(':')?.trim()?.toInt() ?: 0
        while (left > 0 && input.read() >= 0) left--
        val body = answer(first)
        client.getOutputStream().apply {
            write("HTTP/1.1 200 OK\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
            write(body)
            flush()
        }
    }

    fun stop() = socket.close()
}
