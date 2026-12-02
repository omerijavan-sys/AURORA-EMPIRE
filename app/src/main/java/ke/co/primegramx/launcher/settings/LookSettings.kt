package ke.co.primegramx.launcher.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.SystemLook
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.lookSpec

/** The first choice in settings: which phone the launcher should look like. */
@Composable
fun LookSettings(settings: LauncherSettings, actions: SettingsActions) {
    SettingsGroup("Look") {
        SystemLook.entries.forEach { look ->
            LookCard(look, selected = look == settings.look) { actions.update { it.copy(look = look) } }
        }
    }
}

@Composable
private fun LookCard(look: SystemLook, selected: Boolean, onSelect: () -> Unit) {
    val style = LocalStyle.current
    val outline = if (selected) style.accent else Color.Transparent
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 4.dp)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onSelect)
            .border(2.dp, outline, RoundedCornerShape(20.dp))
            .padding(horizontal = 12.dp, vertical = 12.dp),
    ) {
        Preview(look)
        Column(Modifier.weight(1f)) {
            Text(
                text = look.title,
                color = style.content,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            )
            Text(text = look.detail, color = style.contentMuted, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/** A tiny picture of the home screen: a row of icons above the dock. */
@Composable
private fun Preview(look: SystemLook) {
    val spec = lookSpec(look)
    val icon: Shape = when (look) {
        SystemLook.Android -> CircleShape
        SystemLook.Apple -> RoundedCornerShape(11.dp)
        SystemLook.Harmony -> RoundedCornerShape(9.dp)
        SystemLook.Aurora -> RoundedCornerShape(8.dp)
    }
    val sky = when (look) {
        SystemLook.Aurora -> listOf(Color(0xFF1C1A26), Color(0xFF3A2766))
        SystemLook.Android -> listOf(Color(0xFF3B6EA8), Color(0xFF0F1B2E))
        SystemLook.Apple -> listOf(Color(0xFF5B3FD6), Color(0xFFD1488B))
        SystemLook.Harmony -> listOf(Color(0xFF1E5FD0), Color(0xFF5FA4E6))
    }
    val dock: Shape = if (spec.dockShape is RoundedCornerShape) RoundedCornerShape(10.dp) else CircleShape
    Column(
        verticalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier
            .size(width = 72.dp, height = 96.dp)
            .background(Brush.verticalGradient(sky), RoundedCornerShape(14.dp))
            .padding(8.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
            repeat(2) {
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    repeat(3) { Box(Modifier.size(14.dp).background(Color.White.copy(alpha = 0.85f), icon)) }
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(14.dp).background(Color.White.copy(alpha = 0.35f), dock))
    }
}
