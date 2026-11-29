package ke.co.primegramx.launcher.home

import android.text.format.DateFormat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.ClockFont
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.glass
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

/** Time, date and greeting, with the one-tap Focus Mode switch. */
@Composable
fun ClockHeader(
    now: LocalDateTime,
    compact: Boolean,
    focusMode: Boolean,
    onToggleFocus: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val locale = LocalConfiguration.current.locales[0]
    val is24Hour = DateFormat.is24HourFormat(context)
    val time = remember(now, locale, is24Hour) {
        DateTimeFormatter.ofPattern(if (is24Hour) "HH:mm" else "h:mm", locale).format(now)
    }
    val date = remember(now.toLocalDate(), locale) {
        DateTimeFormatter.ofPattern(DateFormat.getBestDateTimePattern(locale, "EEEEdMMMM"), locale).format(now)
    }
    val style = LocalStyle.current

    Column(modifier.fillMaxWidth().padding(start = 8.dp, top = if (compact) 4.dp else 16.dp, bottom = 8.dp)) {
        Text(
            text = time,
            color = style.content,
            fontFamily = ClockFont,
            fontSize = if (compact) 60.sp else 80.sp,
            lineHeight = if (compact) 66.sp else 88.sp,
            letterSpacing = (-2).sp,
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(text = date, color = style.content, style = MaterialTheme.typography.titleMedium)
                Text(
                    text = if (focusMode) "Focus Mode: showing work apps" else DayPart.of(now.hour).greeting,
                    color = style.contentMuted,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Text(
                text = if (focusMode) "Focus on" else "Focus",
                color = if (focusMode) Color.White else style.content,
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier
                    .glass()
                    .background(if (focusMode) Brand.ElectricPurple else Color.Transparent)
                    .toggleable(value = focusMode, role = Role.Switch, onValueChange = { onToggleFocus() })
                    .padding(horizontal = 18.dp, vertical = 14.dp),
            )
        }
    }
}
