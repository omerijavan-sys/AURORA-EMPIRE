package com.primegramx.auratunes;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Runs AuraTunes from the app's own files (a static Next.js export), so it opens with no signal. */
public class MainActivity extends Activity {
    // A reserved address that never leaves the phone: requests to it are answered from assets.
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(5, 5, 5));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false); // Web Audio player
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // Tells the page it runs in this app, so "Sign in with Primegram" comes back here (auratunes://signin).
        settings.setUserAgentString(settings.getUserAgentString() + " AuraTunesAndroid/" + versionName());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                return HOST.equals(url.getHost()) ? asset(url.getPath()) : null;
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri target = Uri.parse(url);
                if ("https".equals(target.getScheme()) && HOST.equals(target.getHost())) {
                    return false;
                }
                if ("https".equals(target.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, target));
                    } catch (RuntimeException ignored) {
                        // no browser installed
                    }
                }
                return true;
            }
        });
        setContentView(web);
        String answer = signInAnswer(getIntent());
        if (answer != null) {
            web.loadUrl("https://" + HOST + "/" + answer);
        } else if (state == null || web.restoreState(state) == null) {
            web.loadUrl("https://" + HOST + "/");
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String answer = signInAnswer(intent);
        if (answer != null) web.loadUrl("https://" + HOST + "/" + answer);
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "0";
        }
    }

    /**
     * Primegram's answer (auratunes://signin?code=…&state=… or ?error=cancelled&state=…) as the address fragment the
     * page reads, or null. Only these three values are passed on, and only in the shapes Primegram sends.
     */
    static String signInAnswer(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"auratunes".equals(data.getScheme()) || !"signin".equals(data.getHost())) return null;
        String state = data.getQueryParameter("state");
        String code = data.getQueryParameter("code");
        String error = data.getQueryParameter("error");
        if (state == null || !state.matches("[A-Za-z0-9_-]{16,64}")) return null;
        StringBuilder out = new StringBuilder("#signin&state=").append(state);
        if (code != null && code.matches("[A-Za-z0-9_-]{20,100}")) out.append("&code=").append(code);
        else if ("cancelled".equals(error)) out.append("&error=cancelled");
        else return null;
        return out.toString();
    }

    private WebResourceResponse asset(String path) {
        String name = path == null || path.length() < 2 ? "index.html" : path.substring(1);
        if (name.endsWith("/")) name += "index.html"; // pages are exported as folder/index.html
        String type = name.endsWith(".html") ? "text/html"
                : name.endsWith(".txt") ? "text/x-component" // page data for in-app navigation
                : name.endsWith(".js") ? "application/javascript"
                : name.endsWith(".css") ? "text/css"
                : name.endsWith(".svg") ? "image/svg+xml"
                : name.endsWith(".webmanifest") ? "application/manifest+json"
                : name.endsWith(".woff2") ? "font/woff2"
                : name.endsWith(".webp") ? "image/webp"
                : name.endsWith(".png") ? "image/png"
                : name.endsWith(".json") ? "application/json"
                : "application/octet-stream";
        try {
            return new WebResourceResponse(type, "utf-8", getAssets().open(name));
        } catch (IOException missing) {
            return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
