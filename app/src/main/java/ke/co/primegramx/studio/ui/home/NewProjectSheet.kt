package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.AspectRatio
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.ui.components.StudioButton
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand

private const val NAME_LIMIT = 60

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewProjectSheet(
    suggestedName: String,
    startingTemplate: TemplateCategory?,
    onDismiss: () -> Unit,
    onCreate: (String, AspectRatio, TemplateCategory?) -> Unit,
) {
    var name by rememberSaveable { mutableStateOf("") }
    var aspect by rememberSaveable { mutableStateOf(AspectRatio.PORTRAIT) }
    val create = { onCreate(name.ifBlank { suggestedName }, aspect, startingTemplate) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Brand.Surface,
    ) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                if (startingTemplate == null) "New project" else "New ${startingTemplate.label} project",
                style = MaterialTheme.typography.titleLarge,
                color = Brand.Text,
            )
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(NAME_LIMIT) },
                label = { Text("Name") },
                placeholder = { Text(suggestedName) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Sentences,
                    imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { create() }),
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AspectRatio.entries.forEach { option ->
                    FormatChoice(
                        option = option,
                        chosen = option == aspect,
                        onClick = { aspect = option },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            Text(aspect.uses, style = MaterialTheme.typography.bodyMedium, color = Brand.Muted)
            StudioButton("Create project", onClick = create, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** A format drawn at its real proportions. */
@Composable
private fun FormatChoice(option: AspectRatio, chosen: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val shape = RoundedCornerShape(14.dp)
    val longest = maxOf(option.width, option.height).toFloat()
    Column(
        modifier
            .pressable(shape = shape, onClick = onClick)
            .background(if (chosen) Brand.Purple.copy(alpha = 0.18f) else Brand.SurfaceHigh)
            .border(1.5.dp, if (chosen) Brand.Purple else Brand.Line, shape)
            .semantics { selected = chosen }
            .heightIn(min = 96.dp)
            .padding(vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.height(44.dp), contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .size(width = (44 * option.width / longest).dp, height = (44 * option.height / longest).dp)
                    .border(2.dp, if (chosen) Brand.Blue else Brand.Muted, RoundedCornerShape(5.dp)),
            )
        }
        Text(option.label, style = MaterialTheme.typography.labelLarge, color = Brand.Text)
    }
}
