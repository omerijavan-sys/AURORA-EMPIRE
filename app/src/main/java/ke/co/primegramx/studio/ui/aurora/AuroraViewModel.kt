package ke.co.primegramx.studio.ui.aurora

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ke.co.primegramx.studio.StudioApp
import ke.co.primegramx.studio.primegram.AuroraAnswer
import ke.co.primegramx.studio.primegram.AuroraEditor
import ke.co.primegramx.studio.primegram.Person
import ke.co.primegramx.studio.primegram.PrimegramAccount
import ke.co.primegramx.studio.primegram.SignIn
import ke.co.primegramx.studio.timeline.AuroraEdit
import ke.co.primegramx.studio.timeline.AuroraResult
import ke.co.primegramx.studio.timeline.Brief
import ke.co.primegramx.studio.timeline.Edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** An answer from Aurora, waiting to be put on the timeline of [project]. */
data class Waiting(val project: Long, val brief: Brief, val plan: AuroraAnswer.Plan)

/** What came of the last request: Aurora's words, each change, and the project before and after. */
data class Done(val project: Long, val reply: String, val changes: List<String>, val before: Edit, val after: Edit)

data class AuroraState(
    /** What is typed in the box. */
    val words: String = "",
    val asking: Boolean = false,
    /** Why the last request came to nothing. */
    val problem: String? = null,
    val waiting: Waiting? = null,
    val done: Done? = null,
    /** A project whose AI edit panel should open as soon as the project does. */
    val openFor: Long? = null,
)

/** "AI edit": signing in with Primegram, asking Aurora, and holding the answer for the editor. */
class AuroraViewModel(
    private val account: PrimegramAccount,
    private val aurora: AuroraEditor,
    /** Outlives the screen, so signing in and out always finish. */
    private val appScope: CoroutineScope,
) : ViewModel() {
    private val mutableState = MutableStateFlow(AuroraState())
    val state: StateFlow<AuroraState> = mutableState.asStateFlow()

    val person: StateFlow<Person?> = account.person

    private var asking: Job? = null

    /** The Primegram page to open in the browser. */
    fun signInPage(): String {
        mutableState.update { it.copy(problem = null) }
        return account.begin()
    }

    /** The browser came back with [link]. [say] gets a short sentence about how it went. */
    fun arrived(link: String, say: (String) -> Unit) {
        appScope.launch {
            val message = when (val result = account.finish(link)) {
                is SignIn.Done -> "Signed in as ${result.person.name}"
                SignIn.Cancelled -> "Sign in was cancelled"
                SignIn.Stale -> "That sign-in link has run out. Start it again from AI edit"
                SignIn.Offline -> "Couldn't reach Primegram. Check your internet and sign in again"
                SignIn.Barred -> RESTART
                SignIn.Failed -> "Primegram couldn't sign you in. Try again later"
            }
            mutableState.update { it.copy(problem = null) }
            say(message)
        }
    }

    fun signOut() {
        leave()
        appScope.launch { account.signOut() }
    }

    fun type(words: String) = mutableState.update { it.copy(words = words.take(AuroraEditor.MOST_WORDS)) }

    /** Asks Aurora to change [project], which is as [edit] describes. */
    fun ask(project: Long, edit: Edit, aspect: String, bpm: Float?) {
        val words = state.value.words.trim()
        if (words.isEmpty() || asking?.isActive == true) return
        if (edit.clips.size > AuroraEdit.MOST_CLIPS) {
            mutableState.update { it.copy(problem = "Aurora can edit projects with up to ${AuroraEdit.MOST_CLIPS} clips.") }
            return
        }
        val key = account.key() ?: return
        val brief = AuroraEdit.brief(edit)
        mutableState.update { it.copy(asking = true, problem = null, done = null, waiting = null) }
        asking = viewModelScope.launch {
            val answer = aurora.ask(key, words, brief, aspect, bpm)
            if (answer == AuroraAnswer.SignedOut) account.forget()
            mutableState.update {
                val ended = it.copy(asking = false)
                when (answer) {
                    is AuroraAnswer.Plan -> ended.copy(waiting = Waiting(project, brief, answer))
                    AuroraAnswer.SignedOut -> ended.copy(problem = "You were signed out. Sign in with Primegram again.")
                    is AuroraAnswer.Refused -> ended.copy(problem = answer.why)
                    AuroraAnswer.Offline -> ended.copy(problem = "Couldn't reach Aurora. Check your internet.")
                    AuroraAnswer.Barred -> ended.copy(problem = RESTART)
                    AuroraAnswer.Unavailable -> ended.copy(problem = "Aurora isn't available right now. Try again later.")
                }
            }
        }
    }

    /** The editor has dealt with the waiting answer. [result] is null when the project had changed. */
    fun applied(result: AuroraResult?) = mutableState.update {
        val waiting = it.waiting ?: return@update it
        if (result == null) {
            it.copy(waiting = null, problem = "The project changed while Aurora was working, so nothing was touched. Ask again.")
        } else {
            val done = Done(waiting.project, waiting.plan.reply, result.changes, waiting.brief.edit, result.edit)
            // The box empties for the next request, unless nothing came of this one.
            it.copy(waiting = null, done = done, words = if (done.after != done.before) "" else it.words)
        }
    }

    /** Leaving the project: stops asking, and forgets what was said about it. */
    fun leave() {
        asking?.cancel()
        mutableState.update { AuroraState(openFor = it.openFor) }
    }

    fun openPanelFor(project: Long) = mutableState.update { it.copy(openFor = project) }

    fun panelOpened() = mutableState.update { it.copy(openFor = null) }

    companion object {
        private const val RESTART =
            "Your phone isn't letting Studio use the internet yet. Restart the phone once, then try again."

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as StudioApp
                AuroraViewModel(app.container.account, AuroraEditor(), app.container.scope)
            }
        }
    }
}
