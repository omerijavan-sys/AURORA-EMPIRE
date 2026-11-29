package ke.co.primegramx.store;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.Map;

/**
 * Downloads an app into this app's cache, checks it, and hands it to Android's installer.
 * It lives as long as the process, so closing the screen does not lose a download.
 */
final class Installer {
    interface Screen {
        boolean isVisible();
        /** Explains Android's permission and offers to open the setting. */
        void askToAllowInstalls();
        void changed();
        void failed(String packageName, String message);
    }

    private static final class Job {
        String url;
        String sha256;
        volatile int percent;
        volatile File ready;
    }

    /** A message that can be shown to the person as it is. */
    private static final class Problem extends IOException {
        Problem(String message) {
            super(message);
        }
    }

    private static Installer instance;

    static synchronized Installer get(Context context) {
        if (instance == null) {
            instance = new Installer(context.getApplicationContext());
        }
        return instance;
    }

    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Job> jobs = new HashMap<>();
    private Screen screen;
    /** A finished download waiting for the person to allow installs. */
    private File waiting;

    private Installer(Context context) {
        this.context = context;
        // Downloads from an earlier run are no longer tracked, so clear them out.
        File[] old = folder(context).listFiles();
        if (old != null) {
            for (File file : old) {
                file.delete();
            }
        }
    }

    static File folder(Context context) {
        File folder = new File(context.getCacheDir(), "apks");
        folder.mkdirs();
        return folder;
    }

    synchronized void attach(Screen screen) {
        this.screen = screen;
    }

    synchronized void detach(Screen screen) {
        if (this.screen == screen) {
            this.screen = null;
        }
    }

    private synchronized Screen screen() {
        return screen;
    }

    synchronized void describe(String packageName, JSONObject status) throws JSONException {
        Job job = jobs.get(packageName);
        status.put("state", job == null ? "" : job.ready != null ? "ready" : "downloading");
        status.put("percent", job == null ? 0 : job.percent);
    }

