package ke.co.primegramx.dare;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Runs Aurora Dare from the app's own files. Only party rooms use the network. */
public class MainActivity extends Activity {
    // A reserved address that never leaves the phone: requests to it are answered from assets.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ASK_CAMERA = 7;
    private WebView web;
    private PermissionRequest waiting;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(10, 10, 10));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(this), "AuroraDareNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // Only the game's own pages may use the camera and microphone.
                if (!HOST.equals(request.getOrigin().getHost())) {
                    request.deny();
                    return;
                }
                askFor(request);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (waiting == request) {
                    waiting = null;
                }
            }
        });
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
                // Anything else opens in the browser, so it can never reach the bridge.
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
        if (state == null || web.restoreState(state) == null) {
            web.loadUrl("https://" + HOST + "/index.html");
        }
    }

    /** Asks Android for what the page wants, then answers the page. */
    private void askFor(PermissionRequest request) {
        List<String> needed = new ArrayList<String>();
        for (String resource : request.getResources()) {
            String permission = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource) ? Manifest.permission.CAMERA
                    : PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource) ? Manifest.permission.RECORD_AUDIO
                    : null;
            if (permission == null) {
                request.deny();
                return;
            }
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                needed.add(permission);
            }
        }
        if (needed.isEmpty()) {
            request.grant(request.getResources());
            return;
        }
        if (waiting != null) {
            waiting.deny();
        }
        waiting = request;
        requestPermissions(needed.toArray(new String[0]), ASK_CAMERA);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code != ASK_CAMERA || waiting == null) {
            return;
        }
        PermissionRequest request = waiting;
        waiting = null;
        boolean all = results.length > 0;
        for (int result : results) {
            all &= result == PackageManager.PERMISSION_GRANTED;
        }
        if (all) {
            request.grant(request.getResources());
        } else {
            request.deny();
        }
    }

    private WebResourceResponse asset(String path) {
        String name = path == null || path.length() < 2 ? "index.html" : path.substring(1);
        // The build keeps the game's code folder as "nx", because Android build tools skip folders starting with "_".
        if (name.startsWith("_next/")) {
            name = "nx/" + name.substring(6);
        }
        String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
        String type = "js".equals(ext) ? "application/javascript"
                : "webmanifest".equals(ext) ? "application/manifest+json"
                : "woff2".equals(ext) ? "font/woff2"
                : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        try {
            return new WebResourceResponse(type == null ? "application/octet-stream" : type, "utf-8", getAssets().open(name));
        } catch (IOException missing) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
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
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // The game records each screen in history, so Back steps through them.
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
