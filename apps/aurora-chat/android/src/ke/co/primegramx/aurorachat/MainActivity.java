package ke.co.primegramx.aurorachat;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.Manifest;
import android.content.pm.PackageManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.database.Cursor;
import android.provider.ContactsContract;
import org.json.JSONArray;

/**
 * Aurora Chat for Android: the live store in a full-screen WebView.
 * Our site stays inside the app; every other link opens in the browser.
 */
public class MainActivity extends Activity {
    static final String HOME = "https://auroraprime.co.ke/chat/";
    /** Hosts that serve Nuron. The vercel.app address now redirects to auroraprime.co.ke, so both must stay inside the app. */
    static final String[] HOSTS = {"auroraprime.co.ke", "www.auroraprime.co.ke", "aurora-empire.vercel.app"};
    private static final int PICK = 41;
    private static final String NOTIFY = "android.permission.POST_NOTIFICATIONS";
    private WebView web;
    /** True while the app is on screen, when the page itself shows what arrives. */
    static volatile boolean visible;
    private View splash;
    private ValueCallback<Uri[]> pending;
    private Uri cameraUri;
    private PermissionRequest waiting;
    private Gallery gallery;
    private android.webkit.GeolocationPermissions.Callback locating;
    private String locatingOrigin;

    private boolean has(String p) {
        return Build.VERSION.SDK_INT < 23 || checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == 43) {
            boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            if (ok) readContacts(); else contactsDone(null, "Allow contacts to find friends who are on Nuron.");
            return;
        }
        if (code == Gallery.REQUEST) { gallery.answered(); return; }
        if (code == 46) { if (has(Manifest.permission.CAMERA)) takePhoto(); else cancelPick(); return; }
        if (code == 47) {
            boolean ok = false;
            for (int r : results) if (r == PackageManager.PERMISSION_GRANTED) ok = true; // approximate is enough
            if (locating != null) locating.invoke(locatingOrigin, ok, false);
            locating = null;
            return;
        }
        if (code != 42 || waiting == null) return;
        boolean all = results.length > 0;
        for (int r : results) if (r != PackageManager.PERMISSION_GRANTED) all = false;
        if (all) waiting.grant(waiting.getResources()); else waiting.deny();
        waiting = null;
    }

    /** Phone numbers from the address book, only after the person allows it. Sent to the page, which hashes them before anything leaves the phone. */
    private void readContacts() {
        new Thread(new Runnable() {
            public void run() {
                try {
                    JSONArray out = new JSONArray();
                    Cursor c = getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                            new String[]{ContactsContract.CommonDataKinds.Phone.NUMBER}, null, null, null);
                    if (c != null) {
                        try {
                            while (c.moveToNext() && out.length() < 5000) {
                                String n = c.getString(0);
                                if (n != null && n.length() > 4) out.put(n);
                            }
                        } finally { c.close(); }
                    }
                    contactsDone(out.toString(), null);
                } catch (Exception e) {
                    contactsDone(null, "Couldn't read your contacts.");
                }
            }
        }).start();
    }

    private void contactsDone(final String json, final String error) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (web == null) return;
                String js = "window.__acContactsDone&&window.__acContactsDone(" + (json == null ? "null" : org.json.JSONObject.quote(json)) + "," + (error == null ? "null" : org.json.JSONObject.quote(error)) + ")";
                web.evaluateJavascript(js, null);
            }
        });
    }

    /** Exposed to the page as AuroraContactsNative; refuses any page that isn't ours. */
    private class ContactsBridge {
        @JavascriptInterface
        public void read() {
            runOnUiThread(new Runnable() {
                public void run() {
                    String url = web.getUrl();
                    if (url == null || !ours(Uri.parse(url))) return;
                    if (has(Manifest.permission.READ_CONTACTS)) readContacts();
                    else requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, 43);
                }
            });
        }
    }

    /** Exposed to the page as AuroraFilesNative: a WebView can't download the files a page makes, so the app saves them. */
    private class FilesBridge {
        @JavascriptInterface
        public void share(final String text) {
            runOnUiThread(new Runnable() {
                public void run() {
                    String url = web.getUrl();
                    if (url == null || !ours(Uri.parse(url))) return;
                    startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Share"));
                }
            });
        }

        @JavascriptInterface
        public void save(final String name, final String text) {
            runOnUiThread(new Runnable() {
                public void run() {
                    String url = web.getUrl();
                    if (url == null || !ours(Uri.parse(url))) return;
                    write(name.replaceAll("[\\\\/:*?\"<>|]", ""), text);
                }
            });
        }
    }

    /** Straight to the camera (the page's "Camera" button). */
    private void takePhoto() {
        Intent cam = cameraIntent();
        try {
            if (cam != null) { startActivityForResult(cam, PICK); return; }
        } catch (RuntimeException e) {
            android.util.Log.w("Nuron", "camera", e);
        }
        android.widget.Toast.makeText(this, "Couldn't open the camera", android.widget.Toast.LENGTH_SHORT).show();
        cancelPick();
    }

    private void cancelPick() {
        if (pending != null) pending.onReceiveValue(null);
        pending = null;
    }

    /** Into Downloads on Android 10+ (no permission needed); older phones are offered the share sheet instead. */
    private void write(String name, String text) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                // MediaStore.Downloads is newer than the jar we compile against.
                Uri at = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                java.io.OutputStream out = getContentResolver().openOutputStream(at);
                try { out.write(text.getBytes("UTF-8")); } finally { out.close(); }
                android.widget.Toast.makeText(this, "Saved to Downloads", android.widget.Toast.LENGTH_SHORT).show();
            } else {
                Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(share, name));
            }
        } catch (Exception e) {
            android.widget.Toast.makeText(this, "Couldn't save the file", android.widget.Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(6, 7, 10));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // AetherAndroid tells the page this app can finish a Google sign-in started in the browser (GOOGLE_RETURN).
        s.setUserAgentString(s.getUserAgentString() + " AuroraChatAndroid/1.0 AetherAndroid/1.5");
        web.addJavascriptInterface(new ContactsBridge(), "AuroraContactsNative");
        web.addJavascriptInterface(new FilesBridge(), "AuroraFilesNative");
        gallery = new Gallery(this, web);
        web.addJavascriptInterface(gallery, "AuroraGalleryNative");
        // Push notifications are only built in once Firebase is set up (see build-apk.sh), so look for them by name.
        try {
            web.addJavascriptInterface(Class.forName("ke.co.primegramx.aurorachat.PushBridge")
                    .getConstructor(Activity.class, WebView.class).newInstance(this, web), "AuroraPushNative");
        } catch (ClassNotFoundException e) {
            // built without push
        } catch (Exception e) {
            android.util.Log.w("Nuron", "push", e);
        }
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            // Android 7+ (API 24) calls this one; it isn't in the API 23 jar we compile against, so no @Override.
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return route(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return route(Uri.parse(url));
            }

            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return gallery.serve(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                hideSplash();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    hideSplash();
                    view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // Only our own pages may use the microphone and camera (voice notes, calls).
                if (!ours(Uri.parse(request.getOrigin().toString()))) { request.deny(); return; }
                runOnUiThread(new Runnable() {
                    public void run() {
                        java.util.ArrayList<String> need = new java.util.ArrayList<String>();
                        for (String r : request.getResources()) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !has(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO);
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && !has(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA);
                        }
                        if (need.isEmpty()) { request.grant(request.getResources()); return; }
                        waiting = request;
                        requestPermissions(need.toArray(new String[0]), 42);
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback callback) {
                // Only our own pages, for "share my location".
                Uri o = Uri.parse(origin);
                boolean mine = false;
                for (String h : HOSTS) if ("https".equals(o.getScheme()) && h.equals(o.getHost())) mine = true;
                if (!mine) { callback.invoke(origin, false, false); return; }
                if (has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                    callback.invoke(origin, true, false);
                    return;
                }
                locating = callback;
                locatingOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 47);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                if (params.isCaptureEnabled() && Build.VERSION.SDK_INT >= 29) {
                    if (has(Manifest.permission.CAMERA)) takePhoto();
                    else requestPermissions(new String[]{Manifest.permission.CAMERA}, 46);
                    return true;
                }
                Intent pick = params.createIntent();
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                Intent chooser = Intent.createChooser(pick, "Choose a file");
                try {
                    startActivityForResult(chooser, PICK);
                } catch (RuntimeException e) {
                    pending = null;
                    return false;
                }
                return true;
            }
        });

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(6, 7, 10));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        splash = welcome();
        root.addView(splash, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        // Never leave the welcome screen up for more than a few seconds, whatever the network does.
        splash.postDelayed(new Runnable() { public void run() { hideSplash(); } }, 6000);
        if (state == null || web.restoreState(state) == null) {
            Uri link = getIntent() != null ? getIntent().getData() : null;
            String back = signInAnswer(link);
            web.loadUrl(back != null ? back : link != null && ours(link) ? link.toString() : HOME);
        }
        // Ask for everything Nuron uses once, on first launch, after the welcome screen is up.
        splash.postDelayed(new Runnable() { public void run() { askOnce(); } }, 1200);
    }

    /** Microphone (voice notes, calls), camera (video calls, photos), contacts (find friends), photos and videos (sending
     *  them) and, on Android 13+, notifications. Location is asked only when you share it. */
    private void askOnce() {
        if (Build.VERSION.SDK_INT < 23 || isFinishing()) return;
        android.content.SharedPreferences sp = getSharedPreferences("aether", MODE_PRIVATE);
        if (sp.getBoolean("asked-permissions", false)) return;
        sp.edit().putBoolean("asked-permissions", true).apply();
        java.util.ArrayList<String> need = new java.util.ArrayList<String>();
        String[] all = {Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA, Manifest.permission.READ_CONTACTS};
        for (String p : all) if (!has(p)) need.add(p);
        if ("none".equals(gallery.access())) for (String p : Gallery.permissions()) need.add(p);
        if (Build.VERSION.SDK_INT >= 33 && !has(NOTIFY)) need.add(NOTIFY);
        if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), 44);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    /** Shown the moment the app opens, so there is something to look at while the chat loads. */
    private View welcome() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.rgb(6, 7, 10));
        ImageView icon = new ImageView(this);
        int id = getResources().getIdentifier("icon", "drawable", getPackageName());
        if (id != 0) icon.setImageResource(id);
        box.addView(icon, new LinearLayout.LayoutParams(dp(96), dp(96)));
        TextView name = new TextView(this);
        name.setText("Nuron");
        name.setTextColor(Color.WHITE);
        name.setTextSize(28);
        name.setTypeface(null, android.graphics.Typeface.BOLD);
        name.setPadding(0, dp(18), 0, dp(4));
        box.addView(name);
        TextView line = new TextView(this);
        line.setText("Messages, voice notes and calls");
        line.setTextColor(Color.rgb(150, 155, 170));
        line.setTextSize(14);
        box.addView(line);
        ProgressBar bar = new ProgressBar(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(28), dp(28));
        lp.topMargin = dp(28);
        box.addView(bar, lp);
        return box;
    }

    private void hideSplash() {
        final View v = splash;
        if (v == null) return;
        splash = null;
        v.animate().alpha(0f).setDuration(250).withEndAction(new Runnable() { public void run() { v.setVisibility(View.GONE); } }).start();
    }

    /** A camera shot saved to Pictures/Nuron (Android 10+). Needs the camera permission, which the app declares. */
    private Intent cameraIntent() {
        if (Build.VERSION.SDK_INT < 29) return null;
        try {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME, "aurora-chat-" + System.currentTimeMillis() + ".jpg");
            v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            v.put("relative_path" /* MediaStore.MediaColumns.RELATIVE_PATH, Android 10+ */, "Pictures/Nuron");
            cameraUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (cameraUri == null) return null;
            Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return cam.resolveActivity(getPackageManager()) != null ? cam : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK || pending == null) { super.onActivityResult(code, result, data); return; }
        Uri[] out = null;
        if (result == RESULT_OK) {
            if (data != null && data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                out = new Uri[n];
                for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) {
                out = new Uri[]{data.getData()};
            } else if (cameraUri != null) {
                out = new Uri[]{cameraUri}; // photo taken with the camera
            }
        }
        if (out == null && cameraUri != null) {
            try { getContentResolver().delete(cameraUri, null, null); } catch (RuntimeException ignored) { }
        }
        cameraUri = null;
        pending.onReceiveValue(out);
        pending = null;
    }

    /** Where Supabase sends the browser after a Google sign-in: ke.co.primegramx.aether://google?code=... (PKCE, so the
     *  code is useless without the verifier the page kept in this WebView). */
    static final String GOOGLE_SCHEME = "ke.co.primegramx.aether";

    /** Sign-in answers are handed to the page at a new address, so it loads again:
     *  Primegram's comes back as aurorachat://signin?code=...&state=..., Google's as GOOGLE_SCHEME://google?code=... */
    private static String signInAnswer(Uri u) {
        if (u == null) return null;
        String tag;
        if ("aurorachat".equals(u.getScheme()) && "signin".equals(u.getHost())) tag = "#signin&";
        else if (GOOGLE_SCHEME.equals(u.getScheme()) && "google".equals(u.getHost())) tag = "#google&";
        else return null;
        String q = u.getEncodedQuery();
        return q == null ? null : HOME + "?r=" + System.currentTimeMillis() + tag + q;
    }

    static boolean ours(Uri u) {
        if (!"https".equals(u.getScheme()) || u.getPath() == null || !u.getPath().startsWith("/chat")) return false;
        for (String h : HOSTS) if (h.equals(u.getHost())) return true;
        return false;
    }

    /** Returns true when the app handles the link itself (outside the WebView). */
    private boolean route(Uri u) {
        if (ours(u)) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (RuntimeException ignored) {
            // nothing installed can open it
        }
        return true;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String back = signInAnswer(intent.getData());
        if (back != null) { web.loadUrl(back); return; }
        if (intent.getData() != null && ours(intent.getData())) web.loadUrl(intent.getData().toString());
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onPause() {
        web.onPause();
        CookieManager.getInstance().flush();
        visible = false;
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        web.onResume();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private static final String OFFLINE = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
            + "<body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#06070A;color:#fff;font-family:sans-serif;text-align:center'>"
            + "<div style='padding:28px;border-radius:28px;background:rgba(18,20,28,.7);border:1px solid rgba(255,255,255,.12);max-width:300px'>"
            + "<div style='font-size:40px'>&#128268;</div><h2 style='margin:12px 0 6px'>You're offline</h2>"
            + "<p style='color:#aaa;font-size:14px'>Nuron needs the internet. Your chats are safe.</p>"
            + "<a href='" + HOME + "' style='display:inline-block;margin-top:14px;padding:12px 22px;border-radius:999px;color:#fff;text-decoration:none;"
            + "background:linear-gradient(135deg,#e11d48,#d4a24c)'>Try again</a></div></body>";
}
