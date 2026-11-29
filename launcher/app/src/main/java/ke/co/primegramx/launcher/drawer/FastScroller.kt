package ke.co.primegramx.launcher.drawer

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.ui.theme.Brand
import ke.co.primegramx.launcher.ui.theme.ClockFont
import ke.co.primegramx.launcher.ui.theme.LocalStyle

/** Slide a finger down the letters to jump through the list. */
@Composable
fun FastScroller(letters: List<Pair<Char, Int>>, onSelect: (index: Int) -> Unit, modifier: Modifier = Modifier) {
    if (letters.size < 2) return
    var active by remember { mutableStateOf<Char?>(null) }
    val select by rememberUpdatedState(onSelect)
    val haptics = LocalHapticFeedback.current
    // Letters keep their size whatever the font scale, so the whole alphabet always fits.
    val letterSize = with(LocalDensity.current) { 11.dp.toSp() }
    val bubbleSize = with(LocalDensity.current) { 28.dp.toSp() }

    Box(modifier.fillMaxHeight(), contentAlignment = Alignment.CenterEnd) {
        active?.let { letter ->
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.offset(x = (-56).dp).size(64.dp).background(Brand.ElectricPurple, CircleShape),
            ) {
                Text(letter.toString(), color = Color.White, fontFamily = ClockFont, fontSize = bubbleSize)
            }
        }
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxHeight()
                .width(28.dp)
                .padding(vertical = 8.dp)
                // Screen readers scroll the list itself.
                .clearAndSetSemantics { }
                .pointerInput(letters) {
                    awaitEachGesture {
                        fun pick(y: Float) {
                            val position = (y / size.height * letters.size).toInt().coerceIn(0, letters.lastIndex)
                            val (letter, index) = letters[position]
                            if (letter != active) {
                                active = letter
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                select(index)
                            }
                        }
                        val down = awaitFirstDown()
                        down.consume()
                        try {
                            pick(down.position.y)
                            drag(down.id) { change ->
                                change.consume()
                                pick(change.position.y)
                            }
                        } finally {
                            active = null
                        }
                    }
                },
        ) {
            letters.forEach { (letter, _) ->
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    Text(letter.toString(), color = LocalStyle.current.accent, fontSize = letterSize)
                }
            }
        }
    }
}
