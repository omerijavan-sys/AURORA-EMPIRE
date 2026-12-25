package ke.co.primegramx.aurorachat;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** Draws the notification for a message or call that arrives while the app is closed or in the background. */
public class PushService extends FirebaseMessagingService {
    @Override
    public void onMessageReceived(RemoteMessage message) {
        if (MainActivity.visible) return;
        Map<String, String> d = message.getData();
        String url = d.get("url");
        Uri link = Uri.parse(url == null ? MainActivity.HOME : url);
        if (!MainActivity.ours(link)) link = Uri.parse(MainActivity.HOME);
        boolean call = "call".equals(d.get("kind"));
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent open = new Intent(Intent.ACTION_VIEW, link).setClass(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        // 0x04000000 is FLAG_IMMUTABLE; this file is compiled against an older Android jar.
        PendingIntent tap = PendingIntent.getActivity(this, link.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | 0x04000000);

        Notification.Builder b = new Notification.Builder(this)
                .setSmallIcon(getResources().getIdentifier("ic_notify", "drawable", getPackageName()))
                .setContentTitle(d.get("title"))
                .setContentText(d.get("body"))
                .setStyle(new Notification.BigTextStyle().bigText(d.get("body")))
                .setAutoCancel(true)
                .setContentIntent(tap)
                .setPriority(call ? Notification.PRIORITY_MAX : Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL);
        if (call) b.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
        channel(nm, b, call ? "calls" : "messages", call ? "Calls" : "Messages", call);
        // One line per chat: a newer message replaces the older one.
        nm.notify(link.toString(), call ? 2 : 1, b.build());
    }

    /** Notification channels are Android 8+, newer than the jar we compile against, so they're reached by name. */
    private void channel(NotificationManager nm, Notification.Builder b, String id, String name, boolean ring) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            Class<?> type = Class.forName("android.app.NotificationChannel");
            Object ch = type.getConstructor(String.class, CharSequence.class, int.class).newInstance(id, name, 4 /* IMPORTANCE_HIGH */);
            if (ring) {
                type.getMethod("setSound", Uri.class, Class.forName("android.media.AudioAttributes")).invoke(ch,
                        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                        new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
            }
            NotificationManager.class.getMethod("createNotificationChannel", type).invoke(nm, ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, id);
        } catch (Exception e) {
            android.util.Log.w("Nuron", "notification channel", e);
        }
    }
}
