package uk.astroweather.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.util.Base64;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Astro Weather: a thin shell around the web app in assets/www.
 * The page asks this activity to download forecasts (AstroNative.get) so the
 * requests aren't limited by browser cross-site rules, and to share the
 * phone's location when the user taps "Use my current location".
 */
public class MainActivity extends Activity {
    private static final int LOCATION_REQUEST = 1;
    private static final int NOTIFY_REQUEST = 2;
    private WebView web;
    private GeolocationPermissions.Callback pendingGeo;
    private String pendingGeoOrigin;
    private final ExecutorService pool = Executors.newFixedThreadPool(3);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(0xFF070B16);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(true);
        // lets the page read the NASA night-lights tiles for the darker-spot search
        s.setAllowUniversalAccessFromFileURLs(true);
        // map tile servers ask apps to identify themselves
        s.setUserAgentString(s.getUserAgentString() + " AstroWeather-Android/" + versionCode());
        Reminders.rescheduleAll(this);

        web.addJavascriptInterface(new Bridge(), "AstroNative");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeo = callback;
                    pendingGeoOrigin = origin;
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_COARSE_LOCATION,
                            Manifest.permission.ACCESS_FINE_LOCATION}, LOCATION_REQUEST);
                }
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("file".equals(uri.getScheme())) return false;
                // any web link opens in the phone's browser
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            }
        });
        web.loadUrl("file:///android_asset/www/index.html");
    }

    /** Run JavaScript in the page from any thread. */
    void js(final String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    @SuppressWarnings("deprecation")
    private int versionCode() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == LOCATION_REQUEST && pendingGeo != null) {
            pendingGeo.invoke(pendingGeoOrigin, hasLocationPermission(), false);
            pendingGeo = null;
            pendingGeoOrigin = null;
        }
    }

    @Override
    public void onBackPressed() {
        // let the page close an open panel first
        web.evaluateJavascript("window.__back ? window.__back() : false", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        pool.shutdownNow();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** Called from JavaScript as AstroNative.get(id, url); answers via window.__nativeDone. */
    private class Bridge {
        @JavascriptInterface
        public String version() {
            return String.valueOf(versionCode());
        }

        @JavascriptInterface
        public void askNotifications() {
            if (Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY_REQUEST));
            }
        }

        @JavascriptInterface
        public String schedule(String id, String atMillis, String title, String body) {
            try {
                Reminders.schedule(MainActivity.this, id, Long.parseLong(atMillis), title, body);
                return "ok";
            } catch (Exception e) {
                return e.getMessage() != null ? e.getMessage() : e.toString();
            }
        }

        @JavascriptInterface
        public void cancel(String id) {
            Reminders.cancel(MainActivity.this, id);
        }

        @JavascriptInterface
        public void update(String url) {
            Updater.install(MainActivity.this, url);
        }

        @JavascriptInterface
        public void setBarColor(final String hex) {
            runOnUiThread(() -> {
                try {
                    int c = Color.parseColor(hex);
                    getWindow().setStatusBarColor(c);
                    getWindow().setNavigationBarColor(c);
                    web.setBackgroundColor(c);
                    boolean light = (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) > 160;
                    View d = getWindow().getDecorView();
                    int f = d.getSystemUiVisibility();
                    f = light ? (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
                    d.setSystemUiVisibility(f);
                } catch (Exception ignored) {
                    // bad colour string: keep the current colours
                }
            });
        }

        @JavascriptInterface
        public void get(final int id, final String url) {
            pool.execute(() -> {
                boolean ok = false;
                String body;
                HttpURLConnection c = null;
                try {
                    if (!url.startsWith("https://") && !url.startsWith("http://")) throw new Exception("Bad address");
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    c.setRequestProperty("User-Agent", "AstroWeather-Android/1.0");
                    int code = c.getResponseCode();
                    InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    if (in != null) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        in.close();
                    }
                    ok = code < 400;
                    body = ok ? out.toString("UTF-8") : "HTTP " + code;
                } catch (Exception e) {
                    body = e.getMessage() != null ? e.getMessage() : e.toString();
                } finally {
                    if (c != null) c.disconnect();
                }
                final String js = "window.__nativeDone(" + id + "," + ok + ",'"
                        + Base64.encodeToString(body.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP) + "')";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
            });
        }
    }
}
