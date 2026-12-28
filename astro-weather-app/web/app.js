/* Astro Weather app: storage, rendering and interaction. */
'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DEMO = /[?&]demo/.test(location.search) || location.hash === '#demo';
const STALE = 30 * 60; // seconds before data is refreshed automatically

/* ---------- storage (never trusted to exist) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('aw.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('aw.' + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } },
};
let places = store.get('places', []);
let cur = store.get('cur', 0);
let settings = Object.assign({ wind: 'mph', clear: 25, red: false }, store.get('settings', {}));
let tab = store.get('tab', 'week');
let busy = false, lastErr = null;
if (DEMO && !places.length) places = [{ name: 'Kielder Observatory', label: 'Kielder, England', lat: 55.23, lon: -2.62 }];
const place = () => places[cur] || places[0] || null;
const key = p => p.lat.toFixed(3) + ',' + p.lon.toFixed(3);
const dataFor = p => store.get('data.' + key(p), null);

/* ---------- native bridge (Android app) ---------- */
if (window.AstroNative) {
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

/* ---------- time formatting in the site's time zone ---------- */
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
const dayNum = t => Math.floor((t + (place() && dataFor(place())?.forecast?.off || 0)) / 86400);
const nightOf = t => hour(t) < 12 ? day(t - 86400) : day(t);
const pct = v => Math.round(v) + '%';
const RCLASS = { Excellent: 's4', Good: 's3', Fair: 's2', Poor: 's1', Cloudy: 's0' };

/* ---------- moon picture ---------- */
function moonSVG(elong, size, south) {
  const r = size / 2 - 2, c = size / 2, k = Math.cos(elong * Math.PI / 180), rx = Math.abs(k) * r;
  const waxing = elong < 180;
  let d;
  if (waxing) d = `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${rx} ${r} 0 0 ${elong < 90 ? 0 : 1} ${c} ${c - r}Z`;
  else d = `M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}A${rx} ${r} 0 0 ${elong > 270 ? 1 : 0} ${c} ${c - r}Z`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"${south ? ' style="transform:scaleX(-1)"' : ''}>`
    + `<circle cx="${c}" cy="${c}" r="${r}" fill="var(--r0)" stroke="var(--line)" stroke-width="1.5"/>`
    + `<path d="${d}" fill="var(--ink)"/></svg>`;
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

function render() {
  document.documentElement.toggleAttribute('data-red', !!settings.red);
  const p = place(), d = p && dataFor(p);
  TZ = d?.forecast?.tz || undefined;
  setStatus();
  $('tabWeek').setAttribute('aria-selected', tab === 'week');
  $('tabTonight').setAttribute('aria-selected', tab === 'tonight');
  $('week').hidden = tab !== 'week';
  $('tonight').hidden = tab !== 'tonight';
  if (!p) {
    for (const id of ['grid', 'legend', 'list', 'moonline']) $(id).innerHTML = '';
    $('hero').innerHTML = '<div class="k">WELCOME</div><div class="w">Where do you observe from?</div><div class="d">Tap the name at the top to use your phone\u2019s location or search for a dark site.</div>';
    return;
  }
  const data = { forecast: d?.forecast || null, sevt: d?.sevt || null };
  const now = Math.floor(Date.now() / 1000);
  try {
    if (tab === 'week') renderWeek(Engine.week(data, p, settings, now), data, p);
    else renderTonight(Engine.tonight(data, p, settings, now), data, p);
  } catch (e) {
    console.error(e);
    $('hero').innerHTML = '<div class="k">PROBLEM</div><div class="w">Couldn\u2019t show the forecast</div><div class="d">' + esc(e.message) + '</div>';
  }
}

const flagText = f => [f.rain && 'showers', f.haze && 'mist/fog', f.dewRisk && 'dew', f.windy && 'windy'].filter(Boolean).join(', ');
const winText = w => `${nightOf(w.start)}${hour(w.start) < 12 ? ' night' : ''} · ${hm(w.start)}–${hm(w.stop)}`;

function renderWeek(wk, data, p) {
  // hero
  let h;
  if (!data.forecast) {
    h = lastErr
      ? `<div class="k">COULDN\u2019T GET THE FORECAST</div><div class="w">No connection</div><div class="d">${esc(lastErr)} · tap ↻ to try again</div>`
      : '<div class="k">LOADING</div><div class="w">Getting the forecast…</div>';
  } else if (wk.next) {
    const w = wk.next, nowGood = w.start <= wk.now;
    const chips = [`${w.hours} h`, Engine.rating(w.score), 'cloud ' + pct(w.cloud), w.moon > 0.02 ? 'moon ' + pct(w.moon * 100) + ' lit' : 'moon down'];
    const fl = flagText(w.flags); if (fl) chips.push(fl);
    h = `<div class="k">${nowGood ? 'GOOD RIGHT NOW' : 'NEXT GOOD WINDOW'}</div><div class="w">${esc(winText(w))}</div>`
      + chips.map(c => `<span class="chip">${esc(c)}</span>`).join('');
  } else {
    const b = wk.ranked[0];
    h = `<div class="k">NEXT 7 NIGHTS</div><div class="w">No good windows forecast</div><div class="d">${b ? 'Best chance: ' + esc(winText(b)) + ' (' + Engine.rating(b.score) + ')' : 'Cloudy for every dark hour.'}</div>`;
  }
  $('hero').innerHTML = h;

  // grid
  let g = '<div></div>';
  for (let c = 0; c < Engine.NCOLS; c++) {
    const hr = (Engine.FIRST_HOUR + c) % 24;
    g += `<div class="hl">${hr % 2 ? '' : String(hr).padStart(2, '0')}</div>`;
  }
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
      const lab = `${k === 0 ? 'Tonight' : day(n.t)} ${hm(c.t)}${c.score != null ? ', ' + Engine.rating(c.score) : ''}`;
      g += `<button class="${cls}" data-k="${k}" data-j="${j}" aria-label="${esc(lab)}">${mark ? '<i>' + mark + '</i>' : ''}</button>`;
    });
  });
  const grid = $('grid');
  grid.innerHTML = g;
  grid.onclick = e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    showHour(wk.nights[+b.dataset.k].cells[+b.dataset.j], +b.dataset.k === 0 ? 'Tonight' : day(wk.nights[+b.dataset.k].t));
  };
  $('legend').innerHTML = ['Excellent', 'Good', 'Fair', 'Poor', 'Cloudy'].map(r => `<span><b class="${RCLASS[r]}"></b>${r}</span>`).join('')
    + '<span>r = showers · f = fog</span>';

  // list
  $('listTitle').textContent = wk.ranked[0]?.single ? 'Best single hours' : 'Best windows';
  $('list').innerHTML = wk.ranked.length ? wk.ranked.slice(0, 5).map((w, i) => {
    const fl = flagText(w.flags);
    return `<div class="win"><div class="n">${i + 1}</div><div class="t">${esc(winText(w))}</div><div class="r">${Engine.rating(w.score)}</div>`
      + `<div class="m">${w.hours} h · cloud ${pct(w.cloud)} · moon ${w.moon > 0.02 ? pct(w.moon * 100) : 'down'}${fl ? ' · ' + fl : ''}</div></div>`;
  }).join('') : `<div class="small">${data.forecast ? 'Nothing clear enough this week.' : '—'}</div>`;

  // moon line
  const m = wk.moon;
  $('moonline').innerHTML = moonSVG(m.elong, 52, p.lat < 0)
    + `<div><b>${esc(m.name)}, ${pct(m.illum * 100)}</b><div class="small">${wk.newMoon ? 'New moon ' + day(wk.newMoon) + ' ' + fmt(wk.newMoon, { month: 'short' }) : ''}${wk.fullMoon ? ' · full moon ' + day(wk.fullMoon) + ' ' + fmt(wk.fullMoon, { month: 'short' }) : ''}</div></div>`;
}

