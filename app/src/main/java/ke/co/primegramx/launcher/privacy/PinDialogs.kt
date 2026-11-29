package ke.co.primegramx.launcher.privacy

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import ke.co.primegramx.launcher.data.Pin
import ke.co.primegramx.launcher.ui.components.DialogAction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
private fun PinField(value: String, label: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = { typed -> onChange(typed.filter { it in '0'..'9' }.take(Pin.lengths.last)) },
        label = { Text(label) },
        singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
    )
}

/** Chooses a new PIN. [onCreated] gets the hash to store, never the PIN. */
@Composable
fun CreatePinDialog(onCreated: (hash: String) -> Unit, onDismiss: () -> Unit) {
    var first by remember { mutableStateOf("") }
    var second by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val mismatch = second.length >= first.length && second.isNotEmpty() && first != second

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Choose a PIN") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("It protects your hidden apps. Use ${Pin.lengths.first} to ${Pin.lengths.last} digits.")
                PinField(first, "New PIN") { first = it }
                PinField(second, "Repeat PIN") { second = it }
                if (mismatch) Text("The two PINs don't match")
            }
        },
        confirmButton = {
            TextButton(
                enabled = !working && Pin.isAcceptable(first) && first == second,
                onClick = {
                    working = true
                    scope.launch { onCreated(withContext(Dispatchers.Default) { Pin.create(first) }) }
                },
            ) { DialogAction("Save PIN") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { DialogAction("Cancel") } },
    )
}

@Composable
fun EnterPinDialog(storedHash: String, lock: PinLock, onUnlocked: () -> Unit, onDismiss: () -> Unit) {
    var pin by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var working by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Enter your PIN") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                PinField(pin, "PIN") {
                    pin = it
                    message = ""
                }
                if (message.isNotEmpty()) Text(message)
            }
        },
        confirmButton = {
            TextButton(
                enabled = !working && pin.length >= Pin.lengths.first,
                onClick = {
                    val wait = lock.secondsLocked()
                    if (wait > 0) {
                        message = "Too many tries. Wait $wait seconds."
                    } else {
                        working = true
                        scope.launch {
                            val right = withContext(Dispatchers.Default) { Pin.matches(pin, storedHash) }
                            working = false
                            if (right) {
                                lock.succeeded()
                                onUnlocked()
                            } else {
                                lock.failed()
                                pin = ""
                                val locked = lock.secondsLocked()
                                message = if (locked > 0) "Too many tries. Wait $locked seconds." else "Wrong PIN"
                            }
                        }
                    }
                },
            ) { DialogAction("Unlock") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { DialogAction("Cancel") } },
    )
}
