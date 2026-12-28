/* Astro weather engine: sun/moon maths, data fetching and hour scoring.
   Same rules as the Kindle (KOReader) plugin, so both rate nights alike.
   Times are Unix seconds (UTC) throughout. */
'use strict';
const Engine = (() => {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const SYNODIC = 29.530588853;
  const norm = a => ((a % 360) + 360) % 360;
  const d2000 = t => t / 86400 + 2440587.5 - 2451545.0;
  const gmst = d => rad * norm(280.46061837 + 360.98564736629 * d);
  const altitude = (ra, dec, d, lat, lon) => {
    const H = gmst(d) + rad * lon - ra, phi = rad * lat;
    return deg * Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  };
  const sunLon = d => {
    const g = rad * norm(357.529 + 0.98560028 * d), q = norm(280.459 + 0.98564736 * d);
    return norm(q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g));
  };
  function sunAlt(t, lat, lon) {
    const d = d2000(t), L = rad * sunLon(d), e = rad * (23.439 - 0.00000036 * d);
    return altitude(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), Math.asin(Math.sin(e) * Math.sin(L)), d, lat, lon);
  }
  function moonEcl(T) {
    const s = (a, b) => Math.sin(rad * (a + b * T)), c = (a, b) => Math.cos(rad * (a + b * T));
    const lam = 218.32 + 481267.881 * T + 6.29 * s(135.0, 477198.87) - 1.27 * s(259.3, -413335.36)
      + 0.66 * s(235.7, 890534.22) + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03);
    const beta = 5.13 * s(93.3, 483202.03) + 0.28 * s(228.2, 960400.87) - 0.28 * s(318.3, 6003.18) - 0.17 * s(217.6, -407332.20);
    const par = 0.9508 + 0.0518 * c(134.9, 477198.85) + 0.0095 * c(259.2, -413335.38) + 0.0078 * c(235.7, 890534.23) + 0.0028 * c(269.9, 954397.70);
    return [norm(lam), beta, par];
  }
  function moonAlt(t, lat, lon) {
    const d = d2000(t);
    let [lam, beta, par] = moonEcl(d / 36525);
    const e = rad * 23.439; lam *= rad; beta *= rad;
    const ra = Math.atan2(Math.sin(lam) * Math.cos(e) - Math.tan(beta) * Math.sin(e), Math.cos(lam));
    const dec = Math.asin(Math.sin(beta) * Math.cos(e) + Math.cos(beta) * Math.sin(e) * Math.sin(lam));
    const alt = altitude(ra, dec, d, lat, lon);
    return alt - par * Math.cos(rad * alt);
  }
  function moonState(t) {
    const d = d2000(t), elong = norm(moonEcl(d / 36525)[0] - sunLon(d));
    const illum = (1 - Math.cos(rad * elong)) / 2;
    let name;
    if (elong < 10 || elong > 350) name = 'New moon';
    else if (Math.abs(elong - 90) < 10) name = 'First quarter';
    else if (Math.abs(elong - 180) < 10) name = 'Full moon';
    else if (Math.abs(elong - 270) < 10) name = 'Last quarter';
    else name = elong < 90 ? 'Waxing crescent' : elong < 180 ? 'Waxing gibbous' : elong < 270 ? 'Waning gibbous' : 'Waning crescent';
    return { illum, age: elong / 360 * SYNODIC, elong, name };
  }
  const darkness = a => a > -6 ? 0 : a > -12 ? 1 : a > -18 ? 2 : 3;
  function moonEvents(t0, lat, lon, hours = 48) {
    const thr = -0.833, step = 300;
    let rise, set, prev = moonAlt(t0, lat, lon);
    for (let i = 1; i <= hours * 12; i++) {
      const t = t0 + i * step, a = moonAlt(t, lat, lon);
      const tc = t - step + step * (thr - prev) / (a - prev);
      if (rise == null && prev < thr && a >= thr) rise = tc;
      if (set == null && prev >= thr && a < thr) set = tc;
      if (rise != null && set != null) break;
      prev = a;
    }
    return { rise, set };
  }
  function nightBounds(t0, lat, lon, level) {
    const step = 300, n = 36 * 12, dark = [];
    for (let i = 0; i < n; i++) dark[i] = sunAlt(t0 + i * step, lat, lon) < level;
    const runFrom = i0 => {
      let i = i0; while (i < n && !dark[i]) i++;
      if (i >= n) return null;
      let j = i; while (j < n && dark[j]) j++;
      return [i, j];
    };
    let r = runFrom(0);
    if (r && r[0] === 0 && (r[1] - r[0]) * 5 < 60) r = runFrom(r[1]);
    if (!r) return null;
    return { start: r[0] === 0 ? null : t0 + r[0] * step, end: r[1] < n ? t0 + r[1] * step : null };
  }
  function nextPhase(t0, target) {
    let prev = norm(moonState(t0).elong - target);
    for (let k = 1; k <= 24 * 32; k++) {
      const t = t0 + k * 3600, d = norm(moonState(t).elong - target);
      if (d < prev - 180) return t;
      prev = d;
    }
    return null;
  }

  /* ---------------- data ---------------- */
  const HOURLY = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'temperature_2m',
    'dew_point_2m', 'relative_humidity_2m', 'visibility', 'wind_speed_10m', 'precipitation_probability'];
  const CURRENT = ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'wind_speed_10m', 'visibility', 'cloud_cover'];

  // getText is supplied by the app: native bridge in the APK, fetch() in the browser
  let getText = async url => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  };
  const setGetText = fn => { getText = fn; };
  const getJSON = async url => {
    const d = JSON.parse(await getText(url));
    if (d && d.error) throw new Error(d.reason || 'API error');
    return d;
  };
  const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;

  async function geocode(q) {
    const d = await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=' + encodeURIComponent(q));
    return (d.results || []).filter(r => num(r.latitude) != null).map(r => ({
      name: r.name, lat: r.latitude, lon: r.longitude,
      label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
    }));
  }

  async function forecast(lat, lon, wind) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`
      + `&hourly=${HOURLY.join(',')}&current=${CURRENT.join(',')}&timezone=auto&timeformat=unixtime`
      + `&past_days=1&forecast_days=8&wind_speed_unit=${wind}`;
    const d = await getJSON(url);
    if (!d.hourly || !Array.isArray(d.hourly.time)) throw new Error('No hourly data');
    const f = { time: d.hourly.time.map(num), tz: d.timezone || null, off: num(d.utc_offset_seconds) || 0, current: {} };
    for (const k of HOURLY) f[k] = f.time.map((_, i) => num((d.hourly[k] || [])[i]));
    for (const k of CURRENT) f.current[k] = num((d.current || {})[k]);
    return f;
  }

  // 7Timer ASTRO: seeing/transparency, 3-hourly, ~3 days. Often down; failures are fine.
  async function sevenTimer(lat, lon) {
    const q = `lon=${lon.toFixed(3)}&lat=${lat.toFixed(3)}&ac=0&unit=metric&output=json&tzshift=0`;
    let d;
    for (const base of ['https://www.7timer.info/bin/astro.php?', 'http://www.7timer.info/bin/astro.php?']) {
      try { d = await getJSON(base + q); break; } catch (e) { /* try next */ }
    }
    if (!d) return null;
    const m = String(d.init || '').match(/^(\d{4})(\d\d)(\d\d)(\d\d)$/);
    if (!m) return null;
    const init = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4]) / 1000;
    return (d.dataseries || []).map(p => ({
      t: init + (p.timepoint || 0) * 3600,
      seeing: p.seeing >= 1 && p.seeing <= 8 ? p.seeing : null,
      transparency: p.transparency >= 1 && p.transparency <= 8 ? p.transparency : null,
    }));
  }

  // Synthetic data for ?demo
  function demo(now) {
    let seed = 42;
    const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + (seed / 2147483648) * (b - a); };
    const start = now - now % 3600 - 86400;
    const f = { time: [], tz: 'Europe/London', off: 0, current: { temperature_2m: 4.2, dew_point_2m: 2.1, relative_humidity_2m: 86, wind_speed_10m: 7, visibility: 21000, cloud_cover: 40 } };
    for (const k of HOURLY) f[k] = [];
    for (let x = 0; x < 24 * 9; x++) {
      f.time.push(start + x * 3600);
      const base = 50 + 55 * Math.sin(x / 15) + 25 * Math.sin(x / 4.3);
      const clamp = v => Math.max(0, Math.min(100, v));
      const low = clamp(base + rnd(-12, 12)), mid = clamp(base * 0.7 + rnd(-10, 10)), high = clamp(30 + 40 * Math.sin(x / 9 + 2) + rnd(-10, 10));
      f.cloud_cover_low.push(low); f.cloud_cover_mid.push(mid); f.cloud_cover_high.push(high);
      f.cloud_cover.push(Math.min(100, Math.max(low, mid, high * 0.6)));
      const temp = 4 + 4 * Math.sin((x - 9) / 24 * 2 * Math.PI);
      f.temperature_2m.push(temp); f.dew_point_2m.push(temp - 0.8 - rnd(0, 3));
      f.relative_humidity_2m.push(85 + rnd(-8, 10));
      f.visibility.push(x % 37 < 3 ? 3000 : 20000);
      f.wind_speed_10m.push(8 + 10 * Math.max(0, Math.sin(x / 11)) + rnd(-3, 3));
      f.precipitation_probability.push(base > 85 ? 70 : 10);
    }
    const t0 = now - now % 10800, s = [];
    for (let i = 0; i < 24; i++) s.push({ t: t0 + i * 10800, seeing: Math.round(rnd(2, 6)), transparency: Math.round(rnd(2, 6)) });
    return { forecast: f, sevt: s };
  }

  /* ---------------- scoring ---------------- */
  const WIND_LIMIT = { mph: 20, kmh: 32, ms: 9, kn: 17 };
  const RATINGS = [[0.75, 'Excellent'], [0.55, 'Good'], [0.35, 'Fair'], [0.15, 'Poor'], [-1, 'Cloudy']];
  const rating = s => RATINGS.find(r => s >= r[0])[1];
  const FIRST_HOUR = 16, NCOLS = 16, NNIGHTS = 7, GOOD = 0.55;

  function interp(times, vals, t) {
    const n = times.length; if (!n) return null;
    let lo = 0, hi = n - 1;
    if (t <= times[0]) hi = 0; else if (t >= times[n - 1]) lo = n - 1;
    else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
    const a = vals[lo], b = vals[hi];
    if (a == null) return b; if (b == null || lo === hi) return a;
    return a + (b - a) * (t - times[lo]) / (times[hi] - times[lo]);
  }

  function scoreHour(f, i, t, loc, sevt, wind) {
    const mid = t + 1800, sun = sunAlt(mid, loc.lat, loc.lon);
    const h = { t, sun, level: darkness(sun), dark: sun < -18 ? 1 : sun < -12 ? 0.75 : sun < -6 ? 0.2 : 0 };
    const cloud = f.cloud_cover[i];
    if (cloud == null) { h.nodata = true; return h; }
    Object.assign(h, { cloud, low: f.cloud_cover_low[i], midc: f.cloud_cover_mid[i], high: f.cloud_cover_high[i],
      temp: f.temperature_2m[i], dew: f.dew_point_2m[i], vis: f.visibility[i], wind: f.wind_speed_10m[i],
      pp: f.precipitation_probability[i] });
    const clear = Math.pow(1 - Math.min(100, cloud) / 100, 1.5);
    const ms = moonState(mid), malt = moonAlt(mid, loc.lat, loc.lon);
    h.moonIllum = ms.illum; h.moonAlt = malt; h.moonUp = malt > 0;
    const moonPen = malt > 0 ? 0.6 * ms.illum * Math.min(1, (malt + 5) / 30) : 0;
    let extra = 1;
    if (h.temp != null && h.dew != null && h.temp - h.dew < 1.5) { h.dewRisk = true; extra *= 0.85; }
    if (h.vis != null && h.vis < 5000) { h.haze = true; extra *= 0.7; }
    if (h.wind != null && h.wind > (WIND_LIMIT[wind] || 20)) { h.windy = true; extra *= 0.8; }
    if (h.pp != null && h.pp >= 50) { h.rain = true; extra *= 0.5; }
    const s7 = sevt && sevt.find(r => Math.abs(r.t - mid) <= 5400);
    if (s7) { h.seeing = s7.seeing; if (s7.transparency) { h.transparency = s7.transparency; extra *= 1 - (s7.transparency - 1) * 0.04; } }
    h.score = h.dark * clear * (1 - moonPen) * extra;
    return h;
  }

  function week(data, loc, settings, now) {
    const f = data.forecast, off = f ? f.off : 0;
    const idx = new Map(); if (f) f.time.forEach((t, i) => idx.set(t, i));
    const lnow = now + off, today0 = lnow - (lnow % 86400 + 86400) % 86400;
    const evening0 = ((lnow % 86400 + 86400) % 86400 < (FIRST_HOUR + NCOLS - 24) * 3600) ? today0 - 86400 : today0;
    const wk = { now, off, nights: [], windows: [], hours: [] };
    for (let k = 0; k < NNIGHTS; k++) {
      const day0 = evening0 + k * 86400;
      const night = { t: day0 - off + 12 * 3600, moon: moonState(day0 - off + 86400).illum, cells: [] };
      for (let col = 0; col < NCOLS; col++) {
        const t = day0 + (FIRST_HOUR + col) * 3600 - off;
        let c;
        if (idx.has(t)) c = scoreHour(f, idx.get(t), t, loc, data.sevt, settings.wind);
        else { const sun = sunAlt(t + 1800, loc.lat, loc.lon); c = { t, sun, level: darkness(sun), nodata: true, dark: sun < -12 ? 1 : 0 }; }
        c.past = t + 3600 <= now;
        night.cells.push(c);
        if (!c.past && !c.nodata && c.dark > 0) wk.hours.push(c);
      }
      wk.nights.push(night);
    }
    let run = null, lastT = null;
    const close = () => {
      if (!run) return;
      const n = run.length, flags = {};
      let sc = 0, cl = 0, moon = 0;
      for (const h of run) {
        sc += h.score; cl += h.cloud; if (h.moonUp) moon = Math.max(moon, h.moonIllum);
        for (const k of ['dewRisk', 'haze', 'windy', 'rain']) if (h[k]) flags[k] = true;
      }
      wk.windows.push({ start: run[0].t, stop: run[n - 1].t + 3600, hours: n, score: sc / n, cloud: cl / n, moon, flags });
      run = null;
    };
    for (const h of wk.hours) {
      if (h.score >= GOOD) { if (run && h.t !== lastT + 3600) close(); (run = run || []).push(h); lastT = h.t; }
      else close();
    }
    close();
    wk.next = wk.windows[0] || null;
    const q = w => w.score * (0.85 + 0.15 * Math.min(1, w.hours / 4));
    wk.ranked = [...wk.windows].sort((a, b) => (q(b) - q(a)) || (a.start - b.start));
    if (!wk.ranked.length) {
      wk.ranked = wk.hours.filter(h => h.score >= 0.15).sort((a, b) => b.score - a.score).slice(0, 5).map(h => ({
        start: h.t, stop: h.t + 3600, hours: 1, score: h.score, cloud: h.cloud, moon: h.moonUp ? h.moonIllum : 0, single: true,
        flags: { dewRisk: h.dewRisk, haze: h.haze, windy: h.windy, rain: h.rain },
      }));
    }
    wk.moon = moonState(now);
    wk.newMoon = nextPhase(now, 0);
    wk.fullMoon = nextPhase(now, 180);
    return wk;
  }

  // Tonight: 15-minute slots for the next `hours`, verdict and clear window
  function tonight(data, loc, settings, now) {
    const f = data.forecast, SLOT = 900, start = now - now % SLOT;
    const m = { now, start, slots: [], moon: moonState(now), ...moonEvents(now, loc.lat, loc.lon, 48) };
    for (let k = 0; k < 36 * 4; k++) {
      const t = start + k * SLOT, s = { t };
      if (f) {
        s.cloud = interp(f.time, f.cloud_cover, t) ?? 0;
        s.low = interp(f.time, f.cloud_cover_low, t) ?? 0;
        s.mid = interp(f.time, f.cloud_cover_mid, t) ?? 0;
        s.high = interp(f.time, f.cloud_cover_high, t) ?? 0;
        s.temp = interp(f.time, f.temperature_2m, t);
        s.dew = interp(f.time, f.dew_point_2m, t);
      } else Object.assign(s, { cloud: 0, low: 0, mid: 0, high: 0 });
      s.sun = sunAlt(t, loc.lat, loc.lon); s.dark = darkness(s.sun);
      s.moonUp = moonAlt(t, loc.lat, loc.lon) > 0; s.moonIllum = moonState(t).illum;
      m.slots.push(s);
    }
    m.level = -18; m.nightLabel = 'Dark';
    m.nb = nightBounds(now, loc.lat, loc.lon, -18);
    if (!m.nb) { m.nb = nightBounds(now, loc.lat, loc.lon, -12); m.level = -12; m.nightLabel = 'Nautical dark'; }
    m.night = m.nb ? m.slots.filter(s => (m.nb.start == null || s.t >= m.nb.start - SLOT) && (m.nb.end == null || s.t < m.nb.end) && s.sun < m.level) : [];
    const sc = s => Math.max(0, (1 - s.cloud / 100) * (1 - (s.moonUp ? 0.55 * s.moonIllum : 0)));
    if (m.night.length && f) {
      const avg = m.night.reduce((a, s) => a + sc(s), 0) / m.night.length;
      m.verdict = avg >= 0.85 ? 'Excellent' : avg >= 0.65 ? 'Good' : avg >= 0.40 ? 'Fair' : 'Poor';
      m.avgCloud = m.night.reduce((a, s) => a + s.cloud, 0) / m.night.length;
      let best = null, cur = null;
      m.night.forEach((s, i) => {
        if (s.cloud <= settings.clear) { cur = cur ? [cur[0], i] : [i, i]; if (!best || cur[1] - cur[0] > best[1] - best[0]) best = cur; }
        else cur = null;
      });
      if (best) m.best = [m.night[best[0]].t, m.night[best[1]].t + SLOT];
    } else m.verdict = f ? 'No dark sky' : 'No data';
    return m;
  }

  return { getText: u => getText(u), sunAlt, moonAlt, moonState, darkness, moonEvents, nightBounds, nextPhase, geocode, forecast, sevenTimer,
    demo, week, tonight, rating, setGetText, FIRST_HOUR, NCOLS };
})();
