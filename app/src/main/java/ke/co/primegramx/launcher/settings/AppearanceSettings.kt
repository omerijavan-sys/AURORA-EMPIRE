package ke.co.primegramx.launcher.settings

import android.os.Build
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.IconPack
import ke.co.primegramx.launcher.data.IconPackRepository
import ke.co.primegramx.launcher.data.IconShape
import ke.co.primegramx.launcher.data.LabelColor
import ke.co.primegramx.launcher.data.LauncherSettings
import ke.co.primegramx.launcher.data.ThemeMode
import ke.co.primegramx.launcher.ui.components.ChoiceDialog
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.LocalStyle
import ke.co.primegramx.launcher.ui.theme.lookSpec
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ThemeSettings(settings: LauncherSettings, actions: SettingsActions) {
    SettingsGroup("Theme") {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
        ) {
            ThemeMode.entries.forEach { theme ->
                FilterChip(
                    selected = theme == settings.theme,
                    onClick = { actions.update { it.copy(theme = theme) } },
                    label = { Text(theme.title) },
                    colors = FilterChipDefaults.filterChipColors(
                        labelColor = LocalStyle.current.content,
                        selectedContainerColor = Brand.ElectricPurple,
                        selectedLabelColor = Color.White,
                    ),
                )
            }
        }
        SwitchRow(
            title = "Switch at sunset",
            checked = settings.autoSunset,
            detail = if (settings.place == null) {
                "Light from 06:00 to 18:00, your theme after. Set a city below for real sunset times."
            } else {
                "Light while the sun is up in ${settings.place.name}, your theme after sunset"
            },
        ) { on -> actions.update { it.copy(autoSunset = on) } }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            SwitchRow(
                title = "Material You colours",
                checked = settings.materialYou,
                detail = "Menus and dialogs use your wallpaper colours instead of Aurora's",
            ) { on -> actions.update { it.copy(materialYou = on) } }
        }
    }
}

private enum class IconChoice { Pack, Shape, Colour }

@Composable
fun IconSettings(settings: LauncherSettings, packs: IconPackRepository, actions: SettingsActions) {
    val installed by produceState<List<IconPack>?>(null) { value = packs.installed() }
    var choosing by remember { mutableStateOf<IconChoice?>(null) }
    val packName = installed?.firstOrNull { it.packageName == settings.iconPack }?.label

    SettingsGroup("Icons") {
        SettingRow(
            title = "Icon pack",
            value = packName ?: if (installed?.isEmpty() == true) {
                "Each app's own icon. No icon packs are installed."
            } else {
                "Each app's own icon"
            },
        ) { choosing = IconChoice.Pack }
        val lookShape = lookSpec(settings.look).iconShape
        if (lookShape == null) {
            SettingRow("Icon shape", settings.iconShape.title) { choosing = IconChoice.Shape }
        } else {
            SettingRow("Icon shape", "Set by the ${settings.look.title} look. Choose the Aurora look to pick your own.")
        }

        if (lookSpec(settings.look).iconSize == null) {
        var size by remember(settings.iconSize) { mutableFloatStateOf(settings.iconSize.toFloat()) }
        Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
            Text(
                text = "Icon size ${size.roundToInt()}",
                color = LocalStyle.current.content,
                style = MaterialTheme.typography.bodyLarge,
            )
            val range = LauncherSettings.iconSizes
            Slider(
                value = size,
                onValueChange = { size = it },
                onValueChangeFinished = { actions.update { it.copy(iconSize = size.roundToInt()) } },
                valueRange = range.first.toFloat()..range.last.toFloat(),
                colors = SliderDefaults.colors(
                    thumbColor = Brand.ElectricPurple,
                    activeTrackColor = Brand.ElectricPurple,
                ),
                modifier = Modifier.semantics { contentDescription = "Icon size" },
            )
        }
        }
        SettingRow("Label colour", settings.labelColor.title) { choosing = IconChoice.Colour }
        SwitchRow("Show app names on the home screen", settings.showLabels) { on ->
            actions.update { it.copy(showLabels = on) }
        }
    }

    val close = { choosing = null }
    when (choosing) {
        IconChoice.Pack -> ChoiceDialog(
            title = "Icon pack",
            options = listOf(IconPack("", "Each app's own icon")) + installed.orEmpty(),
            label = { it.label },
            selected = installed?.firstOrNull { it.packageName == settings.iconPack }
                ?: IconPack("", "Each app's own icon"),
            onPick = { pack ->
                close()
                actions.update { it.copy(iconPack = pack.packageName) }
            },
            onDismiss = close,
        )

        IconChoice.Shape -> ChoiceDialog(
            title = "Icon shape",
            options = IconShape.entries.filter { it != IconShape.Ios && it != IconShape.Harmony },
            label = { it.title },
            selected = settings.iconShape,
            onPick = { shape ->
                close()
                actions.update { it.copy(iconShape = shape) }
            },
            onDismiss = close,
        )

        IconChoice.Colour -> ChoiceDialog(
            title = "Label colour",
            options = LabelColor.entries,
            label = { it.title },
            selected = settings.labelColor,
            onPick = { colour ->
                close()
                actions.update { it.copy(labelColor = colour) }
            },
            onDismiss = close,
        )

        null -> Unit
    }
}
