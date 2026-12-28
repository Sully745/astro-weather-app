/* Astro Weather app: screens, locations, reminders, themes and updates. */
'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DEMO = /[?&]demo/.test(location.search) || location.hash === '#demo';
const STALE = 30 * 60;
const IS_APP = !!window.AstroNative;

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('aw.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('aw.' + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } },
};
let places = store.get('places', []);
let cur = store.get('cur', 0);
const settings = Object.assign({ wind: 'mph', clear: 25, red: false, theme: 'midnight', repo: 'Sully745/astro-weather-app' }, store.get('settings', {}));
const cam = Object.assign({ name: 'Canon EOS 2000D / Rebel T7', focal: 18, aperture: 3.5, exposure: '', target: 'milkyway', sky: 'rural', when: 'next', tripod: true, tracker: false, is: false, object: null }, store.get('cam', {}));
let reminders = store.get('reminders', []);
let tab = store.get('tab', 'week');
let busy = false, lastErr = null, lastWeek = null, skyTime = null;
if (DEMO && !places.length) places = [{ name: 'Kielder Observatory', label: 'Kielder, England', lat: 55.23, lon: -2.62 }];
const place = () => places[cur] || places[0] || null;
const key = p => p.lat.toFixed(3) + ',' + p.lon.toFixed(3);
const dataFor = p => store.get('data.' + key(p), null);
const nowS = () => Math.floor(Date.now() / 1000);

/* ---------- native bridge (Android app) ---------- */
if (IS_APP) {
  const pending = {}; let seq = 0;
  window.__nativeDone = (id, ok, b64) => {
    const p = pending[id]; delete pending[id]; if (!p) return;
    let text = '';
    try { text = b64 ? new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0))) : ''; } catch (e) { /* bad data */ }
    ok ? p.res(text) : p.rej(new Error(text || 'Network error'));
  };
  Engine.setGetText(url => new Promise((res, rej) => {
    const id = ++seq; pending[id] = { res, rej };
    window.AstroNative.get(id, url);
    setTimeout(() => { if (pending[id]) { delete pending[id]; rej(new Error('Timed out')); } }, 45000);
  }));
}
const native = (fn, ...a) => { try { return IS_APP && typeof window.AstroNative[fn] === 'function' ? window.AstroNative[fn](...a) : null; } catch (e) { return null; } };

/* ---------- time in the site's time zone ---------- */
let TZ;
const fmtCache = {};
const fmt = (t, o) => {
  const k = JSON.stringify(o) + TZ;
  if (!fmtCache[k]) { try { fmtCache[k] = new Intl.DateTimeFormat('en-GB', { ...o, timeZone: TZ }); } catch (e) { fmtCache[k] = new Intl.DateTimeFormat('en-GB', o); } }
  return fmtCache[k].format(new Date(t * 1000));
};
const hm = t => fmt(t, { hour: '2-digit', minute: '2-digit', hour12: false });
const hour = t => +fmt(t, { hour: '2-digit', hour12: false }) % 24;
const day = t => fmt(t, { weekday: 'short', day: 'numeric' });
const dayMon = t => fmt(t, { weekday: 'short', day: 'numeric', month: 'short' });
const siteOff = () => { const d = place() && dataFor(place()); return d?.forecast?.off ?? -new Date().getTimezoneOffset() * 60; };
const dayNum = t => Math.floor((t + siteOff()) / 86400);
const nightOf = t => hour(t) < 12 ? day(t - 86400) : day(t);
const pct = v => Math.round(v) + '%';
const toInput = t => new Date((t + siteOff()) * 1000).toISOString().slice(0, 16);
const fromInput = v => Math.floor(Date.parse(v + ':00Z') / 1000) - siteOff();
const RCLASS = { Excellent: 's4', Good: 's3', Fair: 's2', Poor: 's1', Cloudy: 's0' };

function moonSVG(elong, size, south) {
  const r = size / 2 - 2, c = size / 2, k = Math.cos(elong * Math.PI / 180), rx = Math.abs(k) * r;
  const d = elong < 180
    ? `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${rx} ${r} 0 0 ${elong < 90 ? 0 : 1} ${c} ${c - r}Z`
    : `M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}A${rx} ${r} 0 0 ${elong > 270 ? 1 : 0} ${c} ${c - r}Z`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"${south ? ' style="transform:scaleX(-1)"' : ''}>`
    + `<circle cx="${c}" cy="${c}" r="${r}" fill="var(--r0)" stroke="var(--line)" stroke-width="1.5"/><path d="${d}" fill="var(--ink)"/></svg>`;
}

/* ---------- theme ---------- */
const THEMES = [['midnight', 'Midnight', '#070b16', '#8ad8ff', '#16204a'], ['nebula', 'Nebula', '#0d0716', '#e39bff', '#26174a'],
  ['aurora', 'Aurora', '#04110f', '#5ef2c2', '#123230'], ['ember', 'Ember', '#120a06', '#ffb36b', '#321e12'],
  ['graphite', 'Graphite', '#0e0e10', '#ffffff', '#232327'], ['daylight', 'Daylight', '#f4f6fb', '#1f5fd1', '#e7edfa']];
function applyTheme() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.toggleAttribute('data-red', !!settings.red);
  const bg = settings.red ? '#000000' : (THEMES.find(t => t[0] === settings.theme) || THEMES[0])[2];
  document.querySelector('meta[name=theme-color]').content = bg;
  native('setBarColor', bg);
}

/* ---------- rendering ---------- */
function setStatus() {
  const p = place(), d = p && dataFor(p);
  $('placeName').textContent = p ? p.name : 'Choose a location';
  let s = !p ? 'Tap here to set your location' : busy ? 'Updating…' : d && d.fetchedAt ? 'Updated ' + hm(d.fetchedAt) : 'No forecast yet';
  if (!busy && lastErr) s = (d && d.fetchedAt ? 'Offline · last ' + hm(d.fetchedAt) : 'Couldn\u2019t download') + ' — tap ↻';
  $('status').textContent = s;
  $('refreshBtn').classList.toggle('spin', busy);
}
const dataNow = () => { const d = place() && dataFor(place()); return { forecast: d?.forecast || null, sevt: d?.sevt || null }; };

function render() {
  applyTheme();
  const p = place(), d = p && dataFor(p);
  TZ = d?.forecast?.tz || undefined;
  setStatus();
  for (const b of document.querySelectorAll('nav.bottom button')) b.setAttribute('aria-selected', b.dataset.tab === tab);
  for (const id of ['week', 'tonight', 'sky', 'mapTab', 'camera']) $(id).hidden = id !== tab;
  if (!p) {
    tab = 'week'; $('week').hidden = false;
    for (const id of ['grid', 'legend', 'list', 'moonline']) $(id).innerHTML = '';
    $('hero').innerHTML = '<div class="k">WELCOME</div><div class="w">Where do you observe from?</div><div class="d">Tap the name at the top to use your phone\u2019s location or search for a dark site.</div>';
    return;
  }
  const data = dataNow(), now = nowS();
  try {
    lastWeek = Engine.week(data, p, settings, now);
    if (tab === 'week') renderWeek(lastWeek, data, p);
    else if (tab === 'tonight') renderTonight(Engine.tonight(data, p, settings, now), data, p);
    else if (tab === 'sky') renderSky(p);
    else if (tab === 'mapTab') renderMap(p);
    else if (tab === 'camera') renderCamera(p);
  } catch (e) {
    console.error(e);
    $('hero').innerHTML = '<div class="k">PROBLEM</div><div class="w">Couldn\u2019t show this screen</div><div class="d">' + esc(e.message) + '</div>';
  }
}

