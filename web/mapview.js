/* Map tab: OpenStreetMap base, forecast cloud overlay (Open-Meteo grid),
   night-lights layer (NASA Black Marble 2016) as a light-pollution guide,
   International Dark Sky Places, and a "find darker spots" search. */
'use strict';
const MapView = (() => {
  let map, cloudOverlay, lightLayer, siteLayer, spotLayer, youMarker, grid = null, gridKey = '';
  const GRID_N = 10;
  const BM_URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png';
  const km = (a, b) => {
    const R = 6371, dLat = (b[0] - a[0]) * Math.PI / 180, dLon = (b[1] - a[1]) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const directions = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lon.toFixed(5)}`;

  function init(el, loc) {
    if (map) { setLocation(loc); return map; }
    map = L.map(el, { zoomControl: true, attributionControl: true }).setView([loc.lat, loc.lon], 8);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 17, attribution: '© OpenStreetMap contributors', className: 'basemap',
    }).addTo(map);
    lightLayer = L.tileLayer(BM_URL, { maxNativeZoom: 8, maxZoom: 17, opacity: 0.8, crossOrigin: 'anonymous',
      attribution: 'Night lights: NASA Black Marble 2016', className: 'lights' });
    siteLayer = L.layerGroup().addTo(map);
    spotLayer = L.layerGroup().addTo(map);
    for (const [name, type, lat, lon, note] of DARK_SITES) {
      L.marker([lat, lon], { icon: L.divIcon({ className: 'site-ico', html: '★', iconSize: [26, 26] }), title: name })
        .bindPopup(() => `<b>${esc(name)}</b><br>${esc(type)}${note ? '<br><span>' + esc(note) + '</span>' : ''}<br>${Math.round(km([loc.lat, loc.lon], [lat, lon]))} km from your location<br><a href="${directions(lat, lon)}">Directions</a>`)
        .addTo(siteLayer);
    }
    setLocation(loc);
    return map;
  }

  function setLocation(loc) {
    if (!map) return;
    if (youMarker) youMarker.remove();
    youMarker = L.marker([loc.lat, loc.lon], { icon: L.divIcon({ className: 'you-ico', html: '', iconSize: [18, 18] }), title: 'Your location' }).addTo(map);
    map.setView([loc.lat, loc.lon], map.getZoom() || 8);
    if (gridKey && !gridKey.startsWith(loc.lat.toFixed(2))) clearClouds();
  }

  function setLights(on) { if (!map) return; on ? lightLayer.addTo(map) : lightLayer.remove(); }
  function setSites(on) { if (!map) return; on ? siteLayer.addTo(map) : siteLayer.remove(); }

  /* ---- cloud forecast overlay ---- */
  async function loadClouds() {
    const b = map.getBounds().pad(0.1);
    // keep the grid at a sensible resolution: clamp to ~4° across
    const c = b.getCenter(), hLat = Math.min(2, (b.getNorth() - b.getSouth()) / 2), hLon = Math.min(3, (b.getEast() - b.getWest()) / 2);
    const box = { s: c.lat - hLat, n: c.lat + hLat, w: c.lng - hLon, e: c.lng + hLon };
    const key = [box.s, box.n, box.w, box.e].map(v => v.toFixed(2)).join(',');
    if (grid && gridKey === key && Date.now() / 1000 - grid.at < 3600) return grid;
    const lats = [], lons = [];
    for (let j = 0; j < GRID_N; j++) for (let i = 0; i < GRID_N; i++) {
      lats.push((box.n - (box.n - box.s) * j / (GRID_N - 1)).toFixed(3));
      lons.push((box.w + (box.e - box.w) * i / (GRID_N - 1)).toFixed(3));
    }
    const url = `https://api.open-meteo.com/v1/forecast?hourly=cloud_cover&timeformat=unixtime&timezone=GMT&forecast_days=3&latitude=${lats.join(',')}&longitude=${lons.join(',')}`;
    const txt = await Engine.getText(url);
    let d = JSON.parse(txt);
    if (!Array.isArray(d)) d = [d];
    if (d.length !== GRID_N * GRID_N || !d[0].hourly) throw new Error(d.reason || 'Unexpected answer from the forecast service');
    grid = { box, at: Date.now() / 1000, time: d[0].hourly.time, cloud: d[0].hourly.time.map((_, h) => d.map(p => p.hourly.cloud_cover[h] ?? 0)) };
    gridKey = key;
    return grid;
  }

  function hourIndex(t) {
    if (!grid) return -1;
    return grid.time.findIndex(gt => gt <= t && t < gt + 3600);
  }

  // Draw hour h of the grid as a translucent overlay (white = cloud)
  function drawClouds(h, threshold) {
    if (!grid || !grid.cloud[h]) return;
    const W = 200, H = 200, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), img = g.createImageData(W, H), v = grid.cloud[h], n = GRID_N;
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--cloud').trim() || '#ffffff';
    const rgb = (ink.replace('#', '').match(/\w\w/g) || ['ff', 'ff', 'ff']).map(x => parseInt(x, 16));
    const vals = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const fj = y / (H - 1) * (n - 1), j0 = Math.min(n - 2, Math.floor(fj)), ty = fj - j0;
      for (let x = 0; x < W; x++) {
        const fi = x / (W - 1) * (n - 1), i0 = Math.min(n - 2, Math.floor(fi)), tx = fi - i0;
        const a = v[j0 * n + i0], b = v[j0 * n + i0 + 1], c = v[(j0 + 1) * n + i0], d = v[(j0 + 1) * n + i0 + 1];
        vals[y * W + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const val = vals[y * W + x], k = (y * W + x) * 4;
      const edge = x > 0 && y > 0 && (((val > threshold) !== (vals[y * W + x - 1] > threshold)) || ((val > threshold) !== (vals[(y - 1) * W + x] > threshold)));
      if (edge && ((x + y) >> 2) % 2) { img.data[k + 3] = 255; continue; } // dashed black edge of the clear area
      img.data[k] = rgb[0]; img.data[k + 1] = rgb[1]; img.data[k + 2] = rgb[2];
      img.data[k + 3] = Math.round(Math.min(1, val / 100) * 200);
    }
    g.putImageData(img, 0, 0);
    // stretch the lat/lon grid into Mercator by drawing it as an image overlay
    if (cloudOverlay) cloudOverlay.remove();
    cloudOverlay = L.imageOverlay(cv.toDataURL(), [[grid.box.s, grid.box.w], [grid.box.n, grid.box.e]], { opacity: 0.85, interactive: false }).addTo(map);
  }
  function clearClouds() { if (cloudOverlay) cloudOverlay.remove(); cloudOverlay = null; grid = null; gridKey = ''; }

  /* ---- find darker spots ----
     Reads the NASA night-lights tiles around you, estimates sky glow at each
     2 km cell (nearby lights add glow, falling off with distance^2.5), then
     suggests the darkest spots on land within the chosen radius. */
  function loadTile(z, x, y) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Night-lights map didn\u2019t load'));
      im.src = BM_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    });
  }
  async function findDarker(loc, radiusKm, onStatus) {
    const z = 8, T = 256, world = T * 2 ** z;
    const px = lon => (lon + 180) / 360 * world;
    const py = lat => (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * world;
    const mPerPx = 40075016 * Math.cos(loc.lat * Math.PI / 180) / world;
    const reach = (radiusKm + 45) * 1000 / mPerPx;                 // pixels to cover (radius + glow reach)
    const cx = px(loc.lon), cy = py(loc.lat);
    const x0 = Math.floor((cx - reach) / T), x1 = Math.floor((cx + reach) / T), y0 = Math.floor((cy - reach) / T), y1 = Math.floor((cy + reach) / T);
    onStatus('Reading night-lights map…');
    const cw = (x1 - x0 + 1) * T, ch = (y1 - y0 + 1) * T;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    const tiles = [];
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) tiles.push(loadTile(z, tx, ty).then(im => g.drawImage(im, (tx - x0) * T, (ty - y0) * T)));
    await Promise.all(tiles);
    let data;
    try { data = g.getImageData(0, 0, cw, ch).data; } catch (e) { throw new Error('This device blocked reading the night-lights map'); }
    // luminance on a coarse grid of ~2 km cells
    const cell = Math.max(1, Math.round(2000 / mPerPx)), gw = Math.ceil(cw / cell), gh = Math.ceil(ch / cell);
    const lum = new Float32Array(gw * gh);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const k = (y * cw + x) * 4, l = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
      lum[Math.floor(y / cell) * gw + Math.floor(x / cell)] += l;
    }
    const sorted = Array.from(lum).sort((a, b) => a - b), base = sorted[Math.floor(sorted.length * 0.2)];
    for (let i = 0; i < lum.length; i++) lum[i] = Math.max(0, lum[i] - base);
    onStatus('Working out sky glow…');
    await new Promise(r => setTimeout(r, 20));
    const cellKm = cell * mPerPx / 1000, R = Math.ceil(45 / cellKm);
    const glowAt = (gx, gy) => {
      let s = 0;
      for (let dy = -R; dy <= R; dy++) {
        const yy = gy + dy; if (yy < 0 || yy >= gh) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = gx + dx; if (xx < 0 || xx >= gw) continue;
          const v = lum[yy * gw + xx]; if (!v) continue;
          const d2 = (dx * dx + dy * dy) * cellKm * cellKm + 1;
          s += v / Math.pow(d2, 1.25);
        }
      }
      return s + 1;
    };
    const ox = x0 * T, oy = y0 * T;
    const toLatLon = (gx, gy) => {
      const X = ox + (gx + 0.5) * cell, Y = oy + (gy + 0.5) * cell;
      const lon = X / world * 360 - 180, n = Math.PI - 2 * Math.PI * Y / world;
      return [180 / Math.PI * Math.atan(Math.sinh(n)), lon];
    };
    const hx = Math.floor((cx - ox) / cell), hy = Math.floor((cy - oy) / cell);
    const here = glowAt(hx, hy);
    const cands = [];
    const step = Math.max(1, Math.round(4 / cellKm));
    for (let gy = 0; gy < gh; gy += step) for (let gx = 0; gx < gw; gx += step) {
      const ll = toLatLon(gx, gy), d = km([loc.lat, loc.lon], ll);
      if (d > radiusKm || d < 3) continue;
      cands.push({ ll, d, glow: glowAt(gx, gy) });
    }
    cands.sort((a, b) => a.glow - b.glow);
    // drop points in the sea, using elevation (Open-Meteo returns 0 m over water)
    onStatus('Checking which spots are on land…');
    const top = cands.slice(0, 40);
    try {
      const u = `https://api.open-meteo.com/v1/elevation?latitude=${top.map(c => c.ll[0].toFixed(4)).join(',')}&longitude=${top.map(c => c.ll[1].toFixed(4)).join(',')}`;
      const el = JSON.parse(await Engine.getText(u)).elevation || [];
      top.forEach((c, i) => { c.elev = el[i]; });
    } catch (e) { /* keep going without elevation */ }
    const picks = [];
    for (const c of top) {
      if (c.elev != null && c.elev <= 1) continue;
      if (picks.some(p => km(p.ll, c.ll) < radiusKm / 5)) continue;
      picks.push(c);
      if (picks.length === 5) break;
    }
    picks.forEach(p => { p.darker = here / p.glow; });
    spotLayer.clearLayers();
    picks.forEach((p, i) => {
      L.marker(p.ll, { icon: L.divIcon({ className: 'spot-ico', html: String(i + 1), iconSize: [26, 26] }) })
        .bindPopup(`<b>Darker spot ${i + 1}</b><br>About ${p.darker >= 1.5 ? Math.round(p.darker * 10) / 10 + '× darker sky than your location' : 'as dark as your location'}<br>${Math.round(p.d)} km away${p.elev != null ? ' · ' + Math.round(p.elev) + ' m high' : ''}<br><a href="${directions(p.ll[0], p.ll[1])}">Directions</a><br><span>Check access and safety before you go.</span>`)
        .addTo(spotLayer);
    });
    if (picks.length) map.fitBounds(L.latLngBounds([[loc.lat, loc.lon], ...picks.map(p => p.ll)]).pad(0.2));
    const near = DARK_SITES.map(s => ({ s, d: km([loc.lat, loc.lon], [s[2], s[3]]) })).sort((a, b) => a.d - b.d).slice(0, 3);
    return { picks, near, here };
  }

  const invalidate = () => map && map.invalidateSize();
  return { init, setLocation, setLights, setSites, loadClouds, drawClouds, clearClouds, hourIndex, findDarker, invalidate,
    get grid() { return grid; }, km, directions };
})();
