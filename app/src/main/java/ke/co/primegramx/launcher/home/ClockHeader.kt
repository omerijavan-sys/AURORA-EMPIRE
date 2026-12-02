package ke.co.primegramx.launcher.home

import android.text.format.DateFormat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.ui.text.font.FontWeight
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
import ke.co.primegramx.launcher.ui.theme.HeaderStyle
import ke.co.primegramx.launcher.ui.theme.LocalLook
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
    val shortDate = remember(now.toLocalDate(), locale) {
        DateTimeFormatter.ofPattern(DateFormat.getBestDateTimePattern(locale, "EEEMMMd"), locale).format(now)
    }
    val style = LocalStyle.current
    val greeting = if (focusMode) "Focus Mode: showing work apps" else DayPart.of(now.hour).greeting

    when (LocalLook.current.header) {
        HeaderStyle.Aurora -> Unit
        HeaderStyle.Glance -> {
            GlanceHeader(shortDate, greeting, focusMode, onToggleFocus, compact, modifier)
            return
        }
        HeaderStyle.Widgets -> {
            WidgetsHeader(time, shortDate, greeting, focusMode, onToggleFocus, compact, modifier)
            return
        }
        HeaderStyle.Card -> {
            CardHeader(time, date, greeting, focusMode, onToggleFocus, compact, modifier)
            return
        }
    }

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

/** The Focus switch, drawn the same way in every look so Focus Mode is always one tap away. */
@Composable
private fun FocusSwitch(focusMode: Boolean, onToggle: () -> Unit, modifier: Modifier = Modifier) {
    val style = LocalStyle.current
    Text(
        text = if (focusMode) "Focus on" else "Focus",
        color = if (focusMode) Color.White else style.content,
        style = MaterialTheme.typography.labelLarge,
        modifier = modifier
            .glass(LocalLook.current.searchShape)
            .background(if (focusMode) Brand.ElectricPurple else Color.Transparent)
            .toggleable(value = focusMode, role = Role.Switch, onValueChange = { onToggle() })
            .padding(horizontal = 18.dp, vertical = 12.dp),
    )
}

/** Android: the date in large, light type like "At a glance", with the day's greeting under it. */
@Composable
private fun GlanceHeader(
    date: String,
    greeting: String,
    focusMode: Boolean,
    onToggle: () -> Unit,
    compact: Boolean,
    modifier: Modifier,
) {
    val style = LocalStyle.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier.fillMaxWidth().padding(start = 12.dp, top = if (compact) 8.dp else 28.dp, bottom = 12.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                text = date,
                color = style.content,
                fontSize = if (compact) 26.sp else 34.sp,
                lineHeight = if (compact) 32.sp else 40.sp,
                fontWeight = FontWeight.Normal,
            )
            Text(text = greeting, color = style.contentMuted, style = MaterialTheme.typography.titleMedium)
        }
        FocusSwitch(focusMode, onToggle)
    }
}

/** iPhone: two small widgets side by side, the time on the left and the day on the right. */
@Composable
private fun WidgetsHeader(
    time: String,
    date: String,
    greeting: String,
    focusMode: Boolean,
    onToggle: () -> Unit,
    compact: Boolean,
    modifier: Modifier,
) {
    val style = LocalStyle.current
    val height = if (compact) 96.dp else 130.dp
    Row(
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        modifier = modifier.fillMaxWidth().padding(top = if (compact) 4.dp else 16.dp, bottom = 8.dp),
    ) {
        Column(
            verticalArrangement = Arrangement.Center,
            modifier = Modifier.weight(1f).height(height).glass().padding(horizontal = 16.dp),
        ) {
            Text(
                text = time,
                color = style.content,
                fontSize = if (compact) 34.sp else 44.sp,
                fontWeight = FontWeight.Light,
                letterSpacing = (-1).sp,
            )
            Text(text = date, color = style.contentMuted, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
        Column(
            verticalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.weight(1f).height(height).glass().padding(14.dp),
        ) {
            Text(
                text = greeting,
                color = style.content,
                style = MaterialTheme.typography.titleSmall,
                maxLines = 3,
            )
            FocusSwitch(focusMode, onToggle)
        }
    }
}

/** HarmonyOS: one frosted card with the time, the date and the greeting. */
@Composable
private fun CardHeader(
    time: String,
    date: String,
    greeting: String,
    focusMode: Boolean,
    onToggle: () -> Unit,
    compact: Boolean,
    modifier: Modifier,
) {
    val style = LocalStyle.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .fillMaxWidth()
            .padding(top = if (compact) 4.dp else 16.dp, bottom = 8.dp)
            .glass()
            .padding(horizontal = 20.dp, vertical = if (compact) 12.dp else 20.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                text = time,
                color = style.content,
                fontSize = if (compact) 44.sp else 60.sp,
                lineHeight = if (compact) 48.sp else 64.sp,
                fontWeight = FontWeight.Light,
            )
            Text(text = date, color = style.content, style = MaterialTheme.typography.titleMedium)
            Text(text = greeting, color = style.contentMuted, style = MaterialTheme.typography.bodyMedium)
        }
        Spacer(Modifier.width(12.dp))
        FocusSwitch(focusMode, onToggle)
    }
}