const flagText = f => [f.rain && 'showers', f.haze && 'mist/fog', f.dewRisk && 'dew', f.windy && 'windy'].filter(Boolean).join(', ');
const winText = w => `${nightOf(w.start)}${hour(w.start) < 12 ? ' night' : ''} · ${hm(w.start)}–${hm(w.stop)}`;
const winRemind = w => ({ at: w.start, title: `Clear window: ${winText(w)}`, body: `${place().name} · ${Engine.rating(w.score)} · cloud ${pct(w.cloud)}${flagText(w.flags) ? ' · ' + flagText(w.flags) : ''}` });

/* ----- Week ----- */
function renderWeek(wk, data, p) {
  let h;
  if (!data.forecast) {
    h = lastErr ? `<div class="k">COULDN\u2019T GET THE FORECAST</div><div class="w">No connection</div><div class="d">${esc(lastErr)} · tap ↻ to try again</div>`
      : '<div class="k">LOADING</div><div class="w">Getting the forecast…</div>';
  } else if (wk.next) {
    const w = wk.next, nowGood = w.start <= wk.now;
    const chips = [`${w.hours} h`, Engine.rating(w.score), 'cloud ' + pct(w.cloud), w.moon > 0.02 ? 'moon ' + pct(w.moon * 100) + ' lit' : 'moon down'];
    const fl = flagText(w.flags); if (fl) chips.push(fl);
    h = `<div class="k">${nowGood ? 'GOOD RIGHT NOW' : 'NEXT GOOD WINDOW'}</div><div class="w">${esc(winText(w))}</div>`
      + chips.map(c => `<span class="chip">${esc(c)}</span>`).join('')
      + (nowGood ? '' : `<div style="margin-top:12px"><button class="btn sm" data-remind-win="next">🔔 Remind me</button></div>`);
  } else {
    const b = wk.ranked[0];
    h = `<div class="k">NEXT 7 NIGHTS</div><div class="w">No good windows forecast</div><div class="d">${b ? 'Best chance: ' + esc(winText(b)) + ' (' + Engine.rating(b.score) + ')' : 'Cloudy for every dark hour.'}</div>`;
  }
  $('hero').innerHTML = h;
  let g = '<div></div>';
  for (let c = 0; c < Engine.NCOLS; c++) { const hr = (Engine.FIRST_HOUR + c) % 24; g += `<div class="hl">${hr % 2 ? '' : String(hr).padStart(2, '0')}</div>`; }
  wk.nights.forEach((n, k) => {
    g += `<div class="rl">${k === 0 ? 'Tonight' : esc(day(n.t))}<span>moon ${pct(n.moon * 100)}</span></div>`;
    n.cells.forEach((c, j) => {
      const isNow = c.t <= wk.now && wk.now < c.t + 3600;
      let cls = 'c';
      if (c.dark === 0) cls += ' day';
      else if (c.past && !isNow) cls += ' past';
      else if (c.nodata) cls += ' nd';
      else cls += ' ' + RCLASS[Engine.rating(c.score)];
      if (isNow) cls += ' now';
      const mark = (!c.nodata && c.dark > 0 && !c.past) ? (c.rain ? 'r' : c.haze ? 'f' : '') : '';
      g += `<button class="${cls}" data-k="${k}" data-j="${j}" aria-label="${esc((k === 0 ? 'Tonight' : day(n.t)) + ' ' + hm(c.t) + (c.score != null ? ', ' + Engine.rating(c.score) : ''))}">${mark ? '<i>' + mark + '</i>' : ''}</button>`;
    });
  });
  $('grid').innerHTML = g;
  $('grid').onclick = e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    showHour(wk.nights[+b.dataset.k].cells[+b.dataset.j], +b.dataset.k === 0 ? 'Tonight' : day(wk.nights[+b.dataset.k].t));
  };
  $('legend').innerHTML = ['Excellent', 'Good', 'Fair', 'Poor', 'Cloudy'].map(r => `<span><b class="${RCLASS[r]}"></b>${r}</span>`).join('') + '<span>r = showers · f = fog</span>';
  $('listTitle').textContent = wk.ranked[0]?.single ? 'Best single hours' : 'Best windows';
  $('list').innerHTML = wk.ranked.length ? wk.ranked.slice(0, 5).map((w, i) => {
    const fl = flagText(w.flags);
    return `<div class="win"><div class="n">${i + 1}</div><div class="t">${esc(winText(w))}</div><div class="r">${Engine.rating(w.score)}</div>`
      + `<div class="m">${w.hours} h · cloud ${pct(w.cloud)} · moon ${w.moon > 0.02 ? pct(w.moon * 100) : 'down'}${fl ? ' · ' + fl : ''}</div>`
      + `<div class="a">${w.start > wk.now ? `<button class="btn sm" data-remind-win="${i}">🔔 Remind me</button>` : ''}<button class="btn sm" data-sky-at="${w.start + Math.min(2, w.hours - 1) * 3600}">What's up then</button></div></div>`;
  }).join('') : `<div class="small">${data.forecast ? 'Nothing clear enough this week.' : '—'}</div>`;
  const m = wk.moon;
  $('moonline').innerHTML = moonSVG(m.elong, 52, p.lat < 0)
    + `<div><b>${esc(m.name)}, ${pct(m.illum * 100)}</b><div class="small">${wk.newMoon ? 'New moon ' + dayMon(wk.newMoon) : ''}${wk.fullMoon ? ' · full moon ' + dayMon(wk.fullMoon) : ''}</div></div>`;
  $('week').onclick = e => {
    const r = e.target.closest('[data-remind-win]');
    if (r) { const w = r.dataset.remindWin === 'next' ? wk.next : wk.ranked[+r.dataset.remindWin]; if (w) remindSheet(winRemind(w)); }
    const s = e.target.closest('[data-sky-at]');
    if (s) { skyTime = +s.dataset.skyAt; go('sky'); }
  };
}

