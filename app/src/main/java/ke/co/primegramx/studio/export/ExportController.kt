package ke.co.primegramx.studio.export

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.ExportException
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.timeline.ExportPlan
import ke.co.primegramx.studio.timeline.ExportQuality
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

sealed interface ExportState {
    data object Idle : ExportState
    data class Working(val projectId: Long, val percent: Int) : ExportState
    data class Saved(val projectId: Long, val video: Uri) : ExportState
    data class Failed(val projectId: Long, val reason: String) : ExportState

    /** The project this is about, or null when nothing is being made. */
    val about: Long?
        get() = when (this) {
            Idle -> null
            is Working -> projectId
            is Saved -> projectId
            is Failed -> projectId
        }
}

/**
 * Makes one video at a time. It belongs to the app, not to a screen, so turning the phone or
 * looking at another app doesn't stop the work. Use it from the main thread.
 */
@OptIn(UnstableApi::class)
class ExportController(
    private val context: Context,
    private val exporter: Exporter,
    private val gallery: Gallery,
    private val scope: CoroutineScope,
) {
    private val mutableState = MutableStateFlow<ExportState>(ExportState.Idle)
    val state: StateFlow<ExportState> = mutableState.asStateFlow()
    private var job: Job? = null
    private var runs = 0

    val busy: Boolean get() = state.value is ExportState.Working

    fun start(project: Project, edit: Edit, quality: ExportQuality) {
        if (busy) return
        val id = project.id
        mutableState.value = ExportState.Working(id, 0)
        // Each run writes its own file, so one that was stopped can never spoil the next.
        val folder = File(context.cacheDir, "export")
        val file = File(folder, "video-${System.currentTimeMillis()}-${runs++}.mp4")
        job = scope.launch {
            val result = try {
                withContext(Dispatchers.IO) {
                    folder.mkdirs()
                    folder.listFiles()?.forEach { it.delete() }
                }
                exporter.export(edit, ExportPlan.size(project.aspect, quality), quality, file) { percent ->
                    mutableState.update { if (it is ExportState.Working) it.copy(percent = percent) else it }
                }
                val stamp = SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US).format(Date())
                ExportState.Saved(id, gallery.save(file, ExportPlan.fileName(project.name, stamp)))
            } catch (failed: ExportException) {
                ExportState.Failed(id, reason(failed))
            } catch (full: IOException) {
                ExportState.Failed(id, "The video couldn't be saved. Check that the phone has free space.")
            } catch (refused: RuntimeException) {
                // A cancelled export is not a failure.
                if (refused is kotlin.coroutines.cancellation.CancellationException) throw refused
                ExportState.Failed(id, "This phone couldn't make the video.")
            } finally {
                withContext(NonCancellable + Dispatchers.IO) { file.delete() }
            }
            ensureActive()
            mutableState.value = result
        }
    }

    fun stop() {
        if (!busy) return
        job?.cancel()
        job = null
        mutableState.value = ExportState.Idle
    }

    /** Forgets a finished or failed export. */
    fun close() {
        if (!busy) mutableState.value = ExportState.Idle
    }

    private fun reason(failed: ExportException): String = when (failed.errorCode) {
        ExportException.ERROR_CODE_DECODER_INIT_FAILED,
        ExportException.ERROR_CODE_DECODING_FAILED,
        ExportException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
        -> "This phone can't read one of the videos or the song."

        ExportException.ERROR_CODE_ENCODER_INIT_FAILED,
        ExportException.ERROR_CODE_ENCODING_FAILED,
        ExportException.ERROR_CODE_ENCODING_FORMAT_UNSUPPORTED,
        -> "This phone couldn't write a video this sharp. Try 720p."

        ExportException.ERROR_CODE_IO_FILE_NOT_FOUND,
        ExportException.ERROR_CODE_IO_NO_PERMISSION,
        -> "One of the videos or the song can't be opened any more."

        else -> "Something went wrong while making the video (code ${failed.errorCode})."
    }
}
