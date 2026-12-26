package ke.co.primegramx.store;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.regex.Pattern;

/** What the store page may ask the phone: what is installed, install an app, open an app. */
public class Bridge {
    private static final Pattern PACKAGE = Pattern.compile("[A-Za-z]\\w*(\\.[A-Za-z]\\w*)+");
    private final MainActivity activity;

    Bridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public int sdk() {
        return Build.VERSION.SDK_INT;
    }

    /** This version receives Primegram's answer, so the page may offer "Continue with Primegram". */
    @JavascriptInterface
    public boolean canSignIn() {
        return true;
    }

    /** This version hands the page's file fields to the phone's file picker. */
    @JavascriptInterface
    public boolean canPickFiles() {
        return true;
    }

    /** Android shows its own question before anything is removed. */
    @JavascriptInterface
    public void uninstall(final String packageName) {
        if (!valid(packageName) || packageName.equals(activity.getPackageName())) {
            return;
        }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    activity.startActivity(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + packageName)));
                } catch (RuntimeException blocked) {
                    Toast.makeText(activity, "Uninstall it from your phone's settings.", Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    @JavascriptInterface
    public String self() {
        return activity.getPackageName();
    }

    /** {"installed": version code or -1, "state": "", "downloading" or "ready", "percent": 0-100} */
    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public String status(String packageName) {
        JSONObject status = new JSONObject();
        try {
            int installed = -1;
            if (valid(packageName)) {
                try {
                    PackageInfo info = activity.getPackageManager().getPackageInfo(packageName, 0);
                    installed = info.versionCode;
                } catch (PackageManager.NameNotFoundException missing) {
                    // not installed
                }
            }
            status.put("installed", installed);
            Installer.get(activity).describe(packageName, status);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        return status.toString();
    }

    @JavascriptInterface
    public void install(final String packageName, final String url, final String sha256, final int version) {
        if (!valid(packageName)) {
            return;
        }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Installer.get(activity).install(packageName, url, sha256, version);
            }
        });
    }

    @JavascriptInterface
    public void open(final String packageName) {
        if (!valid(packageName)) {
            return;
        }
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Intent start = activity.getPackageManager().getLaunchIntentForPackage(packageName);
                try {
                    if (start != null) {
                        activity.startActivity(start);
                        return;
                    }
                } catch (RuntimeException blocked) {
                    // fall through to the message
                }
                Toast.makeText(activity, "Open it from your phone's app list.", Toast.LENGTH_LONG).show();
            }
        });
    }

    private static boolean valid(String packageName) {
        return packageName != null && packageName.length() < 200 && PACKAGE.matcher(packageName).matches();
    }
}
