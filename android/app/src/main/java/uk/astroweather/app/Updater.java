package uk.astroweather.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Downloads a new APK from the GitHub release page and hands it to Android's
 * installer. Android always asks the user to confirm; no normal app can
 * install silently.
 */
final class Updater {
    private Updater() {}

    static void install(MainActivity a, String url) {
        if (Build.VERSION.SDK_INT >= 26 && !a.getPackageManager().canRequestPackageInstalls()) {
            a.js("window.__updateDone(false," + JSONObject.quote("Allow Astro Weather to install updates, then tap Install again") + ")");
            a.runOnUiThread(() -> a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + a.getPackageName()))));
            return;
        }
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                if (!url.startsWith("https://github.com/") && !url.startsWith("https://objects.githubusercontent.com/")) {
                    throw new Exception("Unexpected download address");
                }
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                c.setRequestProperty("User-Agent", "AstroWeather-Android");
                if (c.getResponseCode() >= 400) throw new Exception("Download failed (HTTP " + c.getResponseCode() + ")");
                long len = c.getContentLengthLong();

                PackageInstaller pi = a.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                int sid = pi.createSession(sp);
                PackageInstaller.Session s = pi.openSession(sid);
                try (InputStream in = c.getInputStream(); OutputStream out = s.openWrite("update.apk", 0, len > 0 ? len : -1)) {
                    byte[] buf = new byte[65536];
                    long done = 0;
                    int n, lastPct = -1;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        if (len > 0) {
                            int pct = (int) (done * 100 / len);
                            if (pct != lastPct && pct % 5 == 0) {
                                lastPct = pct;
                                a.js("window.__updateProgress(" + pct + ")");
                            }
                        }
                    }
                    s.fsync(out);
                }
                Intent i = new Intent(a, InstallReceiver.class).setAction("uk.astroweather.app.INSTALL");
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent p = PendingIntent.getBroadcast(a, sid, i, flags);
                s.commit(p.getIntentSender());
                s.close();
                a.js("window.__updateDone(true,'')");
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage() : e.toString();
                a.js("window.__updateDone(false," + JSONObject.quote(msg) + ")");
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }
}
