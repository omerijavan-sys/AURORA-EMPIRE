package ke.co.primegramx.studio.data

import ke.co.primegramx.studio.timeline.Credits
import ke.co.primegramx.studio.timeline.Recipe
import ke.co.primegramx.studio.timeline.Slot
import ke.co.primegramx.studio.timeline.Timeline
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** How a template's recipe is written down. Later versions of Studio must still be able to read it. */
object TemplateJson {
    private const val VERSION = 1

    fun write(recipe: Recipe): String = JSONObject()
        .put("version", VERSION)
        .put("videoVolume", recipe.videoVolume.toDouble())
        .put(
            "slots",
            JSONArray(recipe.slots.map { JSONObject().put("lengthMs", it.lengthMs).put("speed", it.speed.toDouble()) }),
        )
        .put("titles", JSONArray(recipe.titles.map(::title)))
        .apply { recipe.music?.let { put("music", music(it)) } }
        .toString()

    /** Null when [written] can't be read. */
    fun read(written: String): Recipe? = try {
        val all = JSONObject(written)
        val slots = all.getJSONArray("slots").objects().map {
            Slot(
                lengthMs = it.getLong("lengthMs").coerceAtLeast(1),
                speed = it.number("speed").coerceIn(Timeline.MIN_SPEED, Timeline.MAX_SPEED),
            )
        }
        if (slots.isEmpty()) {
            null
        } else {
            Recipe(
                slots = slots,
                titles = all.getJSONArray("titles").objects().map(::readTitle),
                music = all.optJSONObject("music")?.let(::readMusic),
                videoVolume = all.number("videoVolume").coerceIn(0f, 1f),
            )
        }
    } catch (broken: JSONException) {
        null
    } catch (unknownName: IllegalArgumentException) {
        null
    }

    private fun title(item: TextItem) = JSONObject()
        .put("text", item.text)
        .put("startMs", item.startMs)
        .put("endMs", item.endMs)
        .put("x", item.x.toDouble())
        .put("y", item.y.toDouble())
        .put("size", item.size.toDouble())
        .put("look", item.look.name)
        .put("color", item.color)
        .put("motion", item.motion.name)
        .apply { if (Credits.isCredit(item)) put("credit", true) }

    private fun readTitle(from: JSONObject) = TextItem(
        id = if (from.optBoolean("credit")) Credits.PREFIX else "",
        projectId = 0,
        kind = TextKind.TITLE,
        text = from.getString("text"),
        startMs = from.getLong("startMs"),
        endMs = from.getLong("endMs"),
        x = from.number("x"),
        y = from.number("y"),
        size = from.number("size"),
        look = TextLook.valueOf(from.getString("look")),
        color = from.getInt("color"),
        motion = TextMotion.valueOf(from.getString("motion")),
    )

    private fun music(song: Music) = JSONObject()
        .put("uri", song.uri)
        .put("title", song.title)
        .put("sourceDurationMs", song.sourceDurationMs)
        .put("trimStartMs", song.trimStartMs)
        .put("trimEndMs", song.trimEndMs)
        .put("startMs", song.startMs)
        .put("volume", song.volume.toDouble())
        .put("fadeInMs", song.fadeInMs)
        .put("fadeOutMs", song.fadeOutMs)

    private fun readMusic(from: JSONObject) = Music(
        projectId = 0,
        uri = from.getString("uri"),
        title = from.getString("title"),
        sourceDurationMs = from.getLong("sourceDurationMs"),
        trimStartMs = from.getLong("trimStartMs"),
        trimEndMs = from.getLong("trimEndMs"),
        startMs = from.getLong("startMs"),
        volume = from.number("volume"),
        fadeInMs = from.getLong("fadeInMs"),
        fadeOutMs = from.getLong("fadeOutMs"),
    )

    private fun JSONObject.number(key: String) = getDouble(key).toFloat()

    private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map(::getJSONObject)
}