function showHour(c, nightLabel) {
  const rows = [];
  if (c.dark === 0) rows.push(['Sky', 'Daylight or bright twilight']);
  else rows.push(['Sky', ['Day', 'Civil twilight', 'Nautical twilight', 'Astronomical dark'][c.level]]);
  if (c.nodata) rows.push(['Forecast', 'Not available for this hour']);
  else {
    rows.push(['Rating', `${Engine.rating(c.score)} (${Math.round(c.score * 100)}/100)`]);
    rows.push(['Cloud', `${pct(c.cloud)}  · low ${pct(c.low ?? 0)} · mid ${pct(c.midc ?? 0)} · high ${pct(c.high ?? 0)}`]);
    rows.push(['Moon', c.moonUp ? `${pct(c.moonIllum * 100)} lit, ${Math.round(c.moonAlt)}° up` : 'Below the horizon']);
    if (c.temp != null) rows.push(['Temperature', `${Math.round(c.temp)}°C · dew point ${Math.round(c.dew)}°C${c.dewRisk ? ' — dew risk' : ''}`]);
    if (c.wind != null) rows.push(['Wind', `${Math.round(c.wind)} ${unitLabel()}${c.windy ? ' — windy' : ''}`]);
    if (c.vis != null) rows.push(['Visibility', `${Math.round(c.vis / 1000)} km${c.haze ? ' — mist/fog' : ''}`]);
    if (c.pp != null) rows.push(['Showers', `${Math.round(c.pp)}% chance`]);
    if (c.seeing || c.transparency) rows.push(['7Timer', `seeing ${c.seeing ? 9 - c.seeing : '–'}/8 · transparency ${c.transparency ? 9 - c.transparency : '–'}/8 (higher = better)`]);
  }
  openSheet(`<h3>${esc(nightLabel)} · ${hm(c.t)}–${hm(c.t + 3600)}</h3><div class="kv">${rows.map(r => `<span>${r[0]}</span><b>${esc(r[1])}</b>`).join('')}</div>`
    + '<div class="row" style="margin-top:16px"><button class="btn" data-close>Close</button></div>');
}
const unitLabel = () => ({ mph: 'mph', kmh: 'km/h', ms: 'm/s', kn: 'kn' })[settings.wind];

