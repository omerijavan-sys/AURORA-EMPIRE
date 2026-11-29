package ke.co.primegramx.studio.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.ui.components.ProjectThumbnail
import ke.co.primegramx.studio.ui.theme.Brand

/** Stands in for the editor until Step 2 adds clips and the timeline. */
@Composable
fun EditorPlaceholderScreen(project: Project, onBack: () -> Unit) {
    Column(Modifier.fillMaxSize().background(Brand.Black).safeDrawingPadding()) {
        Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to projects", tint = Brand.Text)
            }
            Text(
                project.name,
                style = MaterialTheme.typography.titleMedium,
                color = Brand.Text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        // The preview area, already in the project's shape.
        Box(Modifier.weight(1f).fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
            ProjectThumbnail(
                project,
                Modifier
                    .aspectRatio(project.aspect.width / project.aspect.height.toFloat())
                    .clip(RoundedCornerShape(16.dp)),
            )
        }
        Column(
            Modifier.fillMaxWidth().background(Brand.Surface).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("The timeline isn't built yet", style = MaterialTheme.typography.titleMedium, color = Brand.Text)
            Text(
                "Adding videos, trimming, splitting and speed come in Step 2. This project is saved.",
                style = MaterialTheme.typography.bodyMedium,
                color = Brand.Muted,
                textAlign = TextAlign.Center,
            )
        }
    }
}
