package ke.co.primegramx.elite;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.webkit.JavascriptInterface;

/** The one thing the app may ask Android to do: open the share sheet with a post link. */
final class Bridge {
    private final Activity activity;

    Bridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void shareText(String text) {
        if (text == null || text.length() > 2000) return;
        final Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    activity.startActivity(Intent.createChooser(send, "Share"));
                } catch (ActivityNotFoundException ignored) {
                    // nothing to share with
                }
            }
        });
    }
}
