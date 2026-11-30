package ke.co.primegramx.studio

import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

/** A tiny stand-in for Primegram, answering one request at a time. */
internal class Server {
    class Answer(val status: Int, val body: ByteArray, val claimed: Int = body.size, val extra: String = "")

    class Asked(val line: String, val headers: List<String>, val body: String)

    private val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
    val address = "http://127.0.0.1:${socket.localPort}"
    val asked = CopyOnWriteArrayList<Asked>()
    var answer: (Asked) -> Answer = { Answer(404, ByteArray(0)) }

    init {
        thread(isDaemon = true) {
            while (!socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                client.use {
                    val input = it.getInputStream()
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
                    val length = headers.firstOrNull { h -> h.startsWith("Content-Length", true) }
                        ?.substringAfter(':')?.trim()?.toInt() ?: 0
                    val body = ByteArray(length)
                    var got = 0
                    while (got < length) got += input.read(body, got, length - got).also { n -> check(n >= 0) }
                    val request = Asked(first, headers, String(body))
                    asked += request
                    val reply = answer(request)
                    runCatching {
                        it.getOutputStream().apply {
                            write(
                                ("HTTP/1.1 ${reply.status} X\r\nContent-Length: ${reply.claimed}\r\n" +
                                    "${reply.extra}Connection: close\r\n\r\n").toByteArray(),
                            )
                            write(reply.body)
                            flush()
                        }
                    }
                }
            }
        }
    }

    fun stop() = socket.close()
}
