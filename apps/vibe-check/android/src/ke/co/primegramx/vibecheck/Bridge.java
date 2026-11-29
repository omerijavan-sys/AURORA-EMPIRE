package ke.co.primegramx.vibecheck;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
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
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** What the web app may ask Android to do: copy, share and save the story image. */
final class Bridge {
    private final Activity activity;

    Bridge(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public boolean copy(String text) {
        try {
            ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(ClipData.newPlainText("Vibe Check link", text));
            return true;
        } catch (RuntimeException failed) {
            return false;
        }
    }

    @JavascriptInterface
    public void shareText(String text) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        open(Intent.createChooser(send, "Share your link"));
    }

    /** Returns "saved", "permission" (asked for it just now) or "error". */
    @JavascriptInterface
    public String saveImage(String base64) {
        try {
            byte[] png = Base64.decode(base64, Base64.DEFAULT);
            String name = "vibe-check-" + System.currentTimeMillis() + ".png";
            if (Build.VERSION.SDK_INT >= 29) {
                saveWithMediaStore(name, png);
                return "saved";
            }
            if (activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    != PackageManager.PERMISSION_GRANTED) {
                activity.requestPermissions(new String[] {Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1);
                return "permission";
            }
            File folder = new File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Vibe Check");
            if (!folder.isDirectory() && !folder.mkdirs()) {
                return "error";
            }
            File file = new File(folder, name);
            write(new FileOutputStream(file), png);
            MediaScannerConnection.scanFile(activity, new String[] {file.getPath()}, new String[] {"image/png"}, null);
            return "saved";
        } catch (IOException | RuntimeException failed) {
            return "error";
        }
    }

    // Android 10 and newer: apps add pictures to the gallery without any permission.
    private void saveWithMediaStore(String name, byte[] png) throws IOException {
        ContentResolver resolver = activity.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        // Written as text because the build uses an older Android library than these columns.
        values.put("relative_path", "Pictures/Vibe Check");
        values.put("is_pending", 1);
        Uri item = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
        if (item == null) {
            throw new IOException("Gallery refused the image");
        }
        try {
            write(resolver.openOutputStream(item), png);
        } catch (IOException | RuntimeException failed) {
            resolver.delete(item, null, null);
            throw failed;
        }
        ContentValues done = new ContentValues();
        done.put("is_pending", 0);
        resolver.update(item, done, null, null);
    }

    @JavascriptInterface
    public boolean shareImage(String base64) {
        try {
            write(new FileOutputStream(ShareProvider.file(activity)), Base64.decode(base64, Base64.DEFAULT));
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, ShareProvider.URI);
            send.setClipData(ClipData.newRawUri("Story image", ShareProvider.URI));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Share your story");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            open(chooser);
            return true;
        } catch (IOException | RuntimeException failed) {
            return false;
        }
    }

    private static void write(OutputStream out, byte[] data) throws IOException {
        if (out == null) {
            throw new IOException("Could not open the file");
        }
        try {
            out.write(data);
        } finally {
            out.close();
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
