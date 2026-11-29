package ke.co.primegramx.launcher.widgets

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.ui.components.AccentButton
import ke.co.primegramx.launcher.ui.components.DialogAction
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.LocalStyle

@Composable
fun ToDoPage(viewModel: WidgetsViewModel) {
    val todos by viewModel.todos.collectAsStateWithLifecycle()
    val style = LocalStyle.current
    var adding by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = if (todos.isEmpty()) "Nothing to do yet" else "To-do",
                color = style.content,
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.weight(1f),
            )
            AccentButton("Add task", { adding = true })
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            items(todos, key = { it.id }) { todo ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .weight(1f)
                            .toggleable(value = todo.done, role = Role.Checkbox) { viewModel.setTodoDone(todo, it) }
                            .heightIn(min = 40.dp),
                    ) {
                        Checkbox(
                            checked = todo.done,
                            onCheckedChange = null,
                            colors = CheckboxDefaults.colors(
                                checkedColor = Brand.ElectricPurple,
                                uncheckedColor = style.contentMuted,
                            ),
                        )
                        Text(
                            text = todo.text,
                            color = if (todo.done) style.contentMuted else style.content,
                            style = MaterialTheme.typography.bodyMedium,
                            textDecoration = if (todo.done) TextDecoration.LineThrough else null,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(start = 10.dp),
                        )
                    }
                    if (todo.done) AccentButton("Delete", { viewModel.deleteTodo(todo) })
                }
            }
        }
    }

    if (adding) {
        var text by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { adding = false },
            title = { Text("New task") },
            text = {
                OutlinedTextField(
                    value = text,
                    onValueChange = { text = it.take(120) },
                    label = { Text("What needs doing?") },
                )
            },
            confirmButton = {
                TextButton(
                    enabled = text.isNotBlank(),
                    onClick = {
                        viewModel.addTodo(text)
                        adding = false
                    },
                ) { DialogAction("Add task") }
            },
            dismissButton = { TextButton(onClick = { adding = false }) { DialogAction("Cancel") } },
        )
    }
}
