package ke.co.primegramx.aurorachat;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.google.android.gms.tasks.OnCompleteListener;
import com.google.android.gms.tasks.Task;
import com.google.firebase.messaging.FirebaseMessaging;

/** Exposed to the page as AuroraPushNative: gives it this phone's push token. Only built in when push is set up. */
public class PushBridge {
    private final Activity app;
    private final WebView web;

    public PushBridge(Activity app, WebView web) {
        this.app = app;
        this.web = web;
    }

    @JavascriptInterface
    public boolean allowed() {
        return Build.VERSION.SDK_INT < 33 || app.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
    }

    /** Asks to show notifications (Android 13+), then answers window.__nuronPush(token, error). */
    @JavascriptInterface
    public void register() {
        app.runOnUiThread(new Runnable() {
            public void run() {
                String url = web.getUrl();
                if (url == null || !MainActivity.ours(Uri.parse(url))) return;
                if (!allowed()) app.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 45);
                FirebaseMessaging.getInstance().getToken().addOnCompleteListener(new OnCompleteListener<String>() {
                    public void onComplete(Task<String> task) {
                        boolean ok = task.isSuccessful() && task.getResult() != null;
                        String js = "window.__nuronPush&&window.__nuronPush(" + (ok ? org.json.JSONObject.quote(task.getResult()) : "null") + ","
                                + (ok ? "null" : org.json.JSONObject.quote("Couldn't register this phone for notifications.")) + ")";
                        web.evaluateJavascript(js, null);
                    }
                });
            }
        });
    }
}
