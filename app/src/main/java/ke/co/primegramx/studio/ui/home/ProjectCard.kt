package ke.co.primegramx.studio.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.data.Project
import ke.co.primegramx.studio.ui.components.ProjectThumbnail
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand
import ke.co.primegramx.studio.util.editedAgo
import ke.co.primegramx.studio.util.formatDuration

/** One project: picture with its length, name, and when it was last edited. */
@Composable
fun ProjectCard(
    project: Project,
    now: Long,
    onOpen: () -> Unit,
    onMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(18.dp)
    Row(
        modifier
            .fillMaxWidth()
            .pressable(shape = shape, onClick = onOpen, onLongClick = onMore, onLongClickLabel = "Project options")
            .background(Brand.Surface)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(width = 72.dp, height = 96.dp).clip(RoundedCornerShape(12.dp))) {
            ProjectThumbnail(project, Modifier.matchParentSize())
            Text(
                formatDuration(project.durationMs),
                style = MaterialTheme.typography.labelMedium,
                color = Color.White,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(4.dp)
                    .background(Color(0xB3000000), RoundedCornerShape(6.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(
                project.name,
                style = MaterialTheme.typography.titleMedium,
                color = Brand.Text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                "Edited ${editedAgo(project.updatedAt, now)}",
                style = MaterialTheme.typography.bodyMedium,
                color = Brand.Muted,
            )
            Text(
                listOfNotNull(project.aspect.label, project.template?.label).joinToString(", "),
                style = MaterialTheme.typography.labelMedium,
                color = Brand.Blue,
            )
        }
        IconButton(onClick = onMore) {
            Icon(Icons.Filled.MoreVert, contentDescription = "Options for ${project.name}", tint = Brand.Muted)
        }
    }
}
