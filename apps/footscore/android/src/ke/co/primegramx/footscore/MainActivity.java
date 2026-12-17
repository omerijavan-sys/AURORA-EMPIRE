package ke.co.primegramx.footscore;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Foot Score for Android: the live site in a full-screen WebView, so scores and updates reach the app without a new APK.
 * No JavaScript bridge, no permissions beyond the internet. Links to other sites open in the phone's browser.
 */
public class MainActivity extends Activity {
    static final String HOME = "https://auroraprime.co.ke/footscore/";
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF05060B);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " FootScoreAndroid/1.1"); // the page hides Google sign-in here: Google refuses app web views
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if (ours(u)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException ignored) { }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    view.loadDataWithBaseURL(null, "<body style='background:#05060b;color:#fff;font-family:sans-serif;text-align:center;padding:40px'>"
                        + "<h2>You're offline</h2><p style='color:#aaa'>Foot Score needs the internet for live scores.</p>"
                        + "<button style='padding:12px 26px;border:0;border-radius:99px;background:#22c55e;font-weight:700' onclick=\"location.href='" + HOME + "'\">Try again</button></body>",
                        "text/html", "utf-8", null);
                }
            }
        });
        if (state != null) web.restoreState(state); else web.loadUrl(HOME);
    }

    private static boolean ours(Uri u) {
        String h = u.getHost();
        return "https".equals(u.getScheme()) && h != null
            && (h.equals("auroraprime.co.ke") || h.equals("www.auroraprime.co.ke") || h.equals("aurora-empire.vercel.app"))
            && u.getPath() != null && u.getPath().startsWith("/footscore");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
