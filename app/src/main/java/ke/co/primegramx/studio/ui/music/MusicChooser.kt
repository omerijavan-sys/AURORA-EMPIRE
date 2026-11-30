package ke.co.primegramx.studio.ui.music

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ke.co.primegramx.studio.ui.components.pressable
import ke.co.primegramx.studio.ui.theme.Brand

/** The places inside Studio a song can come from, besides the phone's own files. */
enum class MusicSource { PRIMEGRAM, FREE, MAKE }

/** Where the song comes from. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MusicChooser(onPhone: () -> Unit, onOnline: (MusicSource) -> Unit, onDismiss: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Brand.Surface) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = 12.dp, end = 12.dp, bottom = 12.dp)
                .navigationBarsPadding(),
        ) {
            Text(
                "Add music",
                style = MaterialTheme.typography.titleLarge,
                color = Brand.Text,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp).semantics { heading() },
            )
            Source("From this phone", "Choose a music file you have saved", onPhone)
            Source("From Primegram", "Songs people share on Primegram X. Needs internet") {
                onOnline(MusicSource.PRIMEGRAM)
            }
            Source("Free songs", "From Wikimedia Commons, with any credit added for you. Needs internet") {
                onOnline(MusicSource.FREE)
            }
            Source("Make a song", "Aurora makes a new instrumental on your phone") { onOnline(MusicSource.MAKE) }
        }
    }
}

@Composable
private fun Source(title: String, about: String, onClick: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .pressable(shape = RoundedCornerShape(12.dp), onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 12.dp),
    ) {
        Text(title, style = MaterialTheme.typography.bodyLarge, color = Brand.Text)
        Text(about, style = MaterialTheme.typography.bodyMedium, color = Brand.Muted)
    }
}
