package com.primegramx.sentinel;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.webkit.JavascriptInterface;

/** What the web app may ask Android to do: copy text and share text. Nothing else. */
final class Bridge {
    private final Activity activity;

    Bridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public boolean copy(String text) {
        try {
            ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(ClipData.newPlainText("Sentinel remediation prompt", text));
            return true;
        } catch (RuntimeException failed) {
            return false;
        }
    }

    @JavascriptInterface
    public void shareText(String text) {
        final Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.startActivity(Intent.createChooser(send, "Share remediation prompt"));
            }
        });
    }
}
