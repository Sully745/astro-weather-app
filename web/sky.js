/* Sky engine: where things are, what's up, shooting directions and the
   best time to capture an object. Positions use J2000 catalogue coordinates
   (fine for planning; precession is ~0.4° by now). Times are Unix seconds. */
'use strict';
const Sky = (() => {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const norm = a => ((a % 360) + 360) % 360;
  const d2000 = t => t / 86400 + 2440587.5 - 2451545.0;
  const lst = (t, lon) => norm(280.46061837 + 360.98564736629 * d2000(t) + lon);
  const OBL = 23.43928 * rad;

  function equToHor(ra, dec, t, lat, lon) {
    const H = (lst(t, lon) - ra) * rad, d = dec * rad, p = lat * rad;
    const sinAlt = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
    const alt = Math.asin(sinAlt);
    const az = Math.atan2(-Math.sin(H) * Math.cos(d), Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(H));
    return { alt: alt * deg, az: norm(az * deg) };
  }
  const eclToEqu = (x, y, z) => {
    const ye = y * Math.cos(OBL) - z * Math.sin(OBL), ze = y * Math.sin(OBL) + z * Math.cos(OBL);
    return { ra: norm(Math.atan2(ye, x) * deg), dec: Math.atan2(ze, Math.hypot(x, ye)) * deg, dist: Math.hypot(x, y, z) };
  };
  const sep = (ra1, de1, ra2, de2) => deg * Math.acos(Math.max(-1, Math.min(1,
    Math.sin(de1 * rad) * Math.sin(de2 * rad) + Math.cos(de1 * rad) * Math.cos(de2 * rad) * Math.cos((ra1 - ra2) * rad))));

  /* ---- Sun, Moon, planets ---- */
  function sunEqu(t) {
    const d = d2000(t), g = rad * norm(357.529 + 0.98560028 * d), q = norm(280.459 + 0.98564736 * d);
    const L = rad * norm(q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g));
    return eclToEqu(Math.cos(L), Math.sin(L), 0);
  }
  function moonEqu(t) {
    const T = d2000(t) / 36525;
    const s = (a, b) => Math.sin(rad * (a + b * T));
    const lam = rad * (218.32 + 481267.881 * T + 6.29 * s(135.0, 477198.87) - 1.27 * s(259.3, -413335.36)
      + 0.66 * s(235.7, 890534.22) + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03));
    const beta = rad * (5.13 * s(93.3, 483202.03) + 0.28 * s(228.2, 960400.87) - 0.28 * s(318.3, 6003.18) - 0.17 * s(217.6, -407332.20));
    return eclToEqu(Math.cos(beta) * Math.cos(lam), Math.cos(beta) * Math.sin(lam), Math.sin(beta));
  }
  function helio(el, T) {
    const a = el.a + el.da * T, e = el.e + el.de * T, I = (el.i + el.di * T) * rad;
    const L = el.L + el.dL * T, W = el.W + el.dW * T, N = el.N + el.dN * T;
    const M = norm(L - W) * rad, w = (W - N) * rad, O = N * rad;
    let E = M + e * Math.sin(M);
    for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
    return [(cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
      (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
      (sw * sI) * xp + (cw * sI) * yp];
  }
  function planetEqu(key, t) {
    const P = SKYDATA.planets, T = d2000(t) / 36525;
    const p = helio(P[key].el, T), e = helio(P.ter.el, T);
    const g = eclToEqu(p[0] - e[0], p[1] - e[1], p[2] - e[2]);
    const r = Math.hypot(...p);
    // rough apparent magnitude (no phase law beyond a simple term)
    const R = Math.hypot(...e), cosPh = (r * r + g.dist * g.dist - R * R) / (2 * r * g.dist);
    const ph = Math.acos(Math.max(-1, Math.min(1, cosPh))) * deg;
    // Mallama & Hilton (2018) phase laws, simplified (Saturn's rings ignored)
    const H = { mer: -0.613 + 6.328e-2 * ph - 1.6336e-3 * ph ** 2 + 3.3644e-5 * ph ** 3 - 3.4565e-7 * ph ** 4 + 1.6893e-9 * ph ** 5 - 3.0334e-12 * ph ** 6,
      ven: -4.384 - 1.044e-3 * ph + 3.687e-4 * ph ** 2 - 2.814e-6 * ph ** 3 + 8.938e-9 * ph ** 4,
      mar: -1.601 + 2.267e-2 * ph - 1.302e-4 * ph ** 2, jup: -9.395 - 3.7e-4 * ph + 6.16e-4 * ph ** 2,
      sat: -8.914, ura: -7.110, nep: -7.00 }[key];
    g.mag = H + 5 * Math.log10(r * g.dist);
    return g;
  }
  const PLANETS = [['mer', 'Mercury'], ['ven', 'Venus'], ['mar', 'Mars'], ['jup', 'Jupiter'], ['sat', 'Saturn'], ['ura', 'Uranus'], ['nep', 'Neptune']];

  /* ---- object index for search and listings ---- */
  const ALIASES = {
    'plough': 'C:UMa', 'big dipper': 'C:UMa', 'great bear': 'C:UMa', 'little dipper': 'C:UMi', 'seven sisters': 'D:M45',
    'pleiades': 'D:M45', 'andromeda galaxy': 'D:M31', 'orion nebula': 'D:M42', 'milky way': 'X:GC', 'galactic centre': 'X:GC',
    'galactic center': 'X:GC', 'milky way core': 'X:GC', 'pole star': 'S:Polaris', 'north star': 'S:Polaris',
    'dog star': 'S:Sirius', 'summer triangle': 'C:Cyg', 'w': 'C:Cas', 'hunter': 'C:Ori', 'swan': 'C:Cyg',
  };
  const ZODIAC_EN = { Ari: 'Aries (the Ram)', Tau: 'Taurus (the Bull)', Gem: 'Gemini (the Twins)', Cnc: 'Cancer (the Crab)', Leo: 'Leo (the Lion)',
    Vir: 'Virgo (the Maiden)', Lib: 'Libra (the Scales)', Sco: 'Scorpius (Scorpio)', Sgr: 'Sagittarius (the Archer)', Cap: 'Capricornus (Capricorn)',
    Aqr: 'Aquarius (the Water Bearer)', Psc: 'Pisces (the Fish)' };
  let INDEX = null;
  function index() {
    if (INDEX) return INDEX;
    const list = [];
    list.push({ id: 'M:moon', kind: 'moon', name: 'Moon', sub: 'Earth\u2019s moon' });
    for (const [k, n] of PLANETS) list.push({ id: 'P:' + k, kind: 'planet', key: k, name: n, sub: 'Planet' });
    list.push({ id: 'X:GC', kind: 'gc', name: 'Milky Way core', sub: 'Galactic centre, in Sagittarius', ra: 266.42, dec: -29.0, size: 30 });
    for (const c of SKYDATA.cons) {
      let size = 0;
      const pts = c.lines.flat();
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) size = Math.max(size, sep(pts[i][0], pts[i][1], pts[j][0], pts[j][1]));
      list.push({ id: 'C:' + c.id, kind: 'con', name: c.name, sub: c.z ? 'Zodiac constellation · ' + ZODIAC_EN[c.id] : 'Constellation',
        ra: c.ra, dec: c.dec, rank: c.rank, zodiac: c.z, lines: c.lines, size: Math.max(5, size) });
    }
    for (const s of SKYDATA.stars) if (s[3]) list.push({ id: 'S:' + s[3], kind: 'star', name: s[3], sub: `Star, magnitude ${s[2].toFixed(1)}${s[4] ? ' in ' + conName(s[4]) : ''}`, ra: s[0], dec: s[1], mag: s[2] });
    for (const d of SKYDATA.dso) list.push({ id: 'D:' + d[0], kind: 'dso', name: d[1] ? `${d[0]} \u00b7 ${d[1]}` : d[0], sub: `${d[2]}, mag ${d[3]}${d[6] ? ', ' + d[6] + '\u2032' : ''}`, ra: d[4], dec: d[5], mag: d[3] });
    INDEX = list;
    return list;
  }
  const conName = id => (SKYDATA.cons.find(c => c.id === id) || {}).name || id;
  const byId = id => index().find(o => o.id === id);

  // RA/Dec of any object at time t
  function position(o, t) {
    if (o.kind === 'planet') return planetEqu(o.key, t);
    if (o.kind === 'moon') return moonEqu(t);
    return { ra: o.ra, dec: o.dec, mag: o.mag };
  }
  const horiz = (o, t, loc) => { const p = position(o, t); return { ...p, ...equToHor(p.ra, p.dec, t, loc.lat, loc.lon) }; };

  function search(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    const list = index(), out = [];
    if (ALIASES[q]) { const a = byId(ALIASES[q]); if (a) out.push(a); }
    const mq = q.match(/^m\s*(\d{1,3})$/);
    for (const o of list) {
      if (out.includes(o)) continue;
      const n = o.name.toLowerCase();
      if ((mq && o.id === 'D:M' + mq[1]) || n.startsWith(q) || n.includes(' ' + q) || n.includes(q) || (o.kind === 'con' && o.id.toLowerCase() === 'c:' + q) || (o.zodiac && o.sub.toLowerCase().includes(q))) out.push(o);
      if (out.length >= 25) break;
    }
    const rank = { moon: 0, planet: 1, gc: 2, con: 3, dso: 4, star: 5 };
    return out.sort((a, b) => (a.name.toLowerCase() === q ? -1 : 0) - (b.name.toLowerCase() === q ? -1 : 0) || rank[a.kind] - rank[b.kind]);
  }

  const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const compass = az => COMPASS[Math.round(norm(az) / 22.5) % 16];
  const COMPASS_WORDS = { N: 'north', S: 'south', E: 'east', W: 'west', NE: 'north-east', NW: 'north-west', SE: 'south-east', SW: 'south-west',
    NNE: 'north-north-east', ENE: 'east-north-east', ESE: 'east-south-east', SSE: 'south-south-east', SSW: 'south-south-west', WSW: 'west-south-west', WNW: 'west-north-west', NNW: 'north-north-west' };
  const compassWords = az => COMPASS_WORDS[compass(az)];
  const altWords = a => a > 70 ? 'almost overhead' : a > 50 ? 'high up' : a > 30 ? 'halfway up the sky' : a > 15 ? 'low' : 'very low, near the horizon';

  /* ---- what's up at time t ---- */
  function whatsUp(t, loc) {
    const sun = equToHor(sunEqu(t).ra, sunEqu(t).dec, t, loc.lat, loc.lon);
    const moon = horiz(index()[0], t, loc);
    const res = { t, sunAlt: sun.alt, moon, planets: [], stars: [], cons: [], dso: [], gc: null };
    for (const o of index()) {
      if (o.kind === 'moon') continue;
      const h = horiz(o, t, loc);
      const item = { o, ...h };
      if (o.kind === 'planet' && h.alt > 3) res.planets.push(item);
      else if (o.kind === 'gc' && h.alt > 3) res.gc = item;
      else if (o.kind === 'star' && h.alt > 10 && o.mag <= 2.2) res.stars.push(item);
      else if (o.kind === 'con' && h.alt > 15 && (o.rank <= 2 || o.zodiac)) res.cons.push(item);
      else if (o.kind === 'dso' && h.alt > 20 && o.mag <= 7.5) res.dso.push(item);
    }
    res.planets.sort((a, b) => a.mag - b.mag);
    res.stars.sort((a, b) => a.o.mag - b.o.mag);
    res.cons.sort((a, b) => (b.o.zodiac - a.o.zodiac) || (a.o.rank - b.o.rank) || (b.alt - a.alt));
    res.dso.sort((a, b) => a.o.mag - b.o.mag);
    return res;
  }

  // Lens that fits an object of `size` degrees across, for a sensor (mm)
  function lensFor(sizeDeg, sensorW, sensorH) {
    const need = sizeDeg * 1.25; // breathing room around it
    // longest focal length whose short side still covers it
    const f = sensorH / (2 * Math.tan(need * rad / 2));
    return Math.max(8, Math.floor(f));
  }
  const fov = (f, w, h) => ({ w: 2 * Math.atan(w / (2 * f)) * deg, h: 2 * Math.atan(h / (2 * f)) * deg });

  /* ---- best time to capture an object over the next `days` nights ----
     ctx: { forecast (Engine format) or null, nights: number, clear threshold } */
  function bestTimes(o, loc, ctx, now) {
    const off = ctx.forecast ? ctx.forecast.off : 0;
    const f = ctx.forecast;
    const idx = new Map(); if (f) f.time.forEach((t, i) => idx.set(t, i));
    const lnow = now + off, today0 = lnow - ((lnow % 86400) + 86400) % 86400;
    const start0 = (((lnow % 86400) + 86400) % 86400 < 8 * 3600) ? today0 - 86400 : today0;
    const nights = [];
    const minAlt = o.kind === 'moon' || o.kind === 'planet' ? 10 : o.kind === 'gc' ? 5 : 20;
    for (let k = 0; k < (ctx.nights || 14); k++) {
      const n0 = start0 + k * 86400 + 16 * 3600 - off;
      let best = null;
      for (let s = 0; s < 16 * 4; s++) {
        const t = n0 + s * 900;
        if (t < now - 900) continue;
        const sunAlt = Engine.sunAlt(t, loc.lat, loc.lon);
        const dark = sunAlt < -18 ? 1 : sunAlt < -12 ? 0.7 : (o.kind === 'moon' || o.kind === 'planet') && sunAlt < -6 ? 0.5 : 0;
        if (!dark) continue;
        const h = horiz(o, t, loc);
        if (h.alt < minAlt) continue;
        const altF = Math.min(1, Math.sin(h.alt * rad) / Math.sin(55 * rad)); // less air to look through when high
        let moonF = 1, moonSep = null;
        if (o.kind !== 'moon') {
          const ms = Engine.moonState(t), mh = horiz(index()[0], t, loc);
          if (mh.alt > 0) {
            moonSep = sep(h.ra, h.dec, mh.ra, mh.dec);
            const faint = o.kind === 'dso' || o.kind === 'gc' ? 1 : o.kind === 'con' ? 0.6 : 0.15;
            moonF = 1 - faint * ms.illum * (moonSep < 30 ? 1 : moonSep < 60 ? 0.8 : 0.6);
          }
        }
        let cloud = null, cloudF = 1;
        if (f) {
          const hr = t - ((t + off) % 3600 + 3600) % 3600;
          const i = idx.get(hr);
          if (i != null && f.cloud_cover[i] != null) { cloud = f.cloud_cover[i]; cloudF = Math.pow(1 - cloud / 100, 1.5); }
        }
        const score = dark * altF * moonF * cloudF;
        if (!best || score > best.score) best = { t, alt: h.alt, az: h.az, score, cloud, moonSep, forecast: cloud != null };
      }
      if (best) nights.push(best);
    }
    // nights with a cloud forecast and nights without can't be ranked together fairly
    const rank = list => [...list].sort((a, b) => b.score - a.score);
    const top = rank(nights.filter(n => n.forecast)).slice(0, 3);
    const later = rank(nights.filter(n => !n.forecast)).slice(0, 2);
    return { nights, top, later };
  }

  /* ---- star chart (SVG) ----
     Zenith in the middle, horizon round the edge, north at the top and east
     on the left: how the sky looks lying on your back with your head north. */
  function chartSVG(t, loc, opts = {}) {
    const S = opts.size || 340, c = S / 2, R = S / 2 - 16;
    const P = (alt, az) => { const r = R * (90 - alt) / 90, a = az * rad; return [c - r * Math.sin(a), c - r * Math.cos(a)]; };
    let s = `<svg viewBox="0 0 ${S} ${S}" width="100%" role="img" aria-label="Sky chart" class="skychart">`;
    s += `<circle cx="${c}" cy="${c}" r="${R}" fill="var(--sky)" stroke="var(--line)"/>`;
    for (const a of [30, 60]) s += `<circle cx="${c}" cy="${c}" r="${R * (90 - a) / 90}" fill="none" stroke="var(--line)" stroke-dasharray="2 4"/>`;
    const hl = opts.highlight;
    for (const con of SKYDATA.cons) {
      const on = hl === 'C:' + con.id;
      for (const seg of con.lines) {
        let d = '', pen = false;
        for (const [ra, dec] of seg) {
          const h = equToHor(ra, dec, t, loc.lat, loc.lon);
          if (h.alt < 0) { pen = false; continue; }
          const [x, y] = P(h.alt, h.az);
          d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); pen = true;
        }
        if (d) s += `<path d="${d}" fill="none" stroke="${on ? 'var(--acc)' : 'var(--cline)'}" stroke-width="${on ? 2.2 : 0.8}"/>`;
      }
    }
    for (const st of SKYDATA.stars) {
      if (st[2] > 4.2) break;
      const h = equToHor(st[0], st[1], t, loc.lat, loc.lon);
      if (h.alt < 0) continue;
      const [x, y] = P(h.alt, h.az);
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(0.6, 3 - st[2] * 0.55).toFixed(2)}" fill="var(--star)"/>`;
    }
    for (const it of opts.labels || []) {
      if (it.alt < 0) continue;
      const [x, y] = P(it.alt, it.az);
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${it.r || 4}" fill="${it.color || 'var(--acc)'}"/>`
        + `<text x="${(x + 7).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="11" fill="var(--star)">${it.label}</text>`;
    }
    for (const [lab, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
      const [x, y] = P(-8, az);
      s += `<text x="${x}" y="${y + 4}" font-size="13" font-weight="700" text-anchor="middle" fill="var(--dim)">${lab}</text>`;
    }
    return s + '</svg>';
  }

  // Constellation as it appears from the ground, for shooting cards
  function conSVG(o, t, loc, size = 150) {
    const pts = o.lines.flat().map(([ra, dec]) => equToHor(ra, dec, t, loc.lat, loc.lon));
    const ca = pts.reduce((a, p) => a + p.alt, 0) / pts.length;
    let az0 = pts[0].az;
    const ux = p => { let d = p.az - az0; d = ((d + 540) % 360) - 180; return d * Math.cos(ca * rad); };
    const xs = pts.map(ux), ys = pts.map(p => p.alt);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const sc = (size - 20) / Math.max(maxx - minx, maxy - miny, 1);
    const X = p => 10 + (ux(p) - minx) * sc + ((size - 20) - (maxx - minx) * sc) / 2;
    const Y = p => size - 10 - (p.alt - miny) * sc - ((size - 20) - (maxy - miny) * sc) / 2;
    let s = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><rect width="${size}" height="${size}" rx="12" fill="var(--sky)"/>`;
    for (const seg of o.lines) {
      const ps = seg.map(([ra, dec]) => equToHor(ra, dec, t, loc.lat, loc.lon));
      s += `<path d="${ps.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p).toFixed(1)).join('')}" fill="none" stroke="var(--acc)" stroke-width="1.6"/>`;
      for (const p of ps) s += `<circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="2.2" fill="var(--star)"/>`;
    }
    return s + `<text x="${size - 8}" y="${size - 6}" font-size="10" text-anchor="end" fill="var(--dim)">ground \u2193</text></svg>`;
  }

  return { equToHor, sunEqu, moonEqu, planetEqu, horiz, position, index, byId, search, whatsUp, compass, compassWords,
    altWords, lensFor, fov, bestTimes, chartSVG, conSVG, sep, conName };
})();
