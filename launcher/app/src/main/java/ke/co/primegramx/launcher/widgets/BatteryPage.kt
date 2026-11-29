package ke.co.primegramx.launcher.widgets

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleStartEffect
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.ClockFont
import ke.co.primegramx.launcher.ui.theme.LocalStyle

private data class Battery(val percent: Int, val charging: Boolean)

private fun read(intent: Intent): Battery? {
    val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
    val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
    if (level < 0 || scale <= 0) return null
    val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
    val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
    return Battery(level * 100 / scale, charging)
}

/** Listens for battery changes only while it is on screen. */
@Composable
fun BatteryPage() {
    val context = LocalContext.current
    var battery by remember { mutableStateOf<Battery?>(null) }
    val style = LocalStyle.current

    LifecycleStartEffect(context) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                battery = read(intent)
            }
        }
        // This broadcast is sticky, so registering returns the current level at once.
        ContextCompat.registerReceiver(
            context,
            receiver,
            IntentFilter(Intent.ACTION_BATTERY_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )?.let { battery = read(it) }
        onStopOrDispose { context.unregisterReceiver(receiver) }
    }

    val current = battery
    if (current == null) {
        Prompt("Reading the battery")
        return
    }
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center) {
        Text("${current.percent}%", color = style.content, fontFamily = ClockFont, fontSize = 36.sp)
        Text(
            text = if (current.charging) "Battery, charging" else "Battery",
            color = style.contentMuted,
            style = MaterialTheme.typography.bodyMedium,
        )
        Box(
            Modifier
                .padding(top = 8.dp)
                .fillMaxWidth()
                .height(8.dp)
                .clip(CircleShape)
                .background(style.content.copy(alpha = 0.14f)),
        ) {
            Box(
                Modifier
                    .fillMaxWidth(current.percent / 100f)
                    .fillMaxHeight()
                    .background(Brush.horizontalGradient(listOf(Brand.ElectricPurple, Brand.NeonBlue))),
            )
        }
    }
}
