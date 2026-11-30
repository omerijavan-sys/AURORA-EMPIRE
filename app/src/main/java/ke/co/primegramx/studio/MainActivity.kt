package ke.co.primegramx.studio

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import ke.co.primegramx.studio.media.sharedVideos
import ke.co.primegramx.studio.primegram.PrimegramAccount
import ke.co.primegramx.studio.ui.StudioRoot
import ke.co.primegramx.studio.ui.aurora.AuroraViewModel
import ke.co.primegramx.studio.ui.editor.EditorViewModel
import ke.co.primegramx.studio.ui.home.HomeViewModel
import ke.co.primegramx.studio.ui.theme.StudioTheme

class MainActivity : ComponentActivity() {
    private val home: HomeViewModel by viewModels { HomeViewModel.Factory }
    private val editor: EditorViewModel by viewModels { EditorViewModel.Factory }
    private val aurora: AuroraViewModel by viewModels { AuroraViewModel.Factory }

    override fun onCreate(savedInstanceState: Bundle?) {
        // The editor is always dark, so the system bar icons are always light.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        setContent {
            StudioTheme {
                StudioRoot(home, editor, aurora)
            }
        }
        // A screen being rebuilt has already taken what it was started with.
        if (savedInstanceState == null) receive(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        receive(intent)
    }

    /**
     * Videos shared from another app, such as Primegram X, become a new project. The answer to
     * "Sign in with Primegram" arrives here too.
     */
    private fun receive(intent: Intent?) {
        val link = intent?.data
        if (intent?.action == Intent.ACTION_VIEW && link?.scheme == PrimegramAccount.SCHEME) {
            val app = applicationContext
            aurora.arrived(link.toString()) { Toast.makeText(app, it, Toast.LENGTH_LONG).show() }
            return
        }
        val videos = sharedVideos(intent, packageName)
        if (videos.isEmpty()) return
        if (!home.receive(videos)) {
            Toast.makeText(this, R.string.shared_while_exporting, Toast.LENGTH_LONG).show()
        }
    }
}
