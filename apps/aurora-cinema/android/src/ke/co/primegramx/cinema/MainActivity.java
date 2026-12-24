package ke.co.primegramx.cinema;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;

/**
 * Runs Auri from the app's own files. Artwork, title data and trailers come from the network.
 * There is no JavaScript bridge, so trailer frames from other sites can never reach the phone.
 */
public class MainActivity extends Activity {
    // A reserved address that never leaves the phone: requests to it are answered from assets.
    private static final String HOST = "appassets.androidplatform.net";
    /** Links in the Movies section end with this, so they open inside the app. Elsewhere the same sites open in the browser, as before. */
    private static final String IN_APP = "auri-in-app";
    private static final int PICK_VIDEO = 7;
    private ValueCallback<Uri[]> picked;
    private WebView web;
    private Voice voice;
    private LinearLayout site;
    private WebView siteWeb;
    private FrameLayout root;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenDone;
    private boolean upright;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(5, 6, 9));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(5, 6, 9));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false); // muted trailer previews
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);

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
                if ("https".equals(target.getScheme()) && isOfficialSite(target.getHost())) {
                    openSite(url);
                    return true;
                }
                if ("https".equals(target.getScheme()) && IN_APP.equals(target.getFragment()) && isMovieSite(target.getHost())) {
                    openSite(url.substring(0, url.indexOf('#')));
                    return true;
                }
                // "Watch Now", streaming services and every other page open in the phone's browser.
                if ("https".equals(target.getScheme()) || "http".equals(target.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, target));
                    } catch (RuntimeException ignored) {
                        // no browser installed
                    }
                }
                return true;
            }
        });

        // Lets the theater player and trailers go full screen.
        web.setWebChromeClient(new FullscreenClient() {
            // "Open video": the phone's own picker hands over the one file the viewer chooses, so no storage permission is needed.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picked != null) picked.onReceiveValue(null);
                picked = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("video/*");
                try {
                    startActivityForResult(pick, PICK_VIDEO);
                } catch (RuntimeException none) { // no app can pick files
                    picked = null;
                    return false;
                }
                return true;
            }
        });

        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        voice = new Voice(this);
        web.addJavascriptInterface(voice, "AuriVoice");
        web.addJavascriptInterface(new Screen(), "AuriScreen");
        if (state == null || web.restoreState(state) == null) {
            web.loadUrl("https://" + HOST + "/index.html");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_VIDEO || picked == null) return;
        picked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picked = null;
    }

    /** The phone's own voice, for dubbing films. The web view has none. It can only speak, so it is safe for any page to reach. */
    static class Voice implements TextToSpeech.OnInitListener {
        private final TextToSpeech tts;
        private volatile boolean ready;

        Voice(Activity activity) {
            tts = new TextToSpeech(activity.getApplicationContext(), this);
        }

        @Override
        public void onInit(int status) {
            ready = status == TextToSpeech.SUCCESS;
        }

        @JavascriptInterface
        public boolean has(String lang) {
            try {
                return ready && tts.isLanguageAvailable(Locale.forLanguageTag(lang)) >= TextToSpeech.LANG_AVAILABLE;
            } catch (RuntimeException e) {
                return false;
            }
        }

        @JavascriptInterface
        public void speak(String text, String lang, float rate) {
            if (!ready || text == null || text.length() > 1000 || !has(lang)) return;
            tts.setLanguage(Locale.forLanguageTag(lang));
            tts.setSpeechRate(Math.max(0.5f, Math.min(3f, rate)));
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "auri");
        }

        @JavascriptInterface
        public void stop() {
            if (ready) tts.stop();
        }

        void close() {
            ready = false;
            tts.shutdown();
        }
    }

    /** Lets the page say which way up full screen should be. Micro dramas are upright; everything else goes sideways. */
    private class Screen {
        @JavascriptInterface
        public void upright(final boolean yes) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    upright = yes;
                    if (fullscreen != null) turn();
                }
            });
        }
    }

    private void turn() {
        setRequestedOrientation(upright ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }

    private class FullscreenClient extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreen != null) {
                callback.onCustomViewHidden();
                return;
            }
            fullscreen = view;
            fullscreenDone = callback;
            root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            web.setVisibility(View.GONE);
            if (site != null) site.setVisibility(View.GONE);
            immersive(true);
        }

        @Override
        public void onHideCustomView() {
            leaveFullscreen();
        }
    }

    /** The official streaming sites Auri links to for dramas. They open inside the app. */
    private static boolean isOfficialSite(String host) {
        return isOneOf(host, "viki.com", "iq.com");
    }

    /** The official services the Movies section links to. */
    private static boolean isMovieSite(String host) {
        return isOneOf(host, "tubitv.com", "pluto.tv", "youtube.com", "netflix.com", "primevideo.com", "amazon.com");
    }

    private static boolean isOneOf(String host, String... sites) {
        if (host == null) return false;
        for (String s : sites) {
            if (host.equals(s) || host.endsWith("." + s)) return true;
        }
        return false;
    }

    private void openSite(String url) {
        leaveFullscreen();
        closeSite();
        float dp = getResources().getDisplayMetrics().density;
        site = new LinearLayout(this);
        site.setOrientation(LinearLayout.VERTICAL);
        site.setBackgroundColor(Color.rgb(5, 6, 9));

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        final TextView name = new TextView(this);
        name.setText(Uri.parse(url).getHost());
        name.setTextColor(Color.WHITE);
        name.setSingleLine(true);
        name.setPadding((int) (16 * dp), 0, 0, 0);
        bar.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        // Google and other accounts refuse to sign in inside apps, so the browser stays one tap away.
        bar.addView(barButton("Open in browser", new Runnable() {
            @Override
            public void run() {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(siteWeb.getUrl())));
                } catch (RuntimeException ignored) {
                    // no browser installed
                }
            }
        }));
        bar.addView(barButton("Close", new Runnable() {
            @Override
            public void run() {
                closeSite();
            }
        }));
        site.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (52 * dp)));

        siteWeb = new WebView(this);
        siteWeb.setBackgroundColor(Color.rgb(5, 6, 9));
        WebSettings settings = siteWeb.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        siteWeb.setWebViewClient(new WebViewClient() {
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String target) {
                return !target.startsWith("https://"); // app-store and app links stay closed
            }

            @Override
            public void onPageStarted(WebView view, String target, android.graphics.Bitmap icon) {
                name.setText(Uri.parse(target).getHost());
            }
        });
        siteWeb.setWebChromeClient(new FullscreenClient() {
            // Licensed video needs Android's protected playback. Camera, microphone and the rest stay off.
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                for (String r : request.getResources()) {
                    if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(r)
                            && (isOfficialSite(request.getOrigin().getHost()) || isMovieSite(request.getOrigin().getHost()))) {
                        request.grant(new String[]{r});
                        return;
                    }
                }
                request.deny();
            }
        });
        site.addView(siteWeb, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(site, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.onPause(); // the trailer behind it goes quiet
        siteWeb.loadUrl(url);
    }

    private Button barButton(String label, final Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.TRANSPARENT);
        b.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                action.run();
            }
        });
        return b;
    }

    private void closeSite() {
        if (site == null) return;
        root.removeView(site);
        siteWeb.destroy();
        site = null;
        siteWeb = null;
        web.onResume();
    }

    private void leaveFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        web.setVisibility(View.VISIBLE);
        if (site != null) site.setVisibility(View.VISIBLE);
        immersive(false);
        if (fullscreenDone != null) {
            fullscreenDone.onCustomViewHidden();
            fullscreenDone = null;
        }
    }

    @SuppressWarnings("deprecation")
    private void immersive(boolean on) {
        Window w = getWindow();
        if (on) {
            w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            turn();
        } else {
            w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            upright = false;
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        }
    }

    private WebResourceResponse asset(String path) {
        String name = path == null || path.length() < 2 ? "index.html" : path.substring(1);
        String type = name.endsWith(".html") ? "text/html"
                : name.endsWith(".js") ? "application/javascript"
                : name.endsWith(".css") ? "text/css"
                : name.endsWith(".svg") ? "image/svg+xml"
                : name.endsWith(".png") ? "image/png"
                : name.endsWith(".webp") ? "image/webp"
                : name.endsWith(".json") || name.endsWith(".webmanifest") ? "application/json"
                : name.endsWith(".woff2") ? "font/woff2"
                : "application/octet-stream";
        try {
            return new WebResourceResponse(type, "utf-8", getAssets().open(name));
        } catch (IOException missing) {
            // Unknown paths fall back to the app shell, like the website does.
            try {
                return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
            } catch (IOException none) {
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onPause() {
        voice.stop();
        web.onPause();
        if (siteWeb != null) siteWeb.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (siteWeb != null) siteWeb.onResume(); else web.onResume();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (fullscreen != null) {
            leaveFullscreen();
        } else if (site != null) {
            if (siteWeb.canGoBack()) siteWeb.goBack(); else closeSite();
        } else if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        closeSite();
        web.destroy();
        voice.close();
        super.onDestroy();
    }
}
