package ke.co.primegramx.aurorachat;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Size;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The phone's photos and videos for the in-app picker (AuroraGalleryNative). The list comes over the bridge; thumbnails and
 * the chosen file are served to the page at /chat/_media/..., only once the person has allowed access.
 */
class Gallery {
    static final int REQUEST = 45;
    private static final String IMAGES = "android.permission.READ_MEDIA_IMAGES";
    private static final String VIDEOS = "android.permission.READ_MEDIA_VIDEO";
    private static final String CHOSEN = "android.permission.READ_MEDIA_VISUAL_USER_SELECTED";
    private static final String STORAGE = "android.permission.READ_EXTERNAL_STORAGE";

    private final Activity app;
    private final WebView web;

    Gallery(Activity app, WebView web) {
        this.app = app;
        this.web = web;
    }

    private boolean has(String p) {
        return Build.VERSION.SDK_INT < 23 || app.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    static String[] permissions() {
        if (Build.VERSION.SDK_INT >= 34) return new String[]{IMAGES, VIDEOS, CHOSEN};
        if (Build.VERSION.SDK_INT >= 33) return new String[]{IMAGES, VIDEOS};
        return new String[]{STORAGE};
    }

    /** "all", "some" (Android 14: only the items the person picked) or "none". */
    @JavascriptInterface
    public String access() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (has(IMAGES) || has(VIDEOS)) return "all";
            return Build.VERSION.SDK_INT >= 34 && has(CHOSEN) ? "some" : "none";
        }
        return has(STORAGE) ? "all" : "none";
    }

    /** Asks (or, with partial access, lets the person choose more), then calls window.__nuronGallery(). */
    @JavascriptInterface
    public void request() {
        app.runOnUiThread(new Runnable() {
            public void run() {
                if (!onOurPage()) return;
                if (Build.VERSION.SDK_INT >= 23) app.requestPermissions(permissions(), REQUEST);
            }
        });
    }

    /** Opens this app's settings, for when Android no longer shows the question. */
    @JavascriptInterface
    public void settings() {
        app.startActivity(new android.content.Intent("android.settings.APPLICATION_DETAILS_SETTINGS", Uri.parse("package:" + app.getPackageName())));
    }

    void answered() {
        web.evaluateJavascript("window.__nuronGallery&&window.__nuronGallery()", null);
    }

    private boolean onOurPage() {
        String url = web.getUrl();
        return url != null && MainActivity.ours(Uri.parse(url));
    }

    /** Newest first, as [{id, video, mime, name, size, seconds}]. */
    @JavascriptInterface
    public String list(int offset, int limit) {
        JSONArray out = new JSONArray();
        if ("none".equals(access())) return out.toString();
        String[] columns = Build.VERSION.SDK_INT >= 29
                ? new String[]{"_id", "media_type", "mime_type", "_display_name", "_size", "duration"}
                : new String[]{"_id", "media_type", "mime_type", "_display_name", "_size"};
        Cursor c = null;
        try {
            c = app.getContentResolver().query(MediaStore.Files.getContentUri("external"), columns, "media_type IN (1,3)", null, "date_added DESC");
            if (c == null || !c.moveToPosition(offset)) return out.toString();
            do {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("video", c.getInt(1) == 3);
                o.put("mime", c.getString(2));
                o.put("name", c.getString(3));
                o.put("size", c.getLong(4));
                if (columns.length > 5) o.put("seconds", c.getLong(5) / 1000);
                out.put(o);
            } while (out.length() < limit && c.moveToNext());
        } catch (Exception e) {
            android.util.Log.w("Nuron", "gallery", e);
        } finally {
            if (c != null) c.close();
        }
        return out.toString();
    }

    /** Answers /chat/_media/{thumb|file}/{i|v}/{id}; null for every other request. */
    WebResourceResponse serve(Uri u) {
        if (!MainActivity.ours(u)) return null;
        List<String> p = u.getPathSegments();
        if (p.size() != 5 || !"_media".equals(p.get(1))) return null;
        try {
            if ("none".equals(access())) return null;
            boolean video = "v".equals(p.get(3));
            long id = Long.parseLong(p.get(4));
            Uri at = ContentUris.withAppendedId(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
            ContentResolver r = app.getContentResolver();
            if ("file".equals(p.get(2))) {
                String mime = r.getType(at);
                return new WebResourceResponse(mime != null ? mime : "application/octet-stream", null, r.openInputStream(at));
            }
            Bitmap b;
            if (Build.VERSION.SDK_INT >= 29) {
                // loadThumbnail is newer than the jar we compile against.
                b = (Bitmap) ContentResolver.class.getMethod("loadThumbnail", Uri.class, Size.class, android.os.CancellationSignal.class)
                        .invoke(r, at, new Size(320, 320), null);
            } else {
                b = video ? MediaStore.Video.Thumbnails.getThumbnail(r, id, MediaStore.Video.Thumbnails.MINI_KIND, null)
                        : MediaStore.Images.Thumbnails.getThumbnail(r, id, MediaStore.Images.Thumbnails.MINI_KIND, null);
            }
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.JPEG, 80, bytes);
            return new WebResourceResponse("image/jpeg", null, new ByteArrayInputStream(bytes.toByteArray()));
        } catch (Exception e) {
            android.util.Log.w("Nuron", "media", e);
            return null;
        }
    }
}
