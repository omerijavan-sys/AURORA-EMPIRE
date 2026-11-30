package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand

private enum class Step { CHOOSE, RENAME, DELETE }

/** Rename, duplicate, save as a template or delete. Deleting always asks first. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProjectMenu(
    project: Project,
    onDismiss: () -> Unit,
    onRename: (String) -> Unit,
    onDuplicate: () -> Unit,
    onSaveAsTemplate: () -> Unit,
    onDelete: () -> Unit,
) {
    var step by rememberSaveable(project.id) { mutableStateOf(Step.CHOOSE) }
    when (step) {
        Step.CHOOSE -> ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Brand.Surface) {
            Column(Modifier.padding(horizontal = 12.dp).navigationBarsPadding()) {
                Text(
                    project.name,
                    style = MaterialTheme.typography.titleLarge,
                    color = Brand.Text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                )
                MenuChoice("Rename") { step = Step.RENAME }
                MenuChoice("Duplicate") {
                    onDuplicate()
                    onDismiss()
                }
                // A template takes its shape from the videos, so there must be some.
                if (project.durationMs > 0) {
                    MenuChoice("Save as template") {
                        onSaveAsTemplate()
                        onDismiss()
                    }
                }
                MenuChoice("Delete", Brand.Danger) { step = Step.DELETE }
            }
        }

        Step.RENAME -> {
            var name by rememberSaveable(project.id) { mutableStateOf(project.name) }
            AlertDialog(
                onDismissRequest = onDismiss,
                title = { Text("Rename project") },
                text = {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it.take(60) },
                        label = { Text("Name") },
                        singleLine = true,
                    )
                },
                confirmButton = {
                    TextButton(
                        enabled = name.isNotBlank(),
                        onClick = {
                            onRename(name)
                            onDismiss()
                        },
                    ) { Text("Rename", color = if (name.isNotBlank()) Brand.Blue else Brand.Muted) }
                },
                dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel", color = Brand.Muted) } },
            )
        }

        Step.DELETE -> AlertDialog(
            onDismissRequest = onDismiss,
            title = { Text("Delete this project?") },
            text = { Text("\"${project.name}\" will be removed. Your original videos stay on the phone.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onDelete()
                        onDismiss()
                    },
                ) { Text("Delete", color = Brand.Danger) }
            },
            dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel", color = Brand.Muted) } },
        )
    }
}

@Composable
internal fun MenuChoice(text: String, color: Color = Brand.Text, onClick: () -> Unit) {
    Text(
        text,
        style = MaterialTheme.typography.bodyLarge,
        color = color,
        modifier = Modifier
            .fillMaxWidth()
            .pressable(shape = RoundedCornerShape(12.dp), onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 16.dp),
    )
}
