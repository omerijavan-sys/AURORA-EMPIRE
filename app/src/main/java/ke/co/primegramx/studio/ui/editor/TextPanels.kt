package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.TextItem
import ke.co.primegramx.studio.data.TextKind
import ke.co.primegramx.studio.data.TextLook
import ke.co.primegramx.studio.data.TextMotion
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand

private const val TEXT_LIMIT = 200
private const val SCRIPT_LIMIT = 12_000

private val TEXT_COLORS = listOf(
    "White" to Color.White,
    "Black" to Color.Black,
    "Purple" to Brand.Purple,
    "Blue" to Brand.Blue,
    "Pink" to Color(0xFFFF2D8A),
    "Red" to Color(0xFFFF3B30),
    "Yellow" to Color(0xFFFFD60A),
    "Green" to Color(0xFF30E158),
)

/** Typing a text or caption, and choosing how it looks. */
@Composable
fun TextPanel(item: TextItem, onChange: (TextItem) -> Unit, onDone: () -> Unit, modifier: Modifier = Modifier) {
    val caption = item.kind == TextKind.CAPTION
    // The field keeps its own cursor; the words are passed on as they are typed.
    var field by remember(item.id) { mutableStateOf(TextFieldValue(item.text, TextRange(item.text.length))) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(item.id) { if (item.text.isEmpty()) focus.requestFocus() }

    PanelFrame(if (caption) "Caption" else "Text", onDone, modifier) {
        OutlinedTextField(
            value = field,
            onValueChange = {
                if (it.text.length <= TEXT_LIMIT) {
                    val changed = it.text != field.text
                    field = it
                    if (changed) onChange(item.copy(text = it.text))
                }
            },
            placeholder = { Text("Type your text") },
            maxLines = 3,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            modifier = Modifier
                .fillMaxWidth()
                .focusRequester(focus)
                .semantics { contentDescription = "Words" },
        )
        if (caption) {
            Text(
                "Style, colour, size and place apply to every caption.",
                style = MaterialTheme.typography.bodyMedium,
                color = Brand.Muted,
            )
        }
        Choices(TextLook.entries, item.look, { it.label }) { onChange(item.copy(text = field.text, look = it)) }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TEXT_COLORS.forEach { (name, color) ->
                val chosen = item.color == color.toArgb()
                Box(
                    Modifier
                        .size(36.dp)
                        .pressable(shape = CircleShape, onClick = { onChange(item.copy(text = field.text, color = color.toArgb())) })
                        .border(if (chosen) 3.dp else 1.dp, if (chosen) Brand.Blue else Brand.Line, CircleShape)
                        .semantics {
                            contentDescription = "$name text"
                            selected = chosen
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Box(Modifier.size(24.dp).background(color, CircleShape))
                }
            }
        }
        LabelledSlider(
            label = "Size",
            description = "Text size slider",
            value = item.size,
            range = MIN_TEXT_SIZE..MAX_TEXT_SIZE,
            onChange = { onChange(item.copy(text = field.text, size = it)) },
        )
        Choices(TextMotion.entries, item.motion, { it.label }) { onChange(item.copy(text = field.text, motion = it)) }
    }
}

/** Turning a script, or a subtitle file, into captions. */
@Composable
fun CaptionsPanel(
    count: Int,
    busy: Boolean,
    onMake: (String) -> Unit,
    onImport: () -> Unit,
    onClear: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var script by rememberSaveable { mutableStateOf("") }
    PanelFrame("Captions", onDone, modifier) {
        Text(
            "Type or paste what is said. Studio cuts it into short lines and times them to the talking. " +
                "It can't write the words from the sound.",
            style = MaterialTheme.typography.bodyMedium,
            color = Brand.Muted,
        )
        OutlinedTextField(
            value = script,
            onValueChange = { script = it.take(SCRIPT_LIMIT) },
            placeholder = { Text("What is said in the video") },
            minLines = 2,
            maxLines = 4,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Script" },
        )
        if (busy) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(Modifier.size(22.dp), color = Brand.Blue, strokeWidth = 2.dp)
                Text("Listening for the talking…", style = MaterialTheme.typography.bodyMedium, color = Brand.Text)
            }
        } else {
            StudioButton(
                if (count == 0) "Make captions" else "Replace captions",
                onClick = { onMake(script) },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        StudioButton("Use an .srt file", onClick = onImport, modifier = Modifier.fillMaxWidth(), quiet = true)
        if (count > 0) {
            Text(
                "Delete all $count captions",
                style = MaterialTheme.typography.labelLarge,
                color = Brand.Danger,
                modifier = Modifier.pressable(shape = CircleShape, onClick = onClear).padding(12.dp),
            )
        }
    }
}