const unitLabel = () => ({ mph: 'mph', kmh: 'km/h', ms: 'm/s', kn: 'kn' })[settings.wind];
function showHour(c, nightLabel) {
  const rows = [['Sky', c.dark === 0 ? 'Daylight or bright twilight' : ['Day', 'Civil twilight', 'Nautical twilight', 'Astronomical dark'][c.level]]];
  if (c.nodata) rows.push(['Forecast', 'Not available for this hour']);
  else {
    rows.push(['Rating', `${Engine.rating(c.score)} (${Math.round(c.score * 100)}/100)`]);
    rows.push(['Cloud', `${pct(c.cloud)} · low ${pct(c.low ?? 0)} · mid ${pct(c.midc ?? 0)} · high ${pct(c.high ?? 0)}`]);
    rows.push(['Moon', c.moonUp ? `${pct(c.moonIllum * 100)} lit, ${Math.round(c.moonAlt)}° up` : 'Below the horizon']);
    if (c.temp != null) rows.push(['Temperature', `${Math.round(c.temp)}°C · dew point ${Math.round(c.dew)}°C${c.dewRisk ? ' — dew risk' : ''}`]);
    if (c.wind != null) rows.push(['Wind', `${Math.round(c.wind)} ${unitLabel()}${c.windy ? ' — windy' : ''}`]);
    if (c.vis != null) rows.push(['Visibility', `${Math.round(c.vis / 1000)} km${c.haze ? ' — mist/fog' : ''}`]);
    if (c.pp != null) rows.push(['Showers', `${Math.round(c.pp)}% chance`]);
    if (c.seeing || c.transparency) rows.push(['7Timer', `seeing ${c.seeing ? 9 - c.seeing : '–'}/8 · transparency ${c.transparency ? 9 - c.transparency : '–'}/8 (higher = better)`]);
  }
  openSheet(`<h3>${esc(nightLabel)} · ${hm(c.t)}–${hm(c.t + 3600)}</h3><div class="kv">${rows.map(r => `<span>${r[0]}</span><b>${esc(r[1])}</b>`).join('')}</div>`
    + `<div class="row" style="margin-top:16px">${c.t > nowS() ? '<button class="btn" id="hrRemind">🔔 Remind me</button>' : ''}<button class="btn" id="hrSky">What's up then</button><button class="btn" data-close>Close</button></div>`);
  $('hrRemind')?.addEventListener('click', () => remindSheet({ at: c.t, title: `Stargazing: ${nightLabel} ${hm(c.t)}`, body: `${place().name} · ${c.score != null ? Engine.rating(c.score) : ''}${c.cloud != null ? ' · cloud ' + pct(c.cloud) : ''}` }));
  $('hrSky').onclick = () => { closeSheet(); skyTime = c.t + 1800; go('sky'); };
}

/* ----- Tonight ----- */
function renderTonight(m, data, p) {
  const nb = m.nb;
  const darkTxt = nb ? `${m.nightLabel} ${nb.start ? hm(nb.start) : 'now'} → ${nb.end ? hm(nb.end) : '…'}` : 'No real darkness tonight';
  const best = m.best ? `Clear window ${hm(m.best[0])} → ${hm(m.best[1])}` : m.night.length && data.forecast ? `No spell under ${settings.clear}% cloud` : '';
  $('verdict').innerHTML = `<div><div class="small">${nb && nb.start ? 'Tonight' : 'Now'}</div><div class="v">${esc(m.verdict)}</div></div>`
    + `<div class="x"><b>${esc(darkTxt)}</b><br>${esc(best)}${m.avgCloud != null ? '<br>Avg cloud ' + pct(m.avgCloud) + ' · moon ' + pct(m.moon.illum * 100) + ' lit' : ''}</div>`;
  const n = 64, S = m.slots.slice(0, n);
  const lev = v => v < 8 ? 'transparent' : v < 35 ? 'var(--r1)' : v < 65 ? 'var(--r2)' : 'var(--r3)';
  const skyC = ['transparent', 'var(--r1)', 'var(--r2)', 'var(--r4)'];
  const strip = (label, fn) => `<div class="srow"><span>${label}</span><div class="strip">${S.map(s => `<div style="background:${fn(s)}"></div>`).join('')}</div></div>`;
  let ax = '';
  S.forEach((s, i) => { if ((s.t + siteOff()) % 7200 === 0) ax += `<span style="left:${(i / n * 100).toFixed(2)}%">${hm(s.t)}</span>`; });
  $('chart').innerHTML = `<div class="srow"><span>100%<br><br><br><br><br><br>0%</span><div class="bars">${S.map(s => `<div style="height:${Math.min(100, s.cloud).toFixed(1)}%"></div>`).join('')}</div></div>`
    + strip('High', s => lev(s.high)) + strip('Mid', s => lev(s.mid)) + strip('Low', s => lev(s.low))
    + strip('Dark', s => skyC[s.dark]) + strip('Moon', s => s.moonUp ? (s.moonIllum > 0.5 ? 'var(--ink)' : 'var(--dim)') : 'transparent')
    + `<div class="axis">${ax}</div><div class="small">Bars: total cloud. Layer rows: brighter = more cloud. Dark: brighter = darker sky. Moon: shown when above the horizon.</div>`;
  const ev = t => t ? hm(t) + (dayNum(t) !== dayNum(m.now) ? ' tmrw' : '') : '—';
  $('moonCard').innerHTML = `<h3>Moon</h3><div style="display:flex;gap:14px;align-items:center">${moonSVG(m.moon.elong, 84, p.lat < 0)}`
    + `<div><b>${esc(m.moon.name)}</b><div class="small">${pct(m.moon.illum * 100)} lit · age ${m.moon.age.toFixed(1)} days<br>Rises ${ev(m.rise)} · sets ${ev(m.set)}</div></div></div>`;
  const sevt = data.sevt;
  let sky = '<h3>Sky clarity</h3>';
  if (sevt && sevt.length) {
    let rows = m.night.length ? sevt.filter(r => r.t >= m.night[0].t - 5400 && r.t <= m.night[m.night.length - 1].t + 5400) : [];
    if (!rows.length) rows = sevt.filter(r => r.t >= m.now - 5400);
    const dots = v => `<span class="dots">${[...Array(8)].map((_, i) => `<b class="${v && i < 9 - v ? 'f' : ''}"></b>`).join('')}</span>`;
    sky += '<div class="srt small"><span></span><span>Seeing</span><span>Transparency</span></div>'
      + rows.slice(0, 5).map(r => `<div class="srt"><b>${hm(r.t)}</b>${dots(r.seeing)}${dots(r.transparency)}</div>`).join('')
      + '<div class="small" style="margin-top:6px">7Timer, 3-hourly. More dots = better.</div>';
  } else sky += '<div class="small">Seeing and transparency aren\u2019t available right now (7Timer didn\u2019t answer). They\u2019ll come back on a later refresh.</div>';
  $('skyCard').innerHTML = sky;
  const cu = data.forecast?.current || {};
  const spreads = (m.night.length ? m.night : S.slice(0, 16)).filter(s => s.temp != null && s.dew != null).map(s => s.temp - s.dew);
  const dew = spreads.length && Math.min(...spreads) < 2.5;
  const f0 = (v, u) => v == null ? '—' : Math.round(v) + u;
  $('tiles').innerHTML = [['Temp', f0(cu.temperature_2m, '°C')], [dew ? 'Dew risk' : 'Dew point', f0(cu.dew_point_2m, '°C'), dew],
    ['Humidity', f0(cu.relative_humidity_2m, '%')], ['Wind', f0(cu.wind_speed_10m, ' ' + unitLabel())],
    ['Visibility', cu.visibility == null ? '—' : f0(cu.visibility / 1000, ' km')]]
    .map(t => `<div class="tile${t[2] ? ' warn' : ''}"><span>${t[0]}</span><b>${esc(t[1])}</b></div>`).join('');
}

