package uk.astroweather.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** An alarm set by Reminders has fired: show its notification. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Reminders.show(context, intent.getStringExtra("id"));
    }
}
