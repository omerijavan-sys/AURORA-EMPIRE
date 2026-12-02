package ke.co.primegramx.crush;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** What Crush may ask Android to do: open the share sheet with a link or a picture. Only Crush's own pages may call it. */
final class Bridge {
    private final MainActivity activity;
    private String name = ShareProvider.NAMES[0];
    private String type = "image/png";
    private OutputStream out;

    Bridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void shareText(String text) {
        if (!activity.trusted || text == null || text.length() > 4000) {
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        open(Intent.createChooser(send, "Share"));
    }

    /** A picture arrives in small pieces: beginFile, many addChunk, then endFile. */
    @JavascriptInterface
    public synchronized void beginFile(String fileName, String mime) {
        close();
        if (!activity.trusted) {
            return;
        }
        boolean webp = mime != null && mime.contains("webp");
        boolean png = mime != null && mime.contains("png");
        name = png ? ShareProvider.NAMES[0] : webp ? ShareProvider.NAMES[2] : ShareProvider.NAMES[1];
        type = png ? "image/png" : webp ? "image/webp" : "image/jpeg";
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

    /** Returns "shared" or "error". */
    @JavascriptInterface
    public synchronized String endFile(String text) {
        boolean whole = out != null;
        close();
        if (!whole || !activity.trusted) {
            return "error";
        }
        File file = ShareProvider.file(activity, name);
        if (file.length() < 100 || file.length() > 12_000_000) {
            return "error";
        }
        try {
            Uri uri = ShareProvider.uri(name);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(type);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (text != null && text.length() <= 4000) {
                send.putExtra(Intent.EXTRA_TEXT, text);
            }
            send.setClipData(ClipData.newRawUri("Crush picture", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Share");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            open(chooser);
            return "shared";
        } catch (RuntimeException failed) {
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

    private void open(final Intent intent) {
        final Activity host = activity;
        host.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                host.startActivity(intent);
            }
        });
    }
}
