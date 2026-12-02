package ke.co.primegramx.dare;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** What the game may ask Android to do: share a link, and share or save a dare video. */
final class Bridge {
    private final Activity activity;
    private String name = ShareProvider.MP4;
    private String type = "video/mp4";
    private OutputStream out;

    Bridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void shareText(String text) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        open(Intent.createChooser(send, "Invite your friends"));
    }

    /** A video arrives in small pieces: beginFile, many addChunk, then endFile. */
    @JavascriptInterface
    public synchronized void beginFile(String fileName, String mime) {
        close();
        boolean webm = mime != null && mime.contains("webm");
        name = webm ? ShareProvider.WEBM : ShareProvider.MP4;
        type = webm ? "video/webm" : "video/mp4";
        try {
            out = new FileOutputStream(ShareProvider.file(activity, name));
        } catch (IOException failed) {
            out = null;
        }
    }

    @JavascriptInterface
    public synchronized void addChunk(String base64) {
        if (out == null) {
            return;
        }
        try {
            out.write(Base64.decode(base64, Base64.DEFAULT));
        } catch (IOException | RuntimeException failed) {
            close();
        }
    }

    /** Returns "shared", "saved" or "error". */
    @JavascriptInterface
    public synchronized String endFile(String action, String text) {
        boolean whole = out != null;
        close();
        if (!whole) {
            return "error";
        }
        File file = ShareProvider.file(activity, name);
        try {
            if ("save".equals(action)) {
                save(file);
                return "saved";
            }
            Uri uri = ShareProvider.uri(name);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(type);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_TEXT, text);
            send.setClipData(ClipData.newRawUri("Dare video", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Share your dare");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            open(chooser);
            return "shared";
        } catch (IOException | RuntimeException failed) {
            return "error";
        }
    }

    private void close() {
        if (out != null) {
            try {
                out.close();
            } catch (IOException ignored) {
                // nothing more to do
            }
            out = null;
        }
    }

    private void save(File file) throws IOException {
        String stamp = name.replace("aurora-dare", "aurora-dare-" + System.currentTimeMillis());
        if (Build.VERSION.SDK_INT >= 29) {
            ContentResolver resolver = activity.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Video.Media.DISPLAY_NAME, stamp);
            values.put(MediaStore.Video.Media.MIME_TYPE, type);
            // Written as text because the build uses an older Android library than these columns.
            values.put("relative_path", "Movies/Aurora Dare");
            values.put("is_pending", 1);
            Uri item = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
            if (item == null) {
                throw new IOException("Gallery refused the video");
            }
            try {
                copy(file, resolver.openOutputStream(item));
            } catch (IOException | RuntimeException failed) {
                resolver.delete(item, null, null);
                throw failed;
            }
            ContentValues done = new ContentValues();
            done.put("is_pending", 0);
            resolver.update(item, done, null, null);
            return;
        }
        if (activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[] {Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1);
            throw new IOException("Asked for permission");
        }
        File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "Aurora Dare");
        if (!folder.isDirectory() && !folder.mkdirs()) {
            throw new IOException("No folder");
        }
        File target = new File(folder, stamp);
        copy(file, new FileOutputStream(target));
        MediaScannerConnection.scanFile(activity, new String[] {target.getPath()}, new String[] {type}, null);
    }

    private static void copy(File from, OutputStream to) throws IOException {
        if (to == null) {
            throw new IOException("Could not open the file");
        }
        InputStream in = new FileInputStream(from);
        try {
            byte[] buffer = new byte[65536];
            for (int read = in.read(buffer); read >= 0; read = in.read(buffer)) {
                to.write(buffer, 0, read);
            }
        } finally {
            in.close();
            to.close();
        }
    }

    private void open(final Intent intent) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                activity.startActivity(intent);
            }
        });
    }
}
