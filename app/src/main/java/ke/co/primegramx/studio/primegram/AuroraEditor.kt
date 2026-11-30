package ke.co.primegramx.studio.primegram

import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.timeline.AuroraOp
import ke.co.primegramx.studio.timeline.Brief
import ke.co.primegramx.studio.timeline.Place
import ke.co.primegramx.studio.timeline.Timeline
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import kotlin.math.roundToLong

sealed interface AuroraAnswer {
    data class Plan(val reply: String, val ops: List<AuroraOp>) : AuroraAnswer
    /** The key is no longer accepted. */
    data object SignedOut : AuroraAnswer
    /** The server says why it won't, such as too many requests in one day. */
    data class Refused(val why: String) : AuroraAnswer
    data object Offline : AuroraAnswer
    data object Barred : AuroraAnswer
    data object Unavailable : AuroraAnswer
}

/**
 * Asks Aurora, on Primegram's server, how to make the change the person typed. What is sent is the words
 * typed and a description of the project: how long the clips are and how fast, the words of the texts
 * and the song's name. No video, picture or sound leaves the phone.
 */
class AuroraEditor(private val server: PrimegramServer = PrimegramServer()) {

    suspend fun ask(key: String, request: String, brief: Brief, aspect: String, bpm: Float?): AuroraAnswer =
        withContext(Dispatchers.IO) {
            val body = JSONObject()
                .put("token", key)
                .put("request", request.trim().take(MOST_WORDS))
                .put("project", describe(brief, aspect, bpm))
            try {
                // Aurora may try more than one service before answering, so this waits longer than usual.
                val answer = server.post("/functions/v1/studio-aurora-edit", body, waitMs = THINKING_MS)
                when {
                    answer.ok -> read(JSONObject(answer.text))
                    answer.status == 401 -> AuroraAnswer.SignedOut
                    answer.status in listOf(400, 413, 429, 502) ->
                        JSONObject(answer.text).optString("error").ifEmpty { null }
                            ?.let { AuroraAnswer.Refused(it) } ?: AuroraAnswer.Unavailable
                    else -> AuroraAnswer.Unavailable
                }
            } catch (unreachable: IOException) {
                if (server.barred()) AuroraAnswer.Barred else AuroraAnswer.Offline
            } catch (unexpected: JSONException) {
                AuroraAnswer.Unavailable
            }
        }

    companion object {
        const val MOST_WORDS = 500
        private const val THINKING_MS = 90_000
        private const val MOST_TEXT = 120

        /** The project as Aurora is told about it. Times are in seconds, on the timeline. */
        fun describe(brief: Brief, aspect: String, bpm: Float?): JSONObject {
            val edit = brief.edit
            fun seconds(ms: Long) = (ms / 10.0).roundToLong() / 100.0
            var start = 0L
            val clips = JSONArray()
            brief.clips.keys.zip(edit.clips).forEach { (name, clip) ->
                val end = start + Timeline.length(clip)
                clips.put(
                    JSONObject()
                        .put("id", name)
                        .put("from", seconds(start))
                        .put("to", seconds(end))
                        .put("speed", clip.speed.toDouble())
                        .put("sourceSeconds", seconds(clip.sourceDurationMs)),
                )
                start = end
            }
            val byId = edit.texts.associateBy { it.id }
            val texts = JSONArray()
            brief.texts.forEach { (name, id) ->
                val text = byId[id] ?: return@forEach
                texts.put(
                    JSONObject()
                        .put("id", name)
                        .put("text", text.text.take(MOST_TEXT))
                        .put("from", seconds(text.startMs))
                        .put("to", seconds(text.endMs)),
                )
            }
            val music = edit.music?.let {
                JSONObject()
                    .put("title", it.title.take(MOST_TEXT))
                    .put("volume", it.volume.toDouble())
                    .put("bpm", bpm?.toDouble() ?: JSONObject.NULL)
            }
            return JSONObject()
                .put("aspect", aspect)
                .put("videoVolume", edit.videoVolume.toDouble())
                .put("clips", clips)
                .put("texts", texts)
                .put("music", music ?: JSONObject.NULL)
        }

        /** Aurora's answer. Anything this version of Studio doesn't know is left out. */
        fun read(answer: JSONObject): AuroraAnswer {
            val list = answer.optJSONArray("operations") ?: return AuroraAnswer.Unavailable
            val ops = (0 until list.length()).mapNotNull { index -> list.optJSONObject(index)?.let(::operation) }
            return AuroraAnswer.Plan(answer.optString("reply").trim(), ops)
        }

        private fun operation(op: JSONObject): AuroraOp? {
            fun number(key: String) = (op.opt(key) as? Number)?.toDouble()?.takeIf { it.isFinite() }
            fun time(key: String) = number(key)?.let { (it * 1000).roundToLong() }
            fun words(key: String) = (op.opt(key) as? String)?.ifBlank { null }
            return when (op.optString("do")) {
                "cut" -> AuroraOp.Cut(time("from") ?: return null, time("to") ?: return null)
                "remove" -> AuroraOp.Remove(words("clip") ?: return null)
                "speed" -> AuroraOp.Speed(words("clip") ?: return null, number("speed")?.toFloat() ?: return null)
                "order" -> {
                    val names = op.optJSONArray("clips") ?: return null
                    AuroraOp.Order((0 until names.length()).map { names.optString(it) })
                }
                "cutToBeat" -> AuroraOp.CutToBeat
                "title" -> AuroraOp.Title(
                    text = words("text")?.take(MOST_TEXT) ?: return null,
                    fromMs = time("from") ?: return null,
                    toMs = time("to") ?: return null,
                    place = Place.entries.firstOrNull { it.name.equals(words("position"), true) } ?: Place.BOTTOM,
                    look = TextLook.entries.firstOrNull { it.name.equals(words("style"), true) } ?: TextLook.BOLD,
                    motion = TextMotion.entries.firstOrNull { it.name.equals(words("motion"), true) } ?: TextMotion.FADE,
                    color = colour(words("color")),
                )
                "removeText" -> AuroraOp.RemoveText(words("text") ?: return null)
                "videoVolume" -> AuroraOp.VideoVolume(number("volume")?.toFloat() ?: return null)
                "music" -> AuroraOp.SongSound(number("volume")?.toFloat(), time("fadeIn"), time("fadeOut"))
                else -> null
            }
        }

        /** "#FFCC00" as a solid colour, or white. */
        private fun colour(written: String?): Int =
            written?.takeIf { it.matches(Regex("#[0-9a-fA-F]{6}")) }
                ?.let { 0xFF000000.toInt() or it.drop(1).toInt(16) } ?: -1
    }
}