function renderTonight(m, data, p) {
  const nb = m.nb;
  const head = nb && nb.start ? 'Tonight' : 'Now';
  const darkTxt = nb ? `${m.nightLabel} ${nb.start ? hm(nb.start) : 'now'} → ${nb.end ? hm(nb.end) : '…'}` : 'No real darkness tonight';
  const best = m.best ? `Clear window ${hm(m.best[0])} → ${hm(m.best[1])}` : m.night.length && data.forecast ? `No spell under ${settings.clear}% cloud` : '';
  $('verdict').innerHTML = `<div><div class="small">${head}</div><div class="v">${esc(m.verdict)}</div></div>`
    + `<div class="x"><b>${esc(darkTxt)}</b><br>${esc(best)}${m.avgCloud != null ? '<br>Avg cloud ' + pct(m.avgCloud) + ' · moon ' + pct(m.moon.illum * 100) + ' lit' : ''}</div>`;

  const n = 64, S = m.slots.slice(0, n);
  const grey = v => v < 8 ? 'transparent' : v < 35 ? 'var(--r1)' : v < 65 ? 'var(--r2)' : 'var(--r3)';
  const skyC = ['transparent', 'var(--r1)', 'var(--r2)', 'var(--r4)'];
  const strip = (label, fn) => `<div class="srow"><span>${label}</span><div class="strip">${S.map(s => `<div style="background:${fn(s)}"></div>`).join('')}</div></div>`;
  let ax = '';
  S.forEach((s, i) => { if (s.t % 7200 === 0) ax += `<span style="left:${(i / n * 100).toFixed(2)}%">${hm(s.t)}</span>`; });
  $('chart').innerHTML = `<div class="srow"><span>100%<br><br><br><br><br><br>0%</span><div class="bars">${S.map(s => `<div style="height:${Math.min(100, s.cloud).toFixed(1)}%"></div>`).join('')}</div></div>`
    + strip('High', s => grey(s.high)) + strip('Mid', s => grey(s.mid)) + strip('Low', s => grey(s.low))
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
  const tiles = [['Temp', f0(cu.temperature_2m, '°C')], [dew ? 'Dew risk' : 'Dew point', f0(cu.dew_point_2m, '°C'), dew],
    ['Humidity', f0(cu.relative_humidity_2m, '%')], ['Wind', f0(cu.wind_speed_10m, ' ' + unitLabel())],
    ['Visibility', cu.visibility == null ? '—' : f0(cu.visibility / 1000, ' km')]];
  $('tiles').innerHTML = tiles.map(t => `<div class="tile${t[2] ? ' warn' : ''}"><span>${t[0]}</span><b>${esc(t[1])}</b></div>`).join('');
}

/* ---------- data refresh ---------- */
async function refresh(force) {
  const p = place();
  if (!p || busy) return;
  const d = dataFor(p);
  const now = Date.now() / 1000;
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
  } catch (e) {
    lastErr = (e && e.message) || 'Network error';
  }
  busy = false;
  render();
}

