package uk.astroweather.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

import java.util.Map;

/**
 * Reminders the user sets in the app. Each is stored (so it can be put back
 * after a restart) and scheduled with AlarmManager; when it fires,
 * ReminderReceiver calls show().
 */
final class Reminders {
    private static final String PREFS = "reminders";
    private static final String CHANNEL = "reminders";
    static final String ACTION = "uk.astroweather.app.REMIND";

    private Reminders() {}

    static void schedule(Context c, String id, long atMillis, String title, String body) throws Exception {
        JSONObject o = new JSONObject();
        o.put("at", atMillis);
        o.put("title", title);
        o.put("body", body);
        prefs(c).edit().putString(id, o.toString()).apply();
        setAlarm(c, id, atMillis);
    }

    static void cancel(Context c, String id) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.cancel(pending(c, id));
        prefs(c).edit().remove(id).apply();
    }

    /** After a reboot or app update: alarms are lost, so set them again. */
    static void rescheduleAll(Context c) {
        long now = System.currentTimeMillis();
        SharedPreferences p = prefs(c);
        for (Map.Entry<String, ?> e : p.getAll().entrySet()) {
            try {
                long at = new JSONObject(String.valueOf(e.getValue())).getLong("at");
                if (at > now - 60_000) setAlarm(c, e.getKey(), Math.max(at, now + 5_000));
                else p.edit().remove(e.getKey()).apply();
            } catch (Exception ignored) {
                p.edit().remove(e.getKey()).apply();
            }
        }
    }

    static void show(Context c, String id) {
        if (id == null) return;
        SharedPreferences p = prefs(c);
        String raw = p.getString(id, null);
        p.edit().remove(id).apply();
        if (raw == null) return;
        String title, body;
        try {
            JSONObject o = new JSONObject(raw);
            title = o.optString("title", "Astro Weather");
            body = o.optString("body", "");
        } catch (Exception e) {
            return;
        }
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : legacyBuilder(c);
        b.setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setColor(0xFF8AD8FF)
                .setAutoCancel(true)
                .setContentIntent(tap);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(id.hashCode(), b.build());
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder legacyBuilder(Context c) {
        return new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
    }

    private static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Stargazing reminders you set in the app");
        nm.createNotificationChannel(ch);
    }

    private static void setAlarm(Context c, String id, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent p = pending(c, id);
        // exact if Android allows it; otherwise it may arrive a few minutes late
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        } else {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        }
    }

    private static PendingIntent pending(Context c, String id) {
        Intent i = new Intent(c, ReminderReceiver.class).setAction(ACTION).putExtra("id", id);
        return PendingIntent.getBroadcast(c, id.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