/* ----- Sky ----- */
function defaultSkyTime(p) {
  const now = nowS();
  if (Engine.sunAlt(now, p.lat, p.lon) < -12) return now;
  const nb = Engine.nightBounds(now, p.lat, p.lon, -12);
  const t22 = now - ((now + siteOff()) % 86400 + 86400) % 86400 + 22 * 3600;
  return Math.max(nb && nb.start ? nb.start + 1800 : t22, t22 > now ? t22 : now);
}
const curCam = () => Camera.find(cam.name) || Camera.ALL[0];
function renderSky(p) {
  const t = skyTime || defaultSkyTime(p);
  const wk = lastWeek, chips = [['now', 'Now', nowS()], ['tonight', 'Tonight', defaultSkyTime(p)]];
  if (wk && wk.next) chips.push(['next', 'Next good window', wk.next.start + 1800]);
  $('timeChips').innerHTML = chips.map(c => `<button data-t="${c[2]}" class="${Math.abs(c[2] - t) < 600 ? 'on' : ''}">${c[1]}</button>`).join('')
    + `<input type="datetime-local" id="skyAt" value="${toInput(t)}" aria-label="Choose date and time">`;
  $('timeChips').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) { skyTime = +b.dataset.t; render(); } };
  $('skyAt').onchange = e => { if (e.target.value) { skyTime = fromInput(e.target.value); render(); } };
  const up = Sky.whatsUp(t, p);
  const sunTxt = up.sunAlt > -6 ? 'The sun is up or it\u2019s still twilight then, so only the Moon and bright planets will show.' : up.sunAlt > -12 ? 'Nautical twilight: bright stars and planets only.' : up.sunAlt > -18 ? 'Nearly dark.' : 'Fully dark.';
  $('skyWhen').textContent = `${dayMon(t)} at ${hm(t)} · ${sunTxt}`;
  const labels = up.planets.map(x => ({ alt: x.alt, az: x.az, label: x.o.name, color: 'var(--acc)' }));
  if (up.moon.alt > 0) labels.push({ alt: up.moon.alt, az: up.moon.az, label: 'Moon', color: 'var(--star)', r: 7 });
  if (up.gc) labels.push({ alt: up.gc.alt, az: up.gc.az, label: 'Milky Way core', color: 'var(--warn)' });
  $('skyChart').innerHTML = Sky.chartSVG(t, p, { labels, highlight: cam.highlight });
  const where = x => `${Sky.compass(x.az)}, ${Math.round(x.alt)}° up`;
  const objBtn = (x, ic, extra = '') => `<button class="obj" data-obj="${esc(x.o.id)}"><span class="ic">${ic}</span><span><b>${esc(x.o.name)}${extra}</b><span class="small">${esc(where(x))}${x.mag != null && x.o.kind === 'planet' ? ' · mag ' + x.mag.toFixed(1) : ''}</span></span><span class="go">›</span></button>`;
  const c = curCam();
  let h = '';
  const moonLine = up.moon.alt > 0 ? `<div class="small" style="margin-top:10px">The Moon is up (${Sky.compass(up.moon.az)}, ${Math.round(up.moon.alt)}°, ${pct(Engine.moonState(t).illum * 100)} lit), which washes out faint objects.</div>` : '';
  h += moonLine;
  h += `<h2>Planets</h2><div class="list">${up.planets.length ? up.planets.map(x => objBtn(x, '●')).join('') : '<div class="small">No planets above the horizon then.</div>'}</div>`;
  if (up.gc) h += `<h2>Milky Way core</h2><div class="list">${objBtn(up.gc, '✦')}</div>`;
  h += `<h2>Constellations to shoot</h2><div class="small" style="margin-bottom:8px">Shown as they look from the ground. Lens sizes are for your ${esc(c.name)} (change it in Camera).</div><div class="list">`
    + (up.cons.length ? up.cons.slice(0, 14).map(x => {
      const lens = Sky.lensFor(x.o.size, c.w, c.h);
      return `<button class="concard" data-obj="${esc(x.o.id)}">${Sky.conSVG(x.o, t, p, 110)}<span><b>${esc(x.o.name)}</b>${x.o.zodiac ? '<span class="badge">Zodiac</span>' : ''}`
        + `<span class="small" style="display:block">Face ${Sky.compassWords(x.az)}, ${Sky.altWords(x.alt)} (${Math.round(x.alt)}°). About ${Math.round(x.o.size)}° across: use ${lens} mm or wider.</span></span></button>`;
    }).join('') : '<div class="small">No major constellations well placed then.</div>') + '</div>';
  h += `<h2>Bright stars</h2><div class="list">${up.stars.slice(0, 10).map(x => objBtn(x, '★')).join('') || '<div class="small">None high enough.</div>'}</div>`;
  h += `<h2>Deep sky (galaxies, clusters, nebulae)</h2><div class="small" style="margin-bottom:8px">Brightest Messier objects above 20°. A telephoto lens and stacking bring these out.</div><div class="list">${up.dso.slice(0, 12).map(x => objBtn(x, 'M')).join('') || '<div class="small">None well placed.</div>'}</div>`;
  $('skyLists').innerHTML = h;
  $('sky').onclick = e => { const b = e.target.closest('[data-obj]'); if (b) showObject(Sky.byId(b.dataset.obj)); };
}

$('skySearch').onsubmit = e => {
  e.preventDefault();
  const q = $('skyQ').value, res = Sky.search(q);
  $('skyResults').innerHTML = res.length ? res.slice(0, 8).map(o => `<button class="obj" data-obj="${esc(o.id)}"><span class="ic">${{ planet: '●', moon: '◐', con: '✶', star: '★', dso: 'M', gc: '✦' }[o.kind]}</span><span><b>${esc(o.name)}</b><span class="small">${esc(o.sub)}</span></span><span class="go">›</span></button>`).join('')
    : `<div class="small">Nothing found for \u201c${esc(q)}\u201d. Try a planet, a constellation (Orion), a star (Vega) or a Messier number (M42).</div>`;
};
$('skyResults').onclick = e => { const b = e.target.closest('[data-obj]'); if (b) showObject(Sky.byId(b.dataset.obj)); };

