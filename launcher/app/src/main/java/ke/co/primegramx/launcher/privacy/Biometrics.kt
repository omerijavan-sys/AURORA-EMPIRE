package ke.co.primegramx.launcher.privacy

import android.app.Activity
import android.content.DialogInterface
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal

/** The phone's own fingerprint or face prompt, with the launcher PIN as the way out. */
object Biometrics {

    @Suppress("DEPRECATION") // The replacement needs Android 11.
    fun isAvailable(activity: Activity): Boolean = runCatching {
        val manager = activity.getSystemService(BiometricManager::class.java) ?: return false
        val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK)
        } else {
            manager.canAuthenticate()
        }
        result == BiometricManager.BIOMETRIC_SUCCESS
    }.getOrDefault(false)

    fun ask(
        activity: Activity,
        cancellation: CancellationSignal,
        onUnlocked: () -> Unit,
        onUsePin: () -> Unit,
    ) {
        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onUnlocked()

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                // Backing out means "never mind". Anything else, such as too many tries, falls back to the PIN.
                if (errorCode != BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED &&
                    errorCode != BiometricPrompt.BIOMETRIC_ERROR_CANCELED
                ) {
                    onUsePin()
                }
            }
        }
        try {
            BiometricPrompt.Builder(activity)
                .setTitle("Hidden apps")
                .setSubtitle("Confirm it's you")
                .setNegativeButton("Use PIN", activity.mainExecutor, DialogInterface.OnClickListener { _, _ -> onUsePin() })
                .build()
                .authenticate(cancellation, activity.mainExecutor, callback)
        } catch (e: RuntimeException) {
            onUsePin()
        }
    }
}
