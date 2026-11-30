package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand

/** A panel that takes the place of the tool row: a title, "Done", and settings that scroll if they must. */
@Composable
fun PanelFrame(title: String, onDone: () -> Unit, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().background(Brand.Surface)) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = Brand.Text, modifier = Modifier.weight(1f))
            Text(
                "Done",
                style = MaterialTheme.typography.labelLarge,
                color = Brand.Blue,
                modifier = Modifier
                    .pressable(shape = RoundedCornerShape(10.dp), onClick = onDone)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
            )
        }
        Column(
            Modifier
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}

/** A row of options with one chosen. [chosen] may be null when choosing does something at once. */
@Composable
fun <T> Choices(options: List<T>, chosen: T?, label: (T) -> String, onChoose: (T) -> Unit) {
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEach { option ->
            val on = option == chosen
            Text(
                label(option),
                style = MaterialTheme.typography.labelLarge,
                color = Color.White,
                modifier = Modifier
                    .pressable(shape = RoundedCornerShape(10.dp), onClick = { onChoose(option) })
                    .background(if (on) Brand.Purple else Brand.SurfaceHigh)
                    .semantics { selected = on }
                    .widthIn(min = 44.dp)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }
    }
}

/** A slider with its name in front. [onFinished] is called when the finger lifts. */
@Composable
fun LabelledSlider(
    label: String,
    description: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onChange: (Float) -> Unit,
    onFinished: () -> Unit = {},
) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = Brand.Text,
            modifier = Modifier.widthIn(min = 92.dp),
        )
        Slider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = onChange,
            onValueChangeFinished = onFinished,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = Color.White,
                activeTrackColor = Brand.Purple,
                inactiveTrackColor = Brand.Line,
            ),
            modifier = Modifier.weight(1f).semantics { contentDescription = description },
        )
    }
}