function showObject(o) {
  const p = place(); if (!o || !p) return;
  const now = nowS(), data = dataNow(), h = Sky.horiz(o, now, p);
  const bt = Sky.bestTimes(o, p, { forecast: data.forecast, nights: 14 }, now);
  const c = curCam();
  const cloudTxt = b => b.forecast ? ` · cloud ${pct(b.cloud)}` : ' · beyond the forecast';
  const tips = [];
  if (o.kind === 'con' || o.kind === 'gc') tips.push(`About ${Math.round(o.size)}° across: a ${Sky.lensFor(o.size, c.w, c.h)} mm lens or wider fits it on your ${c.name}.`);
  if (o.kind === 'dso') tips.push('Faint: use a telephoto (100–300 mm), a tracker if you have one, and stack many frames. Avoid moonlit nights.');
  if (o.kind === 'planet') tips.push('Planets are tiny: use your longest lens and short exposures (1/60–1/250 s), and stack a video or burst.');
  if (o.kind === 'moon') tips.push('The Moon is bright: daylight-style settings, around f/8, 1/125 s, ISO 200.');
  if (o.kind === 'star') tips.push('Great for focusing: zoom live view on it and turn the focus ring until it\u2019s smallest.');
  const card = (b, i) => `<div class="win"><div class="n">${i + 1}</div><div class="t">${esc(dayMon(b.t))} · ${hm(b.t)}</div><div class="r">${Math.round(b.score * 100)}</div>`
    + `<div class="m">Face ${Sky.compassWords(b.az)}, ${Math.round(b.alt)}° up${cloudTxt(b)}${b.moonSep != null ? ` · moon ${Math.round(b.moonSep)}° away` : ' · no moon'}</div>`
    + `<div class="a">${b.t > now ? `<button class="btn sm" data-rem="${i}">🔔 Remind me</button>` : ''}<button class="btn sm" data-cam="${i}">Camera settings</button></div></div>`;
  const picks = [...bt.top, ...bt.later];
  const top = (bt.top.length ? '<div class="small" style="margin-bottom:6px">This week, using the cloud forecast:</div><div class="list">' + bt.top.map((b, i) => card(b, i)).join('') + '</div>' : '')
    + (bt.later.length ? '<div class="small" style="margin:12px 0 6px">Later (moon and darkness only, no cloud forecast yet):</div><div class="list">' + bt.later.map((b, i) => card(b, bt.top.length + i)).join('') + '</div>' : '');
  const maxS = Math.max(0.01, ...bt.nights.map(b => b.score));
  const bars = bt.nights.map(b => `<div class="nb"><span>${esc(day(b.t))}</span><span class="bar"><i style="width:${(b.score / maxS * 100).toFixed(0)}%"></i></span><span class="small">${hm(b.t)} ${b.forecast ? '' : '·'}</span></div>`).join('');
  openSheet(`<h3>${esc(o.name)}</h3><div class="small">${esc(o.sub)}</div>`
    + `<p>${h.alt > 0 ? `Right now: ${Sky.compassWords(h.az)}, ${Math.round(h.alt)}° up.` : 'Below the horizon right now.'}${o.kind === 'planet' && h.mag != null ? ` Brightness ${h.mag.toFixed(1)}.` : ''}</p>`
    + (o.kind === 'con' ? `<div style="display:flex;justify-content:center">${Sky.conSVG(o, picks[0] ? picks[0].t : now, p, 180)}</div>` : '')
    + `<h3 style="margin-top:14px">Best times</h3>${picks.length ? top : '<p class="small">Not well placed from here in the next two weeks (too low, or only up in daylight).</p>'}`
    + (bt.nights.length ? `<h3 style="margin-top:16px">Next ${bt.nights.length} nights</h3><div class="small">Longer bar = better (height, darkness, moon${data.forecast ? ', and forecast cloud for the first week' : ''}). · = beyond the forecast.</div><div class="nightbars">${bars}</div>` : '')
    + (tips.length ? `<h3 style="margin-top:16px">Tips</h3><ul>${tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '')
    + '<div class="row"><button class="btn" data-close>Close</button></div>');
  $('panel').onclick = e => {
    const r = e.target.closest('[data-rem]');
    if (r) { const b = picks[+r.dataset.rem]; remindSheet({ at: b.t, title: `${o.name}: best time ${hm(b.t)}`, body: `Face ${Sky.compassWords(b.az)}, ${Math.round(b.alt)}° up · ${place().name}` }); }
    const cm = e.target.closest('[data-cam]');
    if (cm) {
      const b = picks[+cm.dataset.cam];
      cam.object = { name: o.name, dec: Sky.position(o, b.t).dec, t: b.t };
      cam.target = { planet: 'planets', moon: 'moon', dso: 'deepsky', gc: 'milkyway', con: 'stars', star: 'stars' }[o.kind];
      cam.when = 'object';
      store.set('cam', cam); closeSheet(); go('camera');
    }
  };
}

/* ----- Map ----- */
let mapReady = false;
function renderMap(p) {
  requestAnimationFrame(() => {
    MapView.init($('map'), p);
    if (!mapReady) {
      mapReady = true;
      $('tgLights').onchange = e => MapView.setLights(e.target.checked);
      $('tgSites').onchange = e => MapView.setSites(e.target.checked);
      $('tgClouds').onchange = e => { if (e.target.checked) loadClouds(); else MapView.clearClouds(); $('cloudSlider').hidden = !e.target.checked; };
      $('cloudHour').oninput = () => drawCloudHour();
      $('cloudLoad').onclick = () => loadClouds(true);
      $('darkBtn').onclick = findDark;
      if ($('tgClouds').checked) loadClouds();
    }
    MapView.invalidate();
  });
}
async function loadClouds() {
  $('cloudInfo').textContent = 'Loading…';
  try {
    await MapView.loadClouds();
    const i = MapView.hourIndex(nowS());
    const max = MapView.grid.time.length - 1;
    $('cloudHour').max = String(Math.min(47, max - Math.max(0, i)));
    $('cloudHour').value = '0';
    drawCloudHour();
  } catch (e) { $('cloudInfo').textContent = 'Couldn\u2019t load clouds: ' + e.message; }
}
function drawCloudHour() {
  const g = MapView.grid; if (!g) return;
  const base = Math.max(0, MapView.hourIndex(nowS())), h = Math.min(g.time.length - 1, base + +$('cloudHour').value);
  MapView.drawClouds(h, settings.clear);
  const t = g.time[h], p = place(), sun = Engine.sunAlt(t + 1800, p.lat, p.lon);
  const avg = g.cloud[h].reduce((a, b) => a + b, 0) / g.cloud[h].length;
  $('cloudWhen').textContent = `Cloud: ${dayMon(t)} ${hm(t)}`;
  $('cloudInfo').textContent = `${sun < -18 ? 'dark' : sun < -6 ? 'twilight' : 'daylight'} · area average ${pct(avg)}`;
}
async function findDark() {
  const p = place(), out = $('darkOut'), btn = $('darkBtn');
  btn.disabled = true;
  const status = s => { out.innerHTML = `<div class="small">${esc(s)}</div>`; };
  try {
    if (!$('tgSites').checked) { $('tgSites').checked = true; MapView.setSites(true); }
    const r = await MapView.findDarker(p, +$('darkRadius').value, status);
    let h = '';
    if (r.picks.length) {
      h += r.picks.map((s, i) => `<div class="win"><div class="n">${i + 1}</div><div class="t">${Math.round(s.d)} km away${s.elev != null ? ` · ${Math.round(s.elev)} m high` : ''}</div><div class="r">${s.darker >= 1.5 ? (Math.round(s.darker * 10) / 10) + '× darker' : 'similar'}</div>`
        + `<div class="m">${s.ll[0].toFixed(3)}, ${s.ll[1].toFixed(3)} · estimated from satellite night lights; check access and safety first</div>`
        + `<div class="a"><a class="btn sm" style="display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)" href="${MapView.directions(s.ll[0], s.ll[1])}">Directions</a><button class="btn sm" data-use="${i}">Use as location</button></div></div>`).join('');
    } else h += '<div class="small">No noticeably darker spots on land within that distance. Try a bigger radius.</div>';
    h += '<h3 style="margin:16px 0 4px">Nearest official Dark Sky Places</h3>' + r.near.map(n => `<div class="win"><div class="n">★</div><div class="t">${esc(n.s[0])}</div><div class="r">${Math.round(n.d)} km</div><div class="m">${esc(n.s[1])}${n.s[4] ? ' · ' + esc(n.s[4]) : ''}</div>`
      + `<div class="a"><a class="btn sm" style="display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)" href="${MapView.directions(n.s[2], n.s[3])}">Directions</a><button class="btn sm" data-site="${esc(n.s[0])}">Use as location</button></div></div>`).join('');
    out.innerHTML = h;
    out.onclick = e => {
      const u = e.target.closest('[data-use]'), s = e.target.closest('[data-site]');
      if (u) { const pk = r.picks[+u.dataset.use]; addPlace({ name: `Dark spot ${(+u.dataset.use) + 1}`, label: `${Math.round(pk.d)} km from ${p.name}`, lat: +pk.ll[0].toFixed(4), lon: +pk.ll[1].toFixed(4) }); }
      if (s) { const site = DARK_SITES.find(x => x[0] === s.dataset.site); addPlace({ name: site[0], label: site[1], lat: site[2], lon: site[3] }); }
    };
  } catch (e) {
    out.innerHTML = `<div class="small">Couldn\u2019t search: ${esc(e.message)}. The ★ Dark Sky Places on the map still work.</div>`;
  }
  btn.disabled = false;
}

/* ----- Camera ----- */
let camReady = false;
function camWhenOptions() {
  const opts = [['now', 'Right now'], ['next', 'Next good window']];
  if (cam.object) opts.push(['object', `${cam.object.name}, ${dayMon(cam.object.t)} ${hm(cam.object.t)}`]);
  (lastWeek?.ranked || []).slice(0, 3).forEach((w, i) => opts.push(['win' + i, winText(w)]));
  return opts;
}
function camWhenTime() {
  const wk = lastWeek;
  if (cam.when === 'object' && cam.object) return cam.object.t;
  if (cam.when?.startsWith('win') && wk?.ranked[+cam.when.slice(3)]) return wk.ranked[+cam.when.slice(3)].start + 1800;
  if (cam.when === 'next' && wk?.next) return Math.max(nowS(), wk.next.start + 1800);
  return nowS();
}
function renderCamera(p) {
  if (!camReady) {
    camReady = true;
    $('camN').innerHTML = [0.95, 1.2, 1.4, 1.8, 2, 2.4, 2.8, 3.5, 4, 4.5, 5.6, 6.3, 8].map(v => `<option value="${v}">f/${v}</option>`).join('');
    $('camTarget').innerHTML = Object.entries(Camera.TARGETS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    $('camSky').innerHTML = Object.entries(Camera.SKIES).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('');
    const save = () => { store.set('cam', cam); camResult(); };
    $('camQ').oninput = () => {
      const m = Camera.match($('camQ').value);
      $('camOpts').hidden = !m.length;
      $('camOpts').innerHTML = m.map(c => `<button data-cam="${esc(c.name)}">${esc(c.name)}</button>`).join('');
    };
    $('camQ').onfocus = () => { $('camQ').select(); $('camQ').oninput(); };
    $('camOpts').onclick = e => { const b = e.target.closest('[data-cam]'); if (!b) return; cam.name = b.dataset.cam; $('camQ').value = cam.name; $('camOpts').hidden = true; save(); };
    $('camF').oninput = () => { cam.focal = +$('camF').value || 0; save(); };
    $('camN').onchange = () => { cam.aperture = +$('camN').value; save(); };
    $('camT').oninput = () => { cam.exposure = $('camT').value; save(); };
    $('camTarget').onchange = () => { cam.target = $('camTarget').value; save(); };
    $('camSky').onchange = () => { cam.sky = $('camSky').value; save(); };
    $('camWhen').onchange = () => { cam.when = $('camWhen').value; save(); };
    for (const [id, k] of [['camTripod', 'tripod'], ['camTracker', 'tracker'], ['camIS', 'is']]) $(id).onchange = () => { cam[k] = $(id).checked; save(); };
  }
  $('camQ').value = cam.name; $('camF').value = cam.focal; $('camN').value = String(cam.aperture); $('camT').value = cam.exposure;
  $('camTarget').value = cam.target; $('camSky').value = cam.sky;
  $('camWhen').innerHTML = camWhenOptions().map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('');
  if (![...$('camWhen').options].some(o => o.value === cam.when)) cam.when = 'next';
  $('camWhen').value = cam.when;
  $('camTripod').checked = cam.tripod; $('camTracker').checked = cam.tracker; $('camIS').checked = cam.is;
  camResult();
}
function camResult() {
  const p = place(), c = curCam(), t = camWhenTime();
  $('camInfo').textContent = `${c.w} × ${c.h} mm sensor · ${c.mp} MP · crop ${Camera.crop(c).toFixed(2)}× · ${Camera.pitch(c).toFixed(1)} µm pixels${c.brand === 'other' ? ' (generic)' : ''}`;
  const ms = Engine.moonState(t), moonUp = Engine.moonAlt(t, p.lat, p.lon) > 0;
  const f = dataNow().forecast;
  let dewRisk = false, cloud = null;
  if (f) { const i = f.time.findIndex(x => x <= t && t < x + 3600); if (i >= 0) { const tt = f.temperature_2m[i], dd = f.dew_point_2m[i]; dewRisk = tt != null && dd != null && tt - dd < 2; cloud = f.cloud_cover[i]; } }
  const dec = cam.object && cam.when === 'object' ? cam.object.dec : cam.target === 'milkyway' ? -29 : 0;
  const r = Camera.recommend({ cam: c, focal: cam.focal, aperture: cam.aperture, exposure: cam.exposure ? +cam.exposure : null, tripod: cam.tripod, tracker: cam.tracker,
    stabilised: cam.is, target: cam.target, sky: cam.sky, dec, moonIllum: ms.illum, moonUp, dewRisk });
  const S = r.settings || {};
  const cond = `${dayMon(t)} ${hm(t)} · moon ${moonUp ? pct(ms.illum * 100) + ' lit and up' : 'down'}${cloud != null ? ' · cloud ' + pct(cloud) : ''}${dewRisk ? ' · dew likely' : ''}`;
  $('camOut').innerHTML = `<h3>Recommended settings</h3><div class="small" style="margin:-6px 0 12px">For ${esc(cond)}${cam.object && cam.when === 'object' ? ' · ' + esc(cam.object.name) : ''}</div>`
    + `<div class="big"><div><span>Shutter</span><b>${esc(S.Shutter || '—')}</b></div><div><span>Aperture</span><b>${esc((S.Aperture || '—').split(' ')[0])}</b></div><div><span>ISO</span><b>${esc(S.ISO || '—')}</b></div></div>`
    + r.warnings.map(w => `<div class="warnbox">${esc(w)}</div>`).join('')
    + `<div class="kv">${Object.entries(S).filter(([k]) => !['Shutter', 'ISO'].includes(k)).map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>`
    + `<ul>${r.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
    + (r.steps.length ? `<h3 style="margin-top:12px">On your ${esc(c.name.split(' / ')[0])}</h3><ul>${r.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '')
    + `<div class="small">Starting points, not rules: take a test shot, zoom in on the stars, and adjust. ${cam.when === 'object' || cam.target === 'milkyway' ? '' : 'Exposure limits assume stars near the celestial equator (the worst case); pick an object in Sky for exact numbers.'}</div>`;
}

/* ---------- reminders ---------- */
function remindSheet(ev) {
  const choices = [[0, 'At the time'], [15, '15 min before'], [60, '1 hour before'], [120, '2 hours before']];
  const morning = ev.at - ((ev.at + siteOff()) % 86400 + 86400) % 86400 + 9 * 3600; // 09:00 that day
  openSheet(`<h3>🔔 Remind me</h3><p><b>${esc(ev.title)}</b><br><span class="small">${esc(dayMon(ev.at))} ${hm(ev.at)} · ${esc(ev.body)}</span></p>`
    + `<div class="seg" id="remOpts">${choices.filter(c => ev.at - c[0] * 60 > nowS()).map(c => `<button data-m="${c[0]}">${c[1]}</button>`).join('')}${morning < ev.at - 3600 && morning > nowS() ? '<button data-morning="1">Morning of (09:00)</button>' : ''}</div>`
    + `<p class="small">${IS_APP ? 'You\u2019ll get a phone notification, even if the app is closed.' : 'In the browser, reminders only work while this page is open. Install the Android app for proper notifications.'} The forecast can change, so check again before heading out.</p>`
    + '<div class="row"><button class="btn" data-close>Cancel</button></div>');
  $('remOpts').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const at = b.dataset.morning ? morning : ev.at - (+b.dataset.m) * 60;
    addReminder({ id: 'r' + Date.now().toString(36), at, title: ev.title, body: ev.body });
  };
}
function addReminder(r) {
  if (IS_APP) {
    native('askNotifications');
    const res = native('schedule', r.id, String(r.at * 1000), r.title, r.body);
    if (res && res !== 'ok') { toast('Couldn\u2019t set the reminder: ' + res); return; }
  } else if ('Notification' in window && Notification.permission !== 'granted') Notification.requestPermission();
  reminders = reminders.filter(x => x.at > nowS()).concat(r).sort((a, b) => a.at - b.at);
  store.set('reminders', reminders);
  webTimers();
  closeSheet();
  toast(`Reminder set for ${dayMon(r.at)} ${hm(r.at)}`);
}
function removeReminder(id) {
  native('cancel', id);
  reminders = reminders.filter(x => x.id !== id); store.set('reminders', reminders); webTimers();
}
let timers = [];
function webTimers() {
  if (IS_APP) return;
  timers.forEach(clearTimeout); timers = [];
  for (const r of reminders) {
    const ms = r.at * 1000 - Date.now();
    if (ms > 0 && ms < 2 ** 31 - 1) timers.push(setTimeout(() => {
      try { new Notification(r.title, { body: r.body, icon: 'icons/icon-192.png' }); } catch (e) { toast(r.title); }
    }, ms));
  }
}
function toast(msg) {
  let t = $('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.style.cssText = 'position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:950;background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:12px;font-weight:600;max-width:90vw'; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 3500);
}

/* ---------- data refresh ---------- */
async function refresh(force) {
  const p = place();
  if (!p || busy) return;
  const d = dataFor(p), now = Date.now() / 1000;
  if (!force && d && d.fetchedAt && now - d.fetchedAt < STALE) return;
  busy = true; lastErr = null; setStatus();
  try {
    let out;
    if (DEMO) out = Engine.demo(Math.floor(now));
    else {
      const [f, s] = await Promise.allSettled([Engine.forecast(p.lat, p.lon, settings.wind), Engine.sevenTimer(p.lat, p.lon)]);
      if (f.status !== 'fulfilled') throw f.reason;
      out = { forecast: f.value, sevt: s.status === 'fulfilled' ? s.value : (d && d.sevt) || null };
    }
    store.set('data.' + key(p), { ...out, fetchedAt: Math.floor(now), wind: settings.wind });
  } catch (e) { lastErr = (e && e.message) || 'Network error'; }
  busy = false;
  render();
}

/* ---------- updates (Android app) ---------- */
const appBuild = () => +(native('version') || 0);
let updateInfo = null;
async function checkUpdate(manual) {
  if (!IS_APP) { if (manual) toast('The web version updates itself.'); return; }
  if (!manual && Date.now() - store.get('updChecked', 0) < 12 * 3600 * 1000) { showUpdateBar(store.get('updInfo', null)); return; }
  try {
    const r = JSON.parse(await Engine.getText(`https://api.github.com/repos/${settings.repo}/releases/latest`));
    const build = +((r.name || '').match(/build (\d+)/) || [])[1] || 0;
    const apk = (r.assets || []).find(a => /\.apk$/i.test(a.name));
    store.set('updChecked', Date.now());
    const info = build > appBuild() && apk ? { build, url: apk.browser_download_url } : null;
    store.set('updInfo', info);
    showUpdateBar(info);
    if (manual) toast(info ? `Build ${build} is available` : `You\u2019re up to date (build ${appBuild()})`);
  } catch (e) { if (manual) toast('Couldn\u2019t check for updates: ' + e.message); }
}
function showUpdateBar(info) {
  updateInfo = info && info.build > appBuild() ? info : null;
  $('updBar').classList.toggle('on', !!updateInfo);
  if (updateInfo) $('updText').textContent = `Update available: build ${updateInfo.build}`;
}
$('updBtn').onclick = () => {
  if (!updateInfo) return;
  $('updText').textContent = 'Downloading update…'; $('updBtn').disabled = true;
  native('update', updateInfo.url);
};
window.__updateProgress = p => { $('updText').textContent = `Downloading update… ${Math.round(p)}%`; };
window.__updateDone = (ok, msg) => { $('updBtn').disabled = false; $('updText').textContent = ok ? 'Tap Install on the next screen' : 'Update failed: ' + msg; };

/* ---------- sheets ---------- */
function openSheet(html) { $('panel').innerHTML = html; $('panel').onclick = null; $('sheet').hidden = false; $('panel').scrollTop = 0; }
const closeSheet = () => { $('sheet').hidden = true; };
$('sheet').addEventListener('click', e => { if (e.target === $('sheet') || e.target.closest('[data-close]')) closeSheet(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
window.__back = () => {
  if (!$('sheet').hidden) { closeSheet(); return true; }
  if (tab !== 'week') { go('week'); return true; }
  return false;
};

function addPlace(pl) {
  const i = places.findIndex(x => key(x) === key(pl));
  if (i >= 0) cur = i; else { places.push(pl); cur = places.length - 1; }
  store.set('places', places); store.set('cur', cur);
  closeSheet(); MapView.setLocation(pl); lastErr = null; render(); refresh(false);
}
function placesSheet() {
  const list = places.map((pl, i) => `<div class="row"><button class="opt${i === cur ? ' on' : ''}" data-pick="${i}" style="flex:1"><span><b>${esc(pl.name)}</b><br><span class="small">${esc(pl.label || '')} · ${pl.lat.toFixed(2)}, ${pl.lon.toFixed(2)}</span></span></button>`
    + `<button class="ib" data-del="${i}" aria-label="Remove ${esc(pl.name)}">✕</button></div>`).join('');
  openSheet(`<h3>Locations</h3>${list || '<p class="small">No saved places yet.</p>'}`
    + `<div class="row"><button class="btn p" id="gpsBtn" style="flex:1">Use my current location</button></div>`
    + `<form class="row" id="searchForm"><input id="q" placeholder="Search, e.g. Kielder" autocomplete="off" aria-label="Search for a place"><button class="btn" type="submit">Search</button></form>`
    + `<div id="results"></div><div class="row"><button class="btn" data-close>Done</button></div>`);
  $('panel').onclick = e => {
    const pick = e.target.closest('[data-pick]'), del = e.target.closest('[data-del]'), res = e.target.closest('[data-res]');
    if (pick) { cur = +pick.dataset.pick; store.set('cur', cur); closeSheet(); lastErr = null; MapView.setLocation(place()); render(); refresh(false); }
    if (del) {
      places.splice(+del.dataset.del, 1);
      if (cur >= places.length) cur = Math.max(0, places.length - 1);
      store.set('places', places); store.set('cur', cur); render(); placesSheet();
    }
    if (res) addPlace(JSON.parse(res.dataset.res));
  };
  $('gpsBtn').onclick = () => {
    const out = $('results');
    if (!navigator.geolocation) { out.innerHTML = '<p class="small">Location isn\u2019t available on this device.</p>'; return; }
    out.innerHTML = '<p class="small">Finding you…</p>';
    navigator.geolocation.getCurrentPosition(pos => addPlace({ name: 'My location', label: 'From GPS', lat: +pos.coords.latitude.toFixed(4), lon: +pos.coords.longitude.toFixed(4) }),
      err => { out.innerHTML = `<p class="small">Couldn\u2019t get your location (${esc(err.message || 'permission refused')}). Check that location is on and allowed for this app, or search instead.</p>`; },
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
  };
  $('searchForm').onsubmit = async e => {
    e.preventDefault();
    const q = $('q').value.trim(), out = $('results');
    if (!q) return;
    out.innerHTML = '<p class="small">Searching…</p>';
    try {
      const r = await Engine.geocode(q);
      out.innerHTML = r.length ? r.map(x => `<button class="opt" data-res="${esc(JSON.stringify({ name: x.name, label: x.label, lat: x.lat, lon: x.lon }))}"><span>${esc(x.label)}</span></button>`).join('')
        : `<p class="small">No places found for \u201c${esc(q)}\u201d.</p>`;
    } catch (err) { out.innerHTML = `<p class="small">Search failed: ${esc(err.message)}</p>`; }
  };
}

function settingsSheet() {
  const seg = (name, opts, val) => `<div class="seg" data-seg="${name}">${opts.map(o => `<button data-v="${esc(o[0])}" class="${String(o[0]) === String(val) ? 'on' : ''}">${o[1]}</button>`).join('')}</div>`;
  const rem = reminders.filter(r => r.at > nowS());
  openSheet(`<h3>Settings</h3>`
    + `<p><b>Colour theme</b></p><div class="swatches" data-seg="theme">${THEMES.map(t => `<button class="swatch${settings.theme === t[0] ? ' on' : ''}" data-v="${t[0]}" style="background:${t[2]};color:${t[0] === 'daylight' ? '#0c1530' : '#fff'}">${t[1]}<i><b style="background:${t[3]}"></b><b style="background:${t[4]}"></b></i></button>`).join('')}</div>`
    + `<p><b>Night vision</b><br><span class="small">Turns everything red so the screen doesn\u2019t spoil your dark adaptation. Turn brightness down too.</span></p>`
    + seg('red', [[false, 'Off'], [true, 'Red']], settings.red)
    + `<p><b>Reminders</b></p>${rem.length ? rem.map(r => `<div class="row"><div class="opt" style="flex:1;margin:0"><span><b>${esc(r.title)}</b><br><span class="small">${esc(dayMon(r.at))} ${hm(r.at)}</span></span></div><button class="ib" data-delrem="${esc(r.id)}" aria-label="Delete reminder">✕</button></div>`).join('') : '<p class="small">None yet. Use 🔔 on a good window, an hour or an object.</p>'}`
    + `<p><b>Wind units</b></p>` + seg('wind', [['mph', 'mph'], ['kmh', 'km/h'], ['ms', 'm/s'], ['kn', 'knots']], settings.wind)
    + `<p><b>Clear-sky threshold</b><br><span class="small">How much cloud still counts as clear (Tonight\u2019s clear window and the map\u2019s dashed line).</span></p>`
    + seg('clear', [[10, '10%'], [20, '20%'], [25, '25%'], [30, '30%'], [40, '40%']], settings.clear)
    + `<p><b>App version</b><br><span class="small">${IS_APP ? `Android app, build ${appBuild()}. Checks GitHub (${esc(settings.repo)}) for new builds twice a day.` : 'Web version: updates itself whenever the site changes.'}</span></p>`
    + (IS_APP ? '<div class="row"><button class="btn" id="chkUpd">Check for updates now</button></div>' : '')
    + '<div class="row"><button class="btn p" data-close>Done</button></div>');
  $('panel').onclick = e => {
    const d = e.target.closest('[data-delrem]');
    if (d) { removeReminder(d.dataset.delrem); settingsSheet(); return; }
    if (e.target.closest('#chkUpd')) { checkUpdate(true); return; }
    const b = e.target.closest('[data-seg] [data-v]'); if (!b) return;
    const name = b.closest('[data-seg]').dataset.seg;
    let v = b.dataset.v; v = name === 'red' ? v === 'true' : name === 'clear' ? +v : v;
    const windChanged = name === 'wind' && v !== settings.wind;
    settings[name] = v; store.set('settings', settings);
    render(); settingsSheet();
    if (tab === 'mapTab' && MapView.grid) drawCloudHour();
    if (windChanged) refresh(true);
  };
}

/* ---------- wiring ---------- */
function go(t) { tab = t; store.set('tab', tab); render(); scrollTo(0, 0); }
$('placeBtn').onclick = placesSheet;
$('setBtn').onclick = settingsSheet;
$('refreshBtn').onclick = () => refresh(true);
document.querySelector('nav.bottom').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { if (b.dataset.tab === 'sky' && tab !== 'sky') skyTime = null; go(b.dataset.tab); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (tab !== 'mapTab') render(); refresh(false); } });
setInterval(() => { if (!document.hidden && $('sheet').hidden && ['week', 'tonight'].includes(tab)) render(); }, 5 * 60 * 1000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
render();
webTimers();
if (!place() && !DEMO) setTimeout(placesSheet, 300);
refresh(false);
setTimeout(() => checkUpdate(false), 4000);
}
