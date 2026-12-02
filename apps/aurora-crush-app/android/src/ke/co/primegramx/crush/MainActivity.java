package ke.co.primegramx.crush;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Aurora Crush as an app: opens the Crush service full screen. Its link, notes and wall live online, so it needs the internet. */
public class MainActivity extends Activity {
    private static final String HOST = "aurora-crush.netlify.app";
    private static final String HOME = "https://" + HOST + "/";
    private static final String TAG = "AuroraCrush";

    /** Lets a page use the share sheet: the browser feature "navigator.share", which Android's web view does not have. */
    private static final String SHARE_SCRIPT = "(function(){var N=window.AuroraCrushNative;if(!N)return 'no bridge';if(navigator.share&&navigator.share.__app)return typeof navigator.share;"
            + "function b64(u){var s='';for(var i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);}"
            + "function read(f){return new Promise(function(ok,no){var r=new FileReader();r.onload=function(){ok(new Uint8Array(r.result));};r.onerror=function(){no(r.error);};r.readAsArrayBuffer(f);});}"
            + "navigator.canShare=function(d){return !!d&&(!!(d.text||d.url||d.title)||(!!d.files&&d.files.length===1&&/^image\\/(png|jpeg|webp)$/.test(d.files[0].type)));};"
            + "navigator.share=function(d){d=d||{};var text=[d.text,d.url].filter(Boolean).join(' ');"
            + "if(d.files&&d.files.length){var f=d.files[0];return read(f).then(function(u){N.beginFile(f.name,f.type);"
            + "for(var i=0;i<u.length;i+=196608)N.addChunk(b64(u.subarray(i,i+196608)));"
            + "if(N.endFile(text)!=='shared')throw new Error('share failed');});}"
            + "if(!text)return Promise.reject(new TypeError('Nothing to share'));N.shareText(text);return Promise.resolve();};"
            + "navigator.share.__app=true;"
            + "return typeof navigator.share;})()";

    private static final String OFFLINE = "<!doctype html><html><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
            + "<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box;"
            + "background:#0a0a0a;color:#fff;font-family:sans-serif;text-align:center}h1{font-size:24px;margin:0}p{margin:0;color:#bbb;max-width:300px;line-height:1.5}"
            + "a{margin-top:8px;padding:14px 28px;border-radius:999px;background:#ff3d7f;color:#fff;font-weight:bold;text-decoration:none}</style></head><body>"
            + "<h1>No internet</h1><p>Aurora Crush keeps your link, notes and wall online. Check your connection, then try again.</p>"
            + "<a href='" + HOME + "'>Try again</a></body></html>";

    private WebView web;
    volatile boolean trusted;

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
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " AuroraCrushApp/1.0");
        web.addJavascriptInterface(new Bridge(this), "AuroraCrushNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message)
                        .setPositiveButton(android.R.string.ok, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                result.confirm();
                            }
                        }).setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override
                            public void onCancel(DialogInterface dialog) {
                                result.cancel();
                            }
                        }).show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message)
                        .setPositiveButton(android.R.string.ok, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                result.confirm();
                            }
                        }).setNegativeButton(android.R.string.cancel, new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                result.cancel();
                            }
                        }).setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override
                            public void onCancel(DialogInterface dialog) {
                                result.cancel();
                            }
                        }).show();
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri target = Uri.parse(url);
                if ("https".equals(target.getScheme()) && HOST.equals(target.getHost())) {
                    return false;
                }
                // Everything else opens in the browser or the matching app, so it can never reach the share bridge.
                String scheme = target.getScheme();
                if ("https".equals(scheme) || "whatsapp".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme) || "sms".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, target));
                    } catch (RuntimeException ignored) {
                        // nothing installed to open it
                    }
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                trusted = url != null && url.startsWith("https://" + HOST + "/");
                if (trusted) {
                    view.evaluateJavascript(SHARE_SCRIPT, null);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (trusted) {
                    view.evaluateJavascript(SHARE_SCRIPT, new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            Log.i(TAG, "share: " + value);
                        }
                    });
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    trusted = false;
                    view.loadDataWithBaseURL("https://appassets.androidplatform.net/offline", OFFLINE, "text/html", "utf-8", null);
                }
            }
        });
        setContentView(web);
        if (state == null || web.restoreState(state) == null) {
            Uri link = getIntent() == null ? null : getIntent().getData();
            web.loadUrl(link != null && "https".equals(link.getScheme()) && HOST.equals(link.getHost()) ? link.toString() : HOME);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri link = intent.getData();
        if (link != null && "https".equals(link.getScheme()) && HOST.equals(link.getHost())) {
            web.loadUrl(link.toString());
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
