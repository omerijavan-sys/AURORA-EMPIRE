package ke.co.primegramx.primedit;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Primedit for Android: the live site in a full-screen WebView, so updates reach the app without a new APK.
 * No JavaScript bridge, no permissions beyond the internet. Links to other sites open in the phone's browser.
 */
public class MainActivity extends Activity {
    static final String HOME = "https://auroraprime.co.ke/primedit/";
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private static final int PICK = 7;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF05060B);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " AuroraStudioAndroid/1.0 Primedit/1.0"); // the page hides Google sign-in here: Google refuses app web views
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                try { startActivityForResult(p.createIntent(), PICK); } catch (RuntimeException e) { chooser = null; return false; }
                return true;
            }
        });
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
                        + "<h2>You're offline</h2><p style='color:#aaa'>Primedit needs the internet to sign in and post.</p>"
                        + "<button style='padding:12px 26px;border:0;border-radius:99px;background:#d946ef;font-weight:700' onclick=\"location.href='" + HOME + "'\">Try again</button></body>",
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
            && u.getPath() != null && u.getPath().startsWith("/primedit");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req != PICK || chooser == null) { super.onActivityResult(req, res, data); return; }
        chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
        chooser = null;
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
