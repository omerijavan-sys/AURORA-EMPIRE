package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Template
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.ui.components.TemplateArt
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.formatDuration

private val CARD = RoundedCornerShape(16.dp)

/** "Create template", then the user's own templates, then the starting points that come with Studio. */
@Composable
fun TemplatesRow(
    mine: List<Template>,
    onCreate: () -> Unit,
    onOpen: (Template) -> Unit,
    onPick: (TemplateCategory) -> Unit,
) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "create") { CreateCard(onCreate) }
        items(mine, key = { "mine-${it.id}" }) { template -> MineCard(template, onClick = { onOpen(template) }) }
        items(TemplateCategory.entries, key = { it.name }) { category ->
            Box(Modifier.card().pressable(shape = CARD, onClick = { onPick(category) })) {
                TemplateArt(category, Modifier.fillMaxSize())
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(Brush.verticalGradient(0.6f to Color.Transparent, 1f to Color(0xCC000000))),
                )
                Text(
                    category.label,
                    style = MaterialTheme.typography.labelLarge,
                    color = Color.White,
                    modifier = Modifier.align(Alignment.BottomStart).padding(10.dp),
                )
            }
        }
    }
}

private fun Modifier.card() = size(width = 108.dp, height = 160.dp)

@Composable
private fun CreateCard(onClick: () -> Unit) {
    Column(
        Modifier
            .card()
            .pressable(shape = CARD, onClick = onClick)
            .background(Brand.Surface)
            .border(1.5.dp, Brand.Blue.copy(alpha = 0.6f), CARD)
            .padding(10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically),
    ) {
        Box(
            Modifier.size(44.dp).background(Brand.Gradient, RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Add, contentDescription = null, tint = Color.White)
        }
        Text(
            "Create template",
            style = MaterialTheme.typography.labelLarge,
            color = Brand.Text,
            textAlign = TextAlign.Center,
        )
    }
}

/** A template the user made, drawn as its row of cuts. */
@Composable
private fun MineCard(template: Template, onClick: () -> Unit) {
    Column(
        Modifier
            .card()
            .pressable(shape = CARD, onClick = onClick)
            .background(Brush.verticalGradient(listOf(Brand.Purple.copy(alpha = 0.55f), Brand.Surface)))
            .padding(10.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            Modifier.fillMaxWidth().padding(top = 18.dp).height(34.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            repeat(template.slots.coerceAtMost(8)) {
                Box(Modifier.weight(1f).height(34.dp).background(Brand.Blue.copy(alpha = 0.8f), RoundedCornerShape(3.dp)))
            }
        }
        Column {
            Text(
                template.name,
                style = MaterialTheme.typography.labelLarge,
                color = Color.White,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${videos(template.slots)}, ${formatDuration(template.durationMs)}",
                style = MaterialTheme.typography.labelMedium,
                color = Brand.Text,
                maxLines = 1,
            )
        }
    }
}

internal fun videos(count: Int) = if (count == 1) "1 video" else "$count videos"
