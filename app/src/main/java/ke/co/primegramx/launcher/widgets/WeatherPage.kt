package ke.co.primegramx.launcher.widgets

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ke.co.primegramx.launcher.ui.components.AccentButton
import ke.co.primegramx.launcher.ui.theme.ClockFont
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import kotlin.math.roundToInt

@Composable
fun WeatherPage(viewModel: WidgetsViewModel, actions: WidgetActions) {
    val state by viewModel.weather.collectAsStateWithLifecycle()
    val style = LocalStyle.current

    when (val current = state) {
        WeatherState.NoPlace -> Prompt("Choose your city to see the weather", "Set city", actions::chooseCity)
        WeatherState.Loading -> Prompt("Loading the weather")
        WeatherState.Failed -> Prompt("Weather isn't available right now", "Change city", actions::chooseCity)
        is WeatherState.Ready -> Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            val weather = current.weather
            Text(
                text = "${weather.temperature.roundToInt()}°",
                color = style.content,
                fontFamily = ClockFont,
                fontSize = 48.sp,
            )
            Column(Modifier.padding(start = 16.dp)) {
                Line(weather.description, strong = true)
                Line("High ${weather.high.roundToInt()}°, low ${weather.low.roundToInt()}°")
                Line(current.place)
                // MET Norway asks to be credited.
                Line("Data from MET Norway")
            }
        }
    }
}

@Composable
private fun Line(text: String, strong: Boolean = false) {
    val style = LocalStyle.current
    Text(
        text = text,
        color = if (strong) style.content else style.contentMuted,
        style = if (strong) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodySmall,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

/** A widget that has nothing to show yet. */
@Composable
fun Prompt(message: String, action: String? = null, onAction: () -> Unit = {}) {
    Column(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(message, color = LocalStyle.current.content, style = MaterialTheme.typography.bodyMedium)
        if (action != null) AccentButton(action, onAction)
    }
}
