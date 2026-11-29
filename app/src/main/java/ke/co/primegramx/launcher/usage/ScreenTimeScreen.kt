package ke.co.primegramx.launcher.usage

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.data.IconCache
import ke.co.primegramx.launcher.home.AppIcon
import ke.co.primegramx.launcher.home.HintCard
import ke.co.primegramx.launcher.home.LauncherActions
import ke.co.primegramx.launcher.home.Screen
import ke.co.primegramx.launcher.ui.components.ChoiceDialog
import ke.co.primegramx.launcher.ui.components.Panel
import ke.co.primegramx.launcher.ui.components.PanelHeader
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.ClockFont
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** Minutes a day. Null means no limit. */
private val LimitChoices: List<Int?> = listOf(null, 1, 15, 30, 60, 120)

private fun limitName(minutes: Int?) = when (minutes) {
    null -> "No limit"
    1 -> "1 minute"
    60 -> "1 hour"
    120 -> "2 hours"
    else -> "$minutes minutes"
}

/** Time spent in each app today, and the daily limits. */
@Composable
fun ScreenTimeScreen(
    viewModel: ScreenTimeViewModel,
    iconCache: IconCache,
    lockServiceOn: Boolean,
    actions: LauncherActions,
    onOpenAccessibility: () -> Unit,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var editing by remember { mutableStateOf<ScreenTimeRow?>(null) }
    val style = LocalStyle.current

    LifecycleResumeEffect(Unit) {
        viewModel.refresh()
        onPauseOrDispose { }
    }

    Panel {
        PanelHeader("Screen time") { actions.show(Screen.Home) }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp)) {
            if (!state.isLoaded) {
                item { Note("Reading today's usage") }
            } else if (!state.hasAccess) {
                item {
                    Box(Modifier.padding(horizontal = 16.dp)) {
                        HintCard(
                            message = "Allow usage access to see your screen time and set limits. " +
                                "The numbers stay on your phone.",
                            actionLabel = "Allow",
                            onAction = actions::openUsageAccess,
                        )
                    }
                }
            } else {
                item {
                    Column(Modifier.padding(horizontal = 24.dp, vertical = 8.dp)) {
                        Text(
                            text = UsageCalculator.format(state.totalMillis),
                            color = style.content,
                            fontFamily = ClockFont,
                            fontSize = 48.sp,
                        )
                        Text("on screen today", color = style.contentMuted, style = MaterialTheme.typography.bodyLarge)
                    }
                }
                if (!lockServiceOn && state.rows.any { it.limitMinutes != null }) {
                    item {
                        Box(Modifier.padding(horizontal = 16.dp)) {
                            HintCard(
                                message = "Limits now stop apps opened from Aurora. Turn on app limits in " +
                                    "Accessibility to enforce them everywhere.",
                                actionLabel = "Turn on",
                                onAction = onOpenAccessibility,
                            )
                        }
                    }
                }
                if (state.rows.isEmpty()) {
                    item { Note("No app use yet today") }
                } else {
                    item { Note("Tap an app to set a daily limit") }
                }
                val longest = state.rows.maxOfOrNull { it.millis }?.coerceAtLeast(1L) ?: 1L
                items(state.rows, key = { it.app.key }) { row ->
                    UsageRow(row, row.millis.toFloat() / longest, iconCache) { editing = row }
                }
            }
        }
    }

    // Only rows that can be limited are clickable.
    editing?.let { row ->
        ChoiceDialog(
            title = "Daily limit for ${row.app.label}",
            options = LimitChoices,
            label = ::limitName,
            selected = row.limitMinutes,
            onPick = { minutes ->
                editing = null
                viewModel.setLimit(row.app, minutes)
            },
            onDismiss = { editing = null },
        )
    }
}

@Composable
private fun Note(text: String) {
    Text(
        text = text,
        color = LocalStyle.current.contentMuted,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
    )
}

@Composable
private fun UsageRow(row: ScreenTimeRow, share: Float, iconCache: IconCache, onClick: () -> Unit) {
    val style = LocalStyle.current
    val width by animateFloatAsState(share, spring(stiffness = Spring.StiffnessLow), label = "usage")
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = row.canLimit, onClickLabel = "Set a limit", onClick = onClick)
            .padding(horizontal = 24.dp, vertical = 10.dp),
    ) {
        AppIcon(row.app, iconCache, 40.dp)
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            Row {
                Text(
                    text = row.app.label,
                    color = style.content,
                    style = MaterialTheme.typography.bodyLarge,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                )
                Text(
                    text = UsageCalculator.format(row.millis),
                    color = style.content,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Box(
                Modifier
                    .padding(top = 6.dp)
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(style.content.copy(alpha = 0.12f)),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(width.coerceIn(0f, 1f))
                        .fillMaxHeight()
                        .background(Brush.horizontalGradient(listOf(Brand.ElectricPurple, Brand.NeonBlue))),
                )
            }
            if (row.limitMinutes != null) {
                Text(
                    text = "Limit: ${limitName(row.limitMinutes)} a day",
                    color = style.accent,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}
