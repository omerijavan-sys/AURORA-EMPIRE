package ke.co.primegramx.store;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Shows the live Prime Store page, so new apps and versions appear without updating this app.
 * Only that page stays inside the app; every other link opens in the browser.
 */
public class MainActivity extends Activity implements Installer.Screen {
    /** Addresses the store page has lived at. */
    private static final List<String> STORE_HOSTS = Arrays.asList("auroraprime.co.ke", "aurora-empire.vercel.app");
    /** What an answer from Primegram may look like: names, codes and nothing that could change the address. */
    private static final Pattern ANSWER = Pattern.compile("[A-Za-z0-9_&=.-]{1,300}");

    private WebView web;
    private boolean visible;
    private boolean failed;
    private AlertDialog question;
    /** Waiting for the person to choose a file for the page. */
    private ValueCallback<Uri[]> picking;
    private static final int PICK = 1;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(6, 7, 11));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        // Chosen files arrive as content addresses, which the page has to be able to read to send them.
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(this), "PrimeStore");
        web.setWebViewClient(new WebViewClient() {
            // Android 7 and newer call this one. It is newer than the SDK used to compile, so no @Override.
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (isStore(target)) {
                    if (failed) {
                        failed = false;
                        view.loadUrl(target.toString());
                        return true;
                    }
                    return false;
                }
                // Anything else opens in the browser, so it can never reach the bridge.
                if ("https".equals(target.getScheme()) || "mailto".equals(target.getScheme())) {
                    openOutside(target);
                }
                // If the store page itself was sent elsewhere, cancelling would leave an empty black screen.
                if (request.isForMainFrame() && isRedirect(request)) {
                    showOffline();
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showOffline();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // Clearing history here keeps Back from returning to the offline message.
                if (!failed && isStore(Uri.parse(url)) && getIntent().getBooleanExtra("recovered", false)) {
                    getIntent().removeExtra("recovered");
                    view.clearHistory();
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> done, FileChooserParams wanted) {
                return pickFiles(done, wanted);
            }
        });
        setContentView(web);
        UpdateJob.schedule(this);
        askToNotify();
        Installer.get(this).attach(this);
        boolean restored = state != null && web.restoreState(state) != null;
        // An answer is passed on only once: not again when Android rebuilds or reopens the screen.
        String answer = state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0
                ? signInAnswer(getIntent()) : null;
        if (answer != null) {
            web.loadUrl(Config.STORE_URL + "#signin&" + answer);
        } else if (!restored) {
            web.loadUrl(Config.STORE_URL);
        }
    }

    private boolean pickFiles(ValueCallback<Uri[]> done, WebChromeClient.FileChooserParams wanted) {
        if (picking != null) {
            picking.onReceiveValue(null);
        }
        picking = done;
        boolean pictures = Arrays.toString(wanted.getAcceptTypes()).contains("image/");
        Intent choose = new Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(pictures ? "image/*" : "*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                        wanted.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
        try {
            startActivityForResult(choose, PICK);
        } catch (RuntimeException missing) {
            picking = null;
            Toast.makeText(this, "This phone has no app for choosing files.", Toast.LENGTH_LONG).show();
            return false;
        }
        return true;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK || picking == null) {
            return;
        }
        Uri[] chosen = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                chosen = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < chosen.length; i++) {
                    chosen[i] = data.getClipData().getItemAt(i).getUri();
                }
            } else if (data.getData() != null) {
                chosen = new Uri[] {data.getData()};
            }
        }
        picking.onReceiveValue(chosen);
        picking = null;
    }

    /** Android 13 and newer ask before an app may notify. Asked once; "no" is respected. */
    private void askToNotify() {
        if (Build.VERSION.SDK_INT < 33 || getPreferences(MODE_PRIVATE).getBoolean("askedToNotify", false)) {
            return;
        }
        getPreferences(MODE_PRIVATE).edit().putBoolean("askedToNotify", true).apply();
        requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 2);
    }

    /** Called when Primegram sends the person back while the store is already open. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String answer = signInAnswer(intent);
        if (answer != null) {
            failed = false;
            web.loadUrl(Config.STORE_URL + "#signin&" + answer);
        }
    }

    private static String signInAnswer(Intent intent) {
        Uri link = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || link == null
                || !"primestore".equals(link.getScheme()) || !"signin".equals(link.getHost())) {
            return null;
        }
        String query = link.getEncodedQuery();
        return query != null && ANSWER.matcher(query).matches() ? query : null;
    }

    /**
     * The store page, at its own address or at the one earlier versions used. The site sends each
     * to the other, and treating that as a link to elsewhere left the app on an empty black screen.
     */
    private static boolean isStore(Uri url) {
        Uri store = Uri.parse(Config.STORE_URL);
        if (!store.getPath().equals(url.getPath())) {
            return false;
        }
        boolean sameAddress = store.getScheme().equals(url.getScheme())
                && store.getEncodedAuthority().equals(url.getEncodedAuthority());
        boolean knownAddress = "https".equals(url.getScheme()) && STORE_HOSTS.contains(url.getEncodedAuthority());
        return sameAddress || knownAddress;
    }

    /** Android 7 and newer have isRedirect(); it is newer than the SDK used to compile. */
    private static boolean isRedirect(WebResourceRequest request) {
        try {
            return (Boolean) WebResourceRequest.class.getMethod("isRedirect").invoke(request);
        } catch (ReflectiveOperationException | RuntimeException unknown) {
            return false;
        }
    }

    private void showOffline() {
        failed = true;
        getIntent().putExtra("recovered", true);
        try (InputStream in = getAssets().open("offline.html")) {
            ByteArrayOutputStream text = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            for (int n; (n = in.read(chunk)) > 0; ) {
                text.write(chunk, 0, n);
            }
            web.loadDataWithBaseURL(null, text.toString("UTF-8"), "text/html", "utf-8", null);
        } catch (IOException ignored) {
            // the file ships inside the app
        }
    }

    private void openOutside(Uri target) {
        openOutside(new Intent(Intent.ACTION_VIEW, target));
    }

    private void openOutside(Intent intent) {
        try {
            startActivity(intent);
        } catch (RuntimeException missing) {
            Toast.makeText(this, "This phone has no app that can open that.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public boolean isVisible() {
        return visible;
    }

    @Override
    public void askToAllowInstalls() {
        if (question != null && question.isShowing()) {
            return;
        }
        question = new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Allow Prime Store to install apps")
                .setMessage("Android needs your permission once. Turn on \u201cAllow from this source\u201d, "
                        + "then come back here.")
                .setPositiveButton("Open settings", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        // The action's name is newer than the SDK used to compile.
                        openOutside(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES",
                                Uri.parse("package:" + getPackageName())));
                    }
                })
                .setNegativeButton("Not now", null)
                .show();
    }

    @Override
    public void changed() {
        run("window.primeStoreRefresh && primeStoreRefresh()");
    }

    @Override
    public void failed(String packageName, String message) {
        run("window.primeStoreError && primeStoreError(" + JSONObject.quote(packageName) + ","
                + JSONObject.quote(message) + ")");
    }

    private void run(final String script) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) {
                    web.evaluateJavascript(script, null);
                }
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        web.onResume();
        // Something may have been installed or removed while the person was away.
        changed();
        Installer.get(this).screenResumed();
    }

    @Override
    protected void onPause() {
        visible = false;
        web.onPause();
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // The page records each open app in history, so Back closes it first.
        if (!failed && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        Installer.get(this).detach(this);
        if (question != null) {
            question.dismiss();
        }
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
