package ke.co.primegramx.launcher.home

import android.text.format.DateFormat
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ke.co.primegramx.launcher.ui.theme.ClockFont
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

@Composable
fun ClockHeader(now: LocalDateTime, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val locale = LocalConfiguration.current.locales[0]
    val is24Hour = DateFormat.is24HourFormat(context)
    val time = remember(now, locale, is24Hour) {
        DateTimeFormatter.ofPattern(if (is24Hour) "HH:mm" else "h:mm", locale).format(now)
    }
    val date = remember(now.toLocalDate(), locale) {
        DateTimeFormatter.ofPattern(DateFormat.getBestDateTimePattern(locale, "EEEEdMMMM"), locale).format(now)
    }

    Column(modifier.fillMaxWidth().padding(start = 8.dp, top = 16.dp, bottom = 8.dp)) {
        Text(
            text = time,
            color = Color.White,
            fontFamily = ClockFont,
            fontSize = 80.sp,
            lineHeight = 88.sp,
            letterSpacing = (-2).sp,
        )
        Text(text = date, color = Color.White, style = MaterialTheme.typography.titleMedium)
        Text(
            text = DayPart.of(now.hour).greeting,
            color = Color.White.copy(alpha = 0.75f),
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}
