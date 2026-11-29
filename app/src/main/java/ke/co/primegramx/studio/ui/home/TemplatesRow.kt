package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.TemplateCategory
import ke.co.primegramx.studio.ui.components.TemplateArt
import ke.co.primegramx.studio.ui.components.pressable

@Composable
fun TemplatesRow(onPick: (TemplateCategory) -> Unit) {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        items(TemplateCategory.entries, key = { it.name }) { category ->
            Box(
                Modifier
                    .size(width = 108.dp, height = 160.dp)
                    .pressable(shape = RoundedCornerShape(16.dp), onClick = { onPick(category) }),
            ) {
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
