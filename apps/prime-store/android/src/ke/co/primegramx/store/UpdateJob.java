package ke.co.primegramx.store;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * About twice a day, reads the store page and compares its version numbers with what is installed.
 * A new set of updates is mentioned once. Nothing about the phone is sent anywhere.
 */
public class UpdateJob extends JobService {
    private static final int ID = 1;
    private static final String CHANNEL = "updates";
    private static final Pattern LISTED = Pattern.compile("data-package=\"([\\w.]+)\" data-version=\"(\\d{1,9})\"");

    static void schedule(Context context) {
        JobScheduler jobs = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        for (JobInfo waiting : jobs.getAllPendingJobs()) {
            if (waiting.getId() == ID) {
                return; // scheduling again would restart the wait
            }
        }
        jobs.schedule(new JobInfo.Builder(ID, new ComponentName(context, UpdateJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(12L * 60 * 60 * 1000)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(final JobParameters job) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    check();
                } catch (IOException | RuntimeException offline) {
                    // the next run tries again
                }
                jobFinished(job, false);
            }
        }, "update check").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters job) {
        return false;
    }

    @SuppressWarnings("deprecation")
    private void check() throws IOException {
        Matcher listed = LISTED.matcher(page());
        StringBuilder found = new StringBuilder();
        int count = 0;
        while (listed.find()) {
            try {
                if (getPackageManager().getPackageInfo(listed.group(1), 0).versionCode
                        < Integer.parseInt(listed.group(2))) {
                    found.append(listed.group(1)).append(':').append(listed.group(2)).append(' ');
                    count++;
                }
            } catch (PackageManager.NameNotFoundException notInstalled) {
                // nothing to update
            }
        }
        SharedPreferences told = getSharedPreferences("updates", MODE_PRIVATE);
        if (count > 0 && !found.toString().equals(told.getString("told", ""))) {
            tell(count);
        }
        told.edit().putString("told", found.toString()).apply();
    }

    private String page() throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(Config.STORE_URL).openConnection();
        try {
            connection.setConnectTimeout(20_000);
            connection.setReadTimeout(40_000);
            if (connection.getResponseCode() != 200) {
                throw new IOException("no page");
            }
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream text = new ByteArrayOutputStream();
                byte[] chunk = new byte[16 * 1024];
                for (int n; (n = in.read(chunk)) != -1; ) {
                    text.write(chunk, 0, n);
                    if (text.size() > 4 * 1024 * 1024) {
                        throw new IOException("page too big");
                    }
                }
                return text.toString("UTF-8");
            }
        } finally {
            connection.disconnect();
        }
    }

    @SuppressWarnings("deprecation")
    private void tell(int count) {
        NotificationManager notices = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Notification.Builder notice = new Notification.Builder(this)
                .setSmallIcon(R.drawable.ic_update)
                .setContentTitle(count == 1 ? "1 app update" : count + " app updates")
                .setContentText("Open Prime Store to update.")
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
                        0x04000000 /* FLAG_IMMUTABLE, newer than the SDK used to compile */));
        if (Build.VERSION.SDK_INT >= 26) {
            // Channels are newer than the SDK used to compile.
            try {
                Class<?> channelClass = Class.forName("android.app.NotificationChannel");
                Object channel = channelClass.getConstructor(String.class, CharSequence.class, int.class)
                        .newInstance(CHANNEL, "App updates", 3);
                NotificationManager.class.getMethod("createNotificationChannel", channelClass).invoke(notices, channel);
                Notification.Builder.class.getMethod("setChannelId", String.class).invoke(notice, CHANNEL);
            } catch (ReflectiveOperationException unavailable) {
                return;
            }
        }
        notices.notify(ID, notice.build());
    }
}
