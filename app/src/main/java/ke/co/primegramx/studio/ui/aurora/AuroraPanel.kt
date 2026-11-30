package ke.co.primegramx.studio.ui.aurora

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.primegram.Person
import ke.co.primegramx.studio.timeline.Edit
import ke.co.primegramx.studio.ui.components.SparkIcon
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.editor.Choices
import ke.co.primegramx.studio.ui.editor.PanelFrame
import ke.co.primegramx.studio.ui.theme.Brand

/** Things Aurora can be asked, offered as a start. */
fun suggestions(edit: Edit): List<String> = buildList {
    add("Add a title at the start")
    if (edit.durationMs > 16_000) add("Shorten it to 15 seconds")
    add("Make the first clip slow motion")
    if (edit.music != null) {
        add("Cut to the beat")
        add("Make the song louder than the videos")
    }
}

/**
 * "AI edit": the person says what they want and Aurora changes the timeline. Signing in with Primegram
 * comes first, because that is how Aurora knows who is asking.
 */
@Composable
fun AuroraPanel(
    state: AuroraState,
    person: Person?,
    /** The project as it is now, which decides whether the last changes can still be undone. */
    edit: Edit,
    onWords: (String) -> Unit,
    onAsk: () -> Unit,
    onUndo: () -> Unit,
    onSignIn: () -> Unit,
    onSignOut: () -> Unit,
    onTyping: (Boolean) -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val focus = LocalFocusManager.current
    PanelFrame("AI edit", onDone, modifier) {
        if (person == null) {
            Words("Tell Aurora what you want and it makes the cuts, titles and speed changes. You can undo them.")
            state.problem?.let { Problem(it) }
            StudioButton("Continue with Primegram", onClick = onSignIn, modifier = Modifier.fillMaxWidth())
            Quiet(
                "Your browser opens Primegram, where you allow it. Aurora is sent your words, the length of " +
                    "each clip, your texts and the song's name. Your videos stay on your phone.",
            )
            return@PanelFrame
        }
        val ready = state.words.isNotBlank() && !state.asking && edit.clips.isNotEmpty()
        val ask = {
            if (ready) {
                focus.clearFocus()
                onAsk()
            }
        }
        OutlinedTextField(
            value = state.words,
            onValueChange = onWords,
            placeholder = { Text("What should Aurora change?") },
            maxLines = 3,
            enabled = !state.asking,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
            keyboardActions = KeyboardActions(onSend = { ask() }),
            modifier = Modifier
                .fillMaxWidth()
                .onFocusChanged { onTyping(it.isFocused) }
                .semantics { contentDescription = "Request" },
        )
        if (state.asking) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
            ) {
                CircularProgressIndicator(Modifier.size(22.dp), color = Brand.Blue, strokeWidth = 2.dp)
                Words("Aurora is working on it…")
            }
        } else {
            StudioButton(
                "Ask Aurora",
                icon = SparkIcon,
                onClick = ask,
                modifier = Modifier
                    .fillMaxWidth()
                    .alpha(if (ready) 1f else 0.45f)
                    .semantics { if (!ready) disabled() },
            )
        }
        state.problem?.let { Problem(it) }
        val done = state.done
        if (done != null) {
            if (done.reply.isNotEmpty()) {
                Text(
                    done.reply,
                    style = MaterialTheme.typography.bodyLarge,
                    color = Brand.Text,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            val changed = done.after != done.before
            if (changed && edit == done.before) {
                Quiet("Those changes are undone.")
            } else {
                done.changes.forEach { Words("• $it") }
                if (!changed && done.changes.isEmpty()) Quiet("Nothing on the timeline changed.")
                // Only while nothing else was changed since, so "undo" means exactly these.
                if (changed && edit == done.after) {
                    StudioButton("Undo these changes", onClick = onUndo, modifier = Modifier.fillMaxWidth(), quiet = true)
                }
            }
        }
        if (!state.asking) {
            Choices(suggestions(edit), null, { it }, onWords)
        }
        Quiet("Aurora can't watch your videos. It works from clip lengths, your texts and the song's name.")
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Signed in as ${person.username?.let { "@$it" } ?: person.name}",
                style = MaterialTheme.typography.labelMedium,
                color = Brand.Muted,
                modifier = Modifier.weight(1f),
            )
            Text(
                "Sign out",
                style = MaterialTheme.typography.labelLarge,
                color = Brand.Blue,
                modifier = Modifier.pressable(shape = CircleShape, onClick = onSignOut).padding(12.dp),
            )
        }
    }
}

@Composable
private fun Words(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = Brand.Text)

@Composable
private fun Quiet(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = Brand.Muted)

@Composable
private fun Problem(text: String) = Text(
    text,
    style = MaterialTheme.typography.bodyMedium,
    color = Brand.Danger,
    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
)
