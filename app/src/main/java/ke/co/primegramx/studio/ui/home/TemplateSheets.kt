package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.data.Template
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration

private const val NAME_LIMIT = 60

/** "Create template": which project to make it from. Only projects with videos can be used. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChooseProjectSheet(projects: List<Project>, onChoose: (Project) -> Unit, onDismiss: () -> Unit) {
    val ready = projects.filter { it.durationMs > 0 }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Brand.Surface,
    ) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = 12.dp, end = 12.dp, bottom = 12.dp)
                .navigationBarsPadding(),
        ) {
            Heading("Create template")
            Explain(
                if (ready.isEmpty()) {
                    "A template is made from one of your projects. Make a project with videos first, " +
                        "then come back here."
                } else {
                    "Choose the project to make it from."
                },
            )
            ready.forEach { project ->
                MenuChoice("${project.name}  (${formatDuration(project.durationMs)})") { onChoose(project) }
            }
        }
    }
}

/** Names the new template, and says what it will keep. */
@Composable
fun SaveTemplateDialog(project: Project, onSave: (String) -> Unit, onDismiss: () -> Unit) {
    var name by rememberSaveable(project.id) { mutableStateOf(project.name) }
    NameDialog(
        title = "Save as template",
        about = "Keeps the cuts, speeds, titles, song and volumes. Videos and captions are left out.",
        name = name,
        onName = { name = it },
        confirm = "Save template",
        onConfirm = {
            onSave(name)
            onDismiss()
        },
        onDismiss = onDismiss,
    )
}

private enum class Doing { CHOOSE, RENAME, DELETE }

/** One of the user's templates: use it, rename it or delete it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TemplateMenu(
    template: Template,
    onUse: () -> Unit,
    onRename: (String) -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    var doing by rememberSaveable(template.id) { mutableStateOf(Doing.CHOOSE) }
    when (doing) {
        Doing.CHOOSE -> ModalBottomSheet(
            onDismissRequest = onDismiss,
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Brand.Surface,
        ) {
            Column(
                Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(start = 12.dp, end = 12.dp, bottom = 12.dp)
                    .navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Heading(template.name)
                Explain(
                    "${videos(template.slots)}, ${formatDuration(template.durationMs)}, ${template.aspect.label}. " +
                        if (template.slots == 1) {
                            "Choose a video and Studio cuts it the same way."
                        } else {
                            "Choose videos in the order you want them. With fewer, some are used again."
                        },
                )
                StudioButton(
                    if (template.slots == 1) "Choose a video" else "Choose videos",
                    onClick = onUse,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
                )
                MenuChoice("Rename") { doing = Doing.RENAME }
                MenuChoice("Delete", Brand.Danger) { doing = Doing.DELETE }
            }
        }

        Doing.RENAME -> {
            var name by rememberSaveable(template.id) { mutableStateOf(template.name) }
            NameDialog(
                title = "Rename template",
                about = null,
                name = name,
                onName = { name = it },
                confirm = "Rename",
                onConfirm = {
                    onRename(name)
                    onDismiss()
                },
                onDismiss = onDismiss,
            )
        }

        Doing.DELETE -> AlertDialog(
            onDismissRequest = onDismiss,
            title = { Text("Delete this template?") },
            text = { Text("\"${template.name}\" will be removed. Projects made with it stay.") },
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
private fun NameDialog(
    title: String,
    about: String?,
    name: String,
    onName: (String) -> Unit,
    confirm: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (about != null) Text(about)
                OutlinedTextField(
                    value = name,
                    onValueChange = { onName(it.take(NAME_LIMIT)) },
                    label = { Text("Name") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            TextButton(enabled = name.isNotBlank(), onClick = onConfirm) {
                Text(confirm, color = if (name.isNotBlank()) Brand.Blue else Brand.Muted)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel", color = Brand.Muted) } },
    )
}

@Composable
private fun Heading(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.titleLarge,
        color = Brand.Text,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp).semantics { heading() },
    )
}

@Composable
private fun Explain(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.bodyMedium,
        color = Brand.Muted,
        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
    )
}