    /** Called on the main thread. Starts a download, or reopens the installer for a finished one. */
    void install(final String packageName, String url, String sha256, final int version) {
        final Job job;
        synchronized (this) {
            Job existing = jobs.get(packageName);
            if (existing != null) {
                if (existing.ready == null) {
                    return;
                }
                if (existing.ready.isFile() && existing.url.equals(url) && existing.sha256.equals(sha256)) {
                    open(existing.ready);
                    return;
                }
                jobs.remove(packageName);
            }
            if (!allowed(url)) {
                report(packageName, "This download isn't from Prime Store.");
                return;
            }
            job = new Job();
            job.url = url;
            job.sha256 = sha256 == null ? "" : sha256;
            jobs.put(packageName, job);
        }
        changed();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    final File file = download(packageName, job, version);
                    main.post(new Runnable() {
                        @Override
                        public void run() {
                            job.ready = file;
                            changed();
                            // Android only lets an app on screen open the installer.
                            Screen now = screen();
                            if (now != null && now.isVisible()) {
                                open(file);
                            }
                        }
                    });
                } catch (final IOException error) {
                    synchronized (Installer.this) {
                        jobs.remove(packageName);
                    }
                    main.post(new Runnable() {
                        @Override
                        public void run() {
                            report(packageName, error instanceof Problem ? error.getMessage()
                                    : "The download stopped. Check your connection and try again.");
                        }
                    });
                }
            }
        }, "download " + packageName).start();
    }

    /** Only the store's own site and the Primegram X site, over the same kind of connection as the store. */
    private static boolean allowed(String url) {
        if (url == null) {
            return false;
        }
        Uri target = Uri.parse(url);
        Uri store = Uri.parse(Config.STORE_URL);
        boolean ownSite = store.getScheme().equals(target.getScheme())
                && store.getEncodedAuthority().equals(target.getEncodedAuthority());
        boolean primegram = "https".equals(target.getScheme())
                && "primegramx.co.ke".equals(target.getEncodedAuthority());
        return ownSite || primegram;
    }

    private File download(String packageName, Job job, int version) throws IOException {
        File part = new File(folder(context), packageName + ".part");
        File done = new File(folder(context), packageName + ".apk");
        HttpURLConnection connection = (HttpURLConnection) new URL(job.url).openConnection();
        try {
            connection.setConnectTimeout(20_000);
            connection.setReadTimeout(40_000);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setUseCaches(false);
            if (connection.getResponseCode() != 200) {
                throw new Problem("The file isn't available right now. Try again later.");
            }
            if (job.url.startsWith("https:") && !"https".equals(connection.getURL().getProtocol())) {
                throw new Problem("The download moved to an unsafe address, so it was stopped.");
            }
            long total = connection.getContentLength();
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long received = 0;
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                byte[] chunk = new byte[64 * 1024];
                for (int n; (n = in.read(chunk)) != -1; ) {
                    received += n;
                    if (received > 600L * 1024 * 1024) {
                        throw new Problem("The file is too large to be an app.");
                    }
                    out.write(chunk, 0, n);
                    digest.update(chunk, 0, n);
                    int percent = total > 0 ? (int) Math.min(99, received * 100 / total) : 0;
                    if (percent >= job.percent + 2) {
                        job.percent = percent;
                        changed();
                    }
                }
            } catch (IOException error) {
                if (part.getUsableSpace() < 1024 * 1024) {
                    throw new Problem("Your phone is out of space. Free some and try again.");
                }
                throw error;
            }
            if (total > 0 && received != total) {
                throw new IOException("short download");
            }
            if (!job.sha256.isEmpty() && !hex(digest.digest()).equalsIgnoreCase(job.sha256)) {
                throw new Problem("The downloaded file didn't match the store's copy. Try again.");
            }
            if (!part.renameTo(done)) {
                throw new IOException("rename failed");
            }
            PackageInfo info = context.getPackageManager().getPackageArchiveInfo(done.getPath(), 0);
            if (info == null) {
                throw new Problem("This phone can't read that app. It may need a newer Android.");
            }
            if (!packageName.equals(info.packageName)) {
                throw new Problem("The downloaded file is a different app, so it was not installed.");
            }
            return done;
        } catch (NoSuchAlgorithmException impossible) {
            throw new IOException(impossible);
        } finally {
            part.delete();
            connection.disconnect();
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder text = new StringBuilder();
        for (byte b : bytes) {
            text.append(String.format("%02x", b & 0xff));
        }
        return text.toString();
    }

    /** Android 8 and newer asks once, per app, before it may install others. */
    private boolean mayInstall() {
        if (Build.VERSION.SDK_INT < 26) {
            return true;
        }
        try {
            // The method is newer than the SDK used to compile.
            return (Boolean) PackageManager.class.getMethod("canRequestPackageInstalls")
                    .invoke(context.getPackageManager());
        } catch (ReflectiveOperationException unavailable) {
            return true;
        }
    }

    /** Called when the store comes back on screen, for example from Settings. */
    void screenResumed() {
        File file = waiting;
        if (file != null && mayInstall()) {
            waiting = null;
            if (file.isFile()) {
                open(file);
            }
        }
    }

    private void open(File file) {
        if (!mayInstall()) {
            waiting = file;
            Screen now = screen();
            if (now != null) {
                now.askToAllowInstalls();
            }
            return;
        }
        waiting = null;
        Uri uri = Uri.parse("content://" + context.getPackageName() + ".apks/" + file.getName());
        Intent install = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, ApkProvider.TYPE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(install);
        } catch (RuntimeException missing) {
            report(file.getName().replaceFirst("\\.apk$", ""), "This phone couldn't open its app installer.");
        }
    }

    private void changed() {
        Screen now = screen();
        if (now != null) {
            now.changed();
        }
    }

    private void report(String packageName, String message) {
        Screen now = screen();
        if (now != null) {
            now.changed();
            now.failed(packageName, message);
        }
    }
}
