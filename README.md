# Astro Weather for Android

The phone version of the Kindle astro weather dashboard. It shows the best hours for astrophotography across the next 7 nights, plus a detailed Tonight view.

- **This week**: the next good window, a grid of every night hour for 7 nights (brighter = better, tap any square for details), and a ranked list of the best windows.
- **Tonight**: verdict, 15-minute cloud chart with low/mid/high layers, darkness and moon timeline, moon phase/rise/set, 7Timer seeing and transparency, and current conditions with a dew warning.
- **Locations**: use your phone's GPS, or search for a dark site. Save as many as you like and switch between them.
- **Night vision**: Settings → Night vision → Red turns the whole app red so it doesn't spoil your dark adaptation.
- Works offline with the last forecast. Hours are rated the same way as on the Kindle.

There are two ways to put it on your phone. Both come from this one repository and update together.

| | Android app (APK) | Web app (from Chrome) |
|---|---|---|
| How you get it | Download and install a file | Open a link, tap Install |
| Updates | Install the new APK over the old one | Automatic |
| Location (GPS) | Yes | Yes |
| 7Timer seeing/transparency | Yes | Only if 7Timer allows it from a browser |

## 1. Put it on GitHub (once, about 5 minutes)

1. On github.com, create a **public** repository called `astro-weather-app`.
2. Upload everything in this folder, including the hidden `.github` folder. The easiest way is **Add file → Upload files**: drag in the folder's contents, then **Commit**.
3. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
4. Open the **Actions** tab. Two jobs start on their own: *Build Android app* (about 4 minutes) and *Publish web app* (about 1 minute). If they don't, open each one and press **Run workflow**.

## 2a. Install the Android app

1. On your phone, go to `https://github.com/YOUR-USERNAME/astro-weather-app/releases/latest`.
2. Tap **AstroWeather.apk** to download it, then open the download.
3. Android will ask you to allow installs from your browser or Files app the first time. Allow it, then tap **Install**. Android may show a warning because the app isn't from the Play Store; that's expected for an app you built yourself.
4. Open **Astro Weather**, tap the name at the top, and choose **Use my current location** (allow location when asked) or search for a place.

**Updating**: after any change, the job builds a new APK on the same release page. Download it and install it over the top; your saved places and settings are kept.

## 2b. Or install the web app

1. On your phone, open `https://YOUR-USERNAME.github.io/astro-weather-app/` in **Chrome**.
2. Tap the **⋮** menu → **Install app** (or **Add to Home screen**).

## Moving to a new phone

Install it on the new phone the same way (the APK link or the web app link). Saved places are stored on each phone, so add your sites again on the new one; it takes a few seconds with GPS or search.

## Notes

- **Signing key**: `android/app/astroweather.jks` is a personal signing key with a simple password, kept in the repo so every build can update the installed app. That's fine for an app only you install. Don't use it to sign apps for other people.
- **Data**: forecasts and place search from [Open-Meteo](https://open-meteo.com) (free, no key); seeing and transparency from [7Timer](https://www.7timer.info) (sometimes down; the app says so and carries on). Sun and moon positions are worked out on the phone.
- Cloud forecasts are hourly, so the 15-minute chart is interpolated.
- To try it in a desktop browser with made-up data, open `web/index.html?demo` from a local web server.

## Files

```
web/                  the app itself (HTML, JavaScript, icons, offline support)
  engine.js           sun/moon maths, downloads and the hour ratings
  app.js              screens, locations, settings
android/              a small Android shell that bundles web/ into an APK
.github/workflows/    builds the APK and publishes the web app
```