/* ---------- sheets: places & settings ---------- */
function openSheet(html) {
  $('panel').innerHTML = html;
  $('sheet').hidden = false;
  $('panel').querySelector('input, button')?.focus();
}
const closeSheet = () => { $('sheet').hidden = true; };
// Android back button: close an open sheet first (called by the app shell)
window.__back = () => { if (!$('sheet').hidden) { closeSheet(); return true; } return false; };
$('sheet').addEventListener('click', e => { if (e.target === $('sheet') || e.target.closest('[data-close]')) closeSheet(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function addPlace(pl) {
  const i = places.findIndex(x => key(x) === key(pl));
  if (i >= 0) cur = i; else { places.push(pl); cur = places.length - 1; }
  store.set('places', places); store.set('cur', cur);
  closeSheet(); render(); refresh(false);
}

function placesSheet() {
  const list = places.map((pl, i) => `<div class="row"><button class="opt${i === cur ? ' on' : ''}" data-pick="${i}"><span><b>${esc(pl.name)}</b><br><span class="small">${esc(pl.label || '')} · ${pl.lat.toFixed(2)}, ${pl.lon.toFixed(2)}</span></span></button>`
    + `<button class="ib" data-del="${i}" aria-label="Remove ${esc(pl.name)}">✕</button></div>`).join('');
  openSheet(`<h3>Locations</h3>${list || '<p class="small">No saved places yet.</p>'}`
    + `<div class="row"><button class="btn p" id="gpsBtn" style="flex:1">Use my current location</button></div>`
    + `<form class="row" id="searchForm"><input id="q" placeholder="Search, e.g. Kielder" autocomplete="off" aria-label="Search for a place"><button class="btn" type="submit">Search</button></form>`
    + `<div id="results"></div><div class="row"><button class="btn" data-close>Done</button></div>`);
  $('panel').onclick = e => {
    const pick = e.target.closest('[data-pick]'), del = e.target.closest('[data-del]');
    if (pick) { cur = +pick.dataset.pick; store.set('cur', cur); closeSheet(); lastErr = null; render(); refresh(false); }
    if (del) {
      const i = +del.dataset.del; places.splice(i, 1);
      if (cur >= places.length) cur = Math.max(0, places.length - 1);
      store.set('places', places); store.set('cur', cur); render(); placesSheet();
    }
    const res = e.target.closest('[data-res]');
    if (res) addPlace(JSON.parse(res.dataset.res));
  };
  $('gpsBtn').onclick = () => {
    const out = $('results');
    if (!navigator.geolocation) { out.innerHTML = '<p class="small">Location isn\u2019t available on this device.</p>'; return; }
    out.innerHTML = '<p class="small">Finding you…</p>';
    navigator.geolocation.getCurrentPosition(pos => {
      const lat = +pos.coords.latitude.toFixed(4), lon = +pos.coords.longitude.toFixed(4);
      addPlace({ name: 'My location', label: 'From GPS', lat, lon });
    }, err => {
      out.innerHTML = `<p class="small">Couldn\u2019t get your location (${esc(err.message || 'permission refused')}). Check that location is on and allowed for this app, or search instead.</p>`;
    }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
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
  openSheet(`<h3>Settings</h3>`
    + `<p><b>Night vision</b><br><span class="small">Turns everything red so the screen doesn\u2019t spoil your dark adaptation. Turn your brightness down too.</span></p>`
    + seg('red', [[false, 'Off'], [true, 'Red']], settings.red)
    + `<p><b>Wind units</b></p>` + seg('wind', [['mph', 'mph'], ['kmh', 'km/h'], ['ms', 'm/s'], ['kn', 'knots']], settings.wind)
    + `<p><b>Clear-sky threshold</b><br><span class="small">How much cloud still counts as clear for Tonight\u2019s clear window.</span></p>`
    + seg('clear', [[10, '10%'], [20, '20%'], [25, '25%'], [30, '30%'], [40, '40%']], settings.clear)
    + `<p class="small" style="margin-top:20px">Forecasts refresh when you open the app if they\u2019re over 30 minutes old. Data: Open-Meteo, 7Timer.</p>`
    + `<div class="row"><button class="btn" data-close>Done</button></div>`);
  $('panel').onclick = e => {
    const b = e.target.closest('[data-seg] button'); if (!b) return;
    const name = b.parentElement.dataset.seg;
    let v = b.dataset.v; v = name === 'red' ? v === 'true' : name === 'clear' ? +v : v;
    const windChanged = name === 'wind' && v !== settings.wind;
    settings[name] = v; store.set('settings', settings);
    render(); settingsSheet();
    if (windChanged) refresh(true);
  };
}

/* ---------- wiring ---------- */
$('placeBtn').onclick = placesSheet;
$('setBtn').onclick = settingsSheet;
$('refreshBtn').onclick = () => refresh(true);
$('tabWeek').onclick = () => { tab = 'week'; store.set('tab', tab); render(); };
$('tabTonight').onclick = () => { tab = 'tonight'; store.set('tab', tab); render(); };
let tx = null;
document.querySelector('main').addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
document.querySelector('main').addEventListener('touchend', e => {
  if (tx == null || e.target.closest('.grid')) return;
  const dx = e.changedTouches[0].clientX - tx; tx = null;
  if (Math.abs(dx) > 80) { tab = dx < 0 ? 'tonight' : 'week'; store.set('tab', tab); render(); }
}, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); refresh(false); } });
setInterval(() => { if (!document.hidden) render(); }, 5 * 60 * 1000); // keep "now" current

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
render();
if (!place() && !DEMO) setTimeout(placesSheet, 300);
refresh(false);
}
