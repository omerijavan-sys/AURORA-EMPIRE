package ke.co.primegramx.launcher.widgets

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass
import kotlin.math.roundToInt

private sealed interface Page {
    data object Weather : Page
    data object Battery : Page
    data object Music : Page
    data object Calendar : Page
    data object ToDo : Page
    data class Android(val id: Int) : Page
}

/**
 * One card that swipes between widgets. Drag the handle at the bottom to make it taller or shorter.
 * Only the page on screen and its neighbour exist, so the rest cost nothing.
 */
@Composable
fun WidgetStack(
    height: Int,
    maxHeight: Int,
    settings: LauncherSettings,
    viewModel: WidgetsViewModel,
    host: WidgetHost,
    actions: WidgetActions,
    modifier: Modifier = Modifier,
) {
    val pages = remember(settings.appWidgets) {
        listOf(Page.Weather, Page.Battery, Page.Music, Page.Calendar, Page.ToDo) +
            settings.appWidgets.map { Page.Android(it) }
    }
    val pager = rememberPagerState { pages.size }
    val tallest = maxHeight.coerceAtLeast(LauncherSettings.widgetHeights.first)
    val range = LauncherSettings.widgetHeights.first.toFloat()..tallest.toFloat()
    var live by remember(height) { mutableFloatStateOf(height.toFloat()) }
    val save by rememberUpdatedState { actions.setStackHeight(live.roundToInt()) }
    val style = LocalStyle.current

    Column(modifier.fillMaxWidth().height(live.coerceIn(range).dp).glass()) {
        HorizontalPager(
            state = pager,
            key = { pages.getOrNull(it)?.toString() ?: it },
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) { index ->
            Box(Modifier.fillMaxSize().padding(start = 16.dp, top = 8.dp, end = 16.dp)) {
                when (val page = pages.getOrNull(index)) {
                    Page.Weather -> WeatherPage(viewModel, actions)
                    Page.Battery -> BatteryPage()
                    Page.Music -> MusicPage(viewModel)
                    Page.Calendar -> CalendarPage(viewModel, actions)
                    Page.ToDo -> ToDoPage(viewModel)
                    is Page.Android -> AndroidWidgetPage(page.id, host)
                    null -> Unit
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(24.dp)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .padding(start = 16.dp)
                    .semantics { contentDescription = "Widget ${pager.currentPage + 1} of ${pages.size}" },
            ) {
                repeat(pages.size) { index ->
                    Box(
                        Modifier
                            .size(6.dp)
                            .background(
                                if (index == pager.currentPage) style.accent else style.content.copy(alpha = 0.28f),
                                CircleShape,
                            ),
                    )
                }
            }
            // The resize handle.
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .align(Alignment.Center)
                    .width(96.dp)
                    .height(24.dp)
                    .semantics {
                        contentDescription = "Resize widgets"
                        progressBarRangeInfo = ProgressBarRangeInfo(live, range)
                        setProgress { value ->
                            live = value.coerceIn(range)
                            save()
                            true
                        }
                    }
                    .pointerInput(tallest) {
                        detectVerticalDragGestures(
                            onDragEnd = { save() },
                            onDragCancel = { save() },
                        ) { change, amount ->
                            change.consume()
                            live = (live + amount.toDp().value).coerceIn(range)
                        }
                    },
            ) {
                Box(
                    Modifier
                        .width(36.dp)
                        .height(4.dp)
                        .background(style.content.copy(alpha = 0.45f), CircleShape),
                )
            }
            val page = pages.getOrNull(pager.currentPage)
            if (page is Page.Android) {
                Text(
                    text = "Remove",
                    color = style.accent,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .clickable(onClickLabel = "Remove this widget") { actions.removeWidget(page.id) }
                        .padding(horizontal = 16.dp, vertical = 3.dp),
                )
            }
        }
    }
}
