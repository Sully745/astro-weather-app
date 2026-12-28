/* Camera database and the astrophotography settings calculator.
   Sensor sizes and resolutions are the published specs (rounded).
   "inv" = how ISO-invariant the sensor is (2 = very, 1 = partly, 0 = not),
   which changes how high it's worth pushing ISO. */
'use strict';
const Camera = (() => {
  // [name, brand, sensorW mm, sensorH mm, megapixels, max useful ISO, inv, notes]
  const DB = [
    ['Canon EOS 2000D / Rebel T7', 'canon', 22.3, 14.9, 24.1, 6400, 0],
    ['Canon EOS 4000D / Rebel T100', 'canon', 22.3, 14.9, 18, 6400, 0],
    ['Canon EOS 1300D / Rebel T6', 'canon', 22.3, 14.9, 18, 6400, 0],
    ['Canon EOS 600D / Rebel T3i', 'canon', 22.3, 14.9, 18, 3200, 0],
    ['Canon EOS 700D / Rebel T5i', 'canon', 22.3, 14.9, 18, 3200, 0],
    ['Canon EOS 750D / 760D', 'canon', 22.3, 14.9, 24.2, 6400, 0],
    ['Canon EOS 800D / Rebel T7i', 'canon', 22.3, 14.9, 24.2, 6400, 1],
    ['Canon EOS 250D / Rebel SL3', 'canon', 22.3, 14.9, 24.1, 6400, 1],
    ['Canon EOS 80D', 'canon', 22.5, 15.0, 24.2, 6400, 1],
    ['Canon EOS 90D', 'canon', 22.3, 14.8, 32.5, 6400, 1],
    ['Canon EOS 7D Mark II', 'canon', 22.4, 15.0, 20.2, 6400, 0],
    ['Canon EOS 6D', 'canon', 35.8, 23.9, 20.2, 6400, 0],
    ['Canon EOS 6D Mark II', 'canon', 35.9, 24.0, 26.2, 6400, 0],
    ['Canon EOS 5D Mark III', 'canon', 36, 24, 22.3, 6400, 0],
    ['Canon EOS 5D Mark IV', 'canon', 36, 24, 30.4, 6400, 1],
    ['Canon EOS RP', 'canon', 35.9, 24.0, 26.2, 6400, 1],
    ['Canon EOS R', 'canon', 36, 24, 30.3, 6400, 1],
    ['Canon EOS Ra (astro)', 'canon', 36, 24, 30.3, 6400, 1, 'Astro model: passes more red hydrogen-alpha light, so emission nebulae show strongly.'],
    ['Canon EOS R6 / R6 Mark II', 'canon', 35.9, 23.9, 20.1, 12800, 2],
    ['Canon EOS R5', 'canon', 36, 24, 45, 6400, 2],
    ['Canon EOS R8', 'canon', 36, 24, 24.2, 12800, 2],
    ['Canon EOS R10', 'canon', 22.3, 14.8, 24.2, 6400, 1],
    ['Canon EOS R7', 'canon', 22.3, 14.8, 32.5, 6400, 1],
    ['Canon EOS R50 / R100', 'canon', 22.3, 14.9, 24.1, 6400, 1],
    ['Nikon D3200 / D3300 / D3400', 'nikon', 23.2, 15.4, 24.2, 3200, 1],
    ['Nikon D3500', 'nikon', 23.5, 15.6, 24.2, 6400, 2],
    ['Nikon D5300 / D5500 / D5600', 'nikon', 23.5, 15.6, 24.2, 6400, 2],
    ['Nikon D7200', 'nikon', 23.5, 15.6, 24.2, 6400, 2],
    ['Nikon D7500', 'nikon', 23.5, 15.7, 20.9, 6400, 2],
    ['Nikon D500', 'nikon', 23.5, 15.7, 20.9, 6400, 2],
    ['Nikon D610 / D600', 'nikon', 35.9, 24.0, 24.3, 6400, 2],
    ['Nikon D750', 'nikon', 35.9, 24.0, 24.3, 6400, 2],
    ['Nikon D780', 'nikon', 35.9, 23.9, 24.5, 6400, 2],
    ['Nikon D810 / D810A', 'nikon', 35.9, 24.0, 36.3, 6400, 2, 'The D810A is the astro version: extra hydrogen-alpha sensitivity and long-exposure modes up to 15 minutes.'],
    ['Nikon D850', 'nikon', 35.9, 23.9, 45.7, 6400, 2],
    ['Nikon Z5', 'nikon', 35.9, 23.9, 24.3, 6400, 2],
    ['Nikon Z6 / Z6 II', 'nikon', 35.9, 23.9, 24.5, 12800, 2],
    ['Nikon Z6 III', 'nikon', 35.9, 23.9, 24.5, 12800, 2],
    ['Nikon Z7 / Z7 II', 'nikon', 35.9, 23.9, 45.7, 6400, 2],
    ['Nikon Z8 / Z9', 'nikon', 35.9, 23.9, 45.7, 6400, 2],
    ['Nikon Zf', 'nikon', 35.9, 23.9, 24.5, 12800, 2],
    ['Nikon Z50 / Z fc / Z30', 'nikon', 23.5, 15.7, 20.9, 6400, 2],
    ['Sony A6000 / A6100', 'sony', 23.5, 15.6, 24.2, 6400, 2],
    ['Sony A6400 / A6600', 'sony', 23.5, 15.6, 24.2, 6400, 2],
    ['Sony A6700 / ZV-E10 II', 'sony', 23.3, 15.5, 26, 6400, 2],
    ['Sony A7 II', 'sony', 35.8, 23.9, 24.3, 6400, 1],
    ['Sony A7 III', 'sony', 35.6, 23.8, 24.2, 6400, 2],
    ['Sony A7 IV', 'sony', 35.9, 23.9, 33, 6400, 2],
    ['Sony A7C / A7C II', 'sony', 35.6, 23.8, 24.2, 6400, 2],
    ['Sony A7R III / A7R IV / A7R V', 'sony', 35.7, 23.8, 42.4, 6400, 2],
    ['Sony A7S II / A7S III', 'sony', 35.6, 23.8, 12.1, 25600, 2],
    ['Sony A1', 'sony', 35.9, 24.0, 50.1, 6400, 2],
    ['Fujifilm X-T3 / X-T4 / X-T30', 'fuji', 23.5, 15.6, 26.1, 6400, 2],
    ['Fujifilm X-T5 / X-H2 / X-T50', 'fuji', 23.5, 15.6, 40.2, 6400, 2],
    ['Fujifilm X-S10 / X-S20', 'fuji', 23.5, 15.6, 26.1, 6400, 2],
    ['Fujifilm X-T2 / X-T20', 'fuji', 23.6, 15.6, 24.3, 6400, 2],
    ['OM System OM-1 / OM-5', 'om', 17.4, 13.0, 20.4, 6400, 1],
    ['Olympus OM-D E-M10 III / IV', 'om', 17.3, 13.0, 16.1, 3200, 1],
    ['Olympus OM-D E-M5 III / E-M1 III', 'om', 17.4, 13.0, 20.4, 3200, 1],
    ['Panasonic Lumix G9 / GH5 / G80', 'panasonic', 17.3, 13.0, 20.3, 3200, 1],
    ['Panasonic Lumix S5 / S5 II', 'panasonic', 35.6, 23.8, 24.2, 12800, 2],
    ['Pentax K-1 / K-1 II', 'pentax', 35.9, 24.0, 36.4, 6400, 2],
    ['Pentax K-3 III / KP / K-70', 'pentax', 23.5, 15.6, 24, 6400, 2],
  ];
  const GENERIC = [
    ['Other full frame camera', 'other', 36, 24, 24, 6400, 1],
    ['Other APS-C camera (1.5× crop)', 'other', 23.5, 15.6, 24, 6400, 1],
    ['Other APS-C camera (Canon 1.6× crop)', 'other', 22.3, 14.9, 24, 6400, 0],
    ['Other Micro Four Thirds camera', 'other', 17.3, 13.0, 20, 3200, 1],
    ['Other 1-inch sensor camera', 'other', 13.2, 8.8, 20, 3200, 1],
  ];
  const ALL = [...DB, ...GENERIC].map(r => ({ name: r[0], brand: r[1], w: r[2], h: r[3], mp: r[4], isoMax: r[5], inv: r[6], note: r[7] || '' }));

  const find = name => ALL.find(c => c.name === name) || null;
  function match(q) {
    q = q.trim().toLowerCase().replace(/eos|lumix|om-d|olympus|fujifilm|alpha|α/g, '').replace(/\s+/g, ' ').trim();
    if (!q) return ALL.slice(0, 12);
    const words = q.split(' ');
    return ALL.filter(c => { const n = c.name.toLowerCase(); return words.every(w => n.includes(w)); }).slice(0, 12);
  }
  const pitch = c => 1000 * Math.sqrt((c.w * c.h) / (c.mp * 1e6)); // µm
  const crop = c => 43.27 / Math.hypot(c.w, c.h);

  // Brand-specific menu names for the settings worth changing
  const MENUS = {
    canon: { nr: 'Long exp. noise reduction → Off, and High ISO speed NR → Off', extra: 'Auto Lighting Optimizer → Off · Highlight tone priority → Off', view: 'Live View, then the magnify button (10×) on a bright star to focus', is: 'Lens IS switch → OFF on a tripod', bulb: 'Mode dial to M (or B for over 30 s)' },
    nikon: { nr: 'Long exposure NR → Off, High ISO NR → Off', extra: 'Active D-Lighting → Off · Exposure delay mode → 1 s', view: 'Live View, zoom in (+) on a bright star to focus', is: 'VR → OFF on a tripod', bulb: 'Mode dial to M (Bulb/Time is past 30 s)' },
    sony: { nr: 'Long Exposure NR → Off, High ISO NR → Off', extra: 'DRO/Auto HDR → Off · Bright Monitoring (custom button) helps framing', view: 'Focus Magnifier on a bright star', is: 'SteadyShot → Off on a tripod', bulb: 'Mode dial to M, shutter to BULB past 30 s' },
    fuji: { nr: 'Long exposure NR → Off, Noise Reduction → −4', extra: 'Dynamic Range → DR100 · Natural Live View → On', view: 'Focus Check (press the rear dial) on a bright star', is: 'IS Mode → Off on a tripod', bulb: 'Shutter dial to T or B for long exposures' },
    om: { nr: 'Noise Reduction → Off, Noise Filter → Off', extra: 'Starry Sky AF can focus on stars for you · Live Composite is great for star trails', view: 'Magnify on a bright star (or Starry Sky AF)', is: 'Image Stabilizer → Off on a tripod', bulb: 'M mode, or B for Live Time / Live Composite' },
    panasonic: { nr: 'Long Shtr NR → Off', extra: 'i.Dynamic → Off', view: 'MF Assist magnify on a bright star (some models have Starry Sky AF)', is: 'Stabilizer → Off on a tripod', bulb: 'M mode, T (Time) for long exposures' },
    pentax: { nr: 'Slow Shutter Speed NR → Off, High-ISO NR → Off', extra: 'Astrotracer (with GPS unit, or built in on some) moves the sensor to follow stars for 1–5 min', view: 'Live View magnify on a bright star · Night vision red LCD on', is: 'Shake Reduction → Off (unless using Astrotracer)', bulb: 'M mode, B for Bulb' },
    other: { nr: 'Long exposure noise reduction → Off', extra: 'Any dynamic-range or auto-contrast feature → Off', view: 'Live view, zoom in on a bright star to focus', is: 'Image stabilisation → Off on a tripod', bulb: 'Manual (M) mode' },
  };

  const TARGETS = {
    milkyway: { name: 'Milky Way / landscape', ev: -7.5, kind: 'wide' },
    stars: { name: 'Stars & constellations', ev: -7, kind: 'wide' },
    trails: { name: 'Star trails', ev: -6, kind: 'trails' },
    deepsky: { name: 'Galaxies & nebulae (deep sky)', ev: -8, kind: 'deep' },
    moon: { name: 'The Moon', kind: 'moon' },
    planets: { name: 'Planets', kind: 'planet' },
    meteors: { name: 'Meteor shower', ev: -7, kind: 'wide' },
  };
  // Sky darkness: how much brighter than a pristine sky (in stops)
  const SKIES = { dark: ['Dark site (rural, no lights)', 0], rural: ['Countryside with some glow', 0.7], suburb: ['Suburbs', 1.7], city: ['Town or city', 2.7] };

  const STOPS = [1, 1.2, 1.4, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 16, 22];
  const ISOS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000, 25600];
  const SHUT = [1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 13, 15, 20, 25, 30];
  const nearest = (arr, v) => arr.reduce((a, b) => Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a);
  const floorTo = (arr, v) => [...arr].reverse().find(x => x <= v * 1.001) || arr[0];
  const fmtShutter = s => s >= 1 ? (Math.round(s * 10) / 10) + ' s' : '1/' + Math.round(1 / s) + ' s';

  /* inputs: { cam, focal, aperture, exposure (s, optional), tripod, tracker, target, sky, dec (target declination),
               moonIllum, moonUp, dewRisk, stabilised } */
  function recommend(x) {
    const c = x.cam, f = Math.max(4, +x.focal || 24), N = Math.max(0.95, +x.aperture || 2.8);
    const p = pitch(c), cf = crop(c), T = TARGETS[x.target] || TARGETS.milkyway;
    const B = MENUS[c.brand] || MENUS.other;
    const decF = 1 / Math.max(0.25, Math.cos((x.dec || 0) * Math.PI / 180));
    const out = { warnings: [], steps: [], lines: [], fov: null };
    const fw = 2 * Math.atan(c.w / (2 * f)) * 180 / Math.PI, fh = 2 * Math.atan(c.h / (2 * f)) * 180 / Math.PI;
    out.fov = `${fw.toFixed(1)}° × ${fh.toFixed(1)}°`;
    out.crop = cf; out.pitch = p;
    const arcsecPx = 206.265 * p / f;
    // longest exposure before stars trail visibly
    const npf = (35 * N + 30 * p) / f * decF;          // NPF rule (sharp at 100% view)
    const r500 = 500 / (f * cf) * decF;                // classic 500 rule (fine for web/phone viewing)
    const trailPx = s => (15 * s / decF) / arcsecPx;   // star drift in pixels

    if (T.kind === 'moon') {
      const lit = x.moonIllum ?? 1;
      // Looney 11: f/11, 1/ISO at full; crescent needs ~2 more stops
      const extra = lit > 0.85 ? 0 : lit > 0.45 ? 1 : 2;
      const iso = 200;
      const a = Math.max(N, 8);
      const shut = nearest(SHUT, (1 / iso) * (a / 11) ** 2 * 2 ** extra);
      out.settings = { Mode: 'Manual (M)', Aperture: 'f/' + a, Shutter: fmtShutter(shut), ISO: String(iso), Focus: 'Manual, on the Moon\u2019s edge', 'White balance': 'Daylight (5200 K)' };
      out.lines.push(`The Moon is sunlit, so it needs daylight-style settings (the "Looney 11" rule). At ${Math.round(f * cf)} mm equivalent it fills ${(0.52 / fh * 100).toFixed(0)}% of the frame height.`);
      if (!x.tripod && shut < 1 / (f * cf)) out.warnings.push('Handheld: shutter is slower than 1/focal length, so raise ISO or brace the camera.');
      out.lines.push('Take a burst of 20–50 shots and stack the sharpest for a cleaner result.');
      out.steps = [B.view.replace('a bright star', 'the Moon\u2019s edge'), B.is.replace('on a tripod', x.tripod ? 'on a tripod' : '(leave it ON handheld)'), 'Shoot RAW; underexpose slightly so the bright areas keep detail'];
      return out;
    }
    if (T.kind === 'planet') {
      out.settings = { Mode: 'Manual (M), video crop/zoom mode if your camera has it', Aperture: 'f/' + Math.max(N, 5.6), Shutter: '1/60–1/250 s', ISO: '400–1600', Focus: 'Manual, on the planet itself' };
      out.lines.push(`At ${f} mm a planet is only a few pixels wide (Jupiter ≈ ${Math.max(1, (45 / arcsecPx)).toFixed(0)} px). Use your longest lens, ideally 300 mm+, or a telescope adapter.`);
      out.lines.push('Record 30–60 s of video or a long burst, then stack the sharpest frames. This is "lucky imaging".');
      if (!x.tripod) out.warnings.push('Planets need a tripod; at long focal lengths any shake blurs them.');
      out.steps = [B.view.replace('a bright star', 'the planet'), B.is, 'Wait until the planet is as high as possible for steadier air'];
      return out;
    }

    // night-sky targets
    if (!x.tripod && !x.tracker) {
      const hh = 1 / (f * cf) * (x.stabilised ? 8 : 1);
      out.warnings.push(`Handheld, the slowest safe shutter is about ${fmtShutter(hh)}. That's far too short for stars: they'll come out dark and noisy. Use a tripod, or rest the camera on something solid with the 2-second timer.`);
    }
    let maxExp;
    if (x.tracker) {
      maxExp = f <= 50 ? 180 : f <= 135 ? 120 : 60;
      out.lines.push(`With a star tracker, ${maxExp} s at ${f} mm is a safe starting point, depending on how well it's polar-aligned. Check the stars at 100% and shorten if they're trailing.`);
    } else if (T.kind === 'trails') {
      maxExp = 30;
      out.lines.push('For star trails, take many back-to-back 30-second shots (continuous drive, 1 s gap) for 30–120 minutes, then stack them for the trails.');
    } else {
      maxExp = Math.min(30, npf);
      out.lines.push(`Longest exposure before stars trail: ${fmtShutter(npf)} for pin-sharp stars (NPF rule), or ${fmtShutter(r500)} if you only view small (500 rule). Pointing nearer the pole star lets you go longer.`);
    }
    let shutter = floorTo(SHUT.filter(s => s >= 1), maxExp) || 1;
    if (x.tracker) shutter = maxExp;
    if (x.exposure) {
      const want = +x.exposure;
      if (!x.tracker && T.kind !== 'trails' && want > npf * 1.05) {
        out.warnings.push(`${fmtShutter(want)} is longer than the ${fmtShutter(npf)} limit: stars will trail by about ${trailPx(want).toFixed(0)} pixels. Shorten it, use a wider lens, or use a tracker.`);
      }
      shutter = want;
    }
    // exposure: sky brightness sets the target (in EV at ISO 100)
    const skyStops = (SKIES[x.sky] || SKIES.dark)[1] + (x.moonUp ? 3 * (x.moonIllum || 0) : 0);
    const targetEV = T.ev + skyStops;
    const a = STOPS.find(s => s >= N - 0.01) || N;
    const ev100 = Math.log2(a * a / shutter);
    let iso = 100 * 2 ** (ev100 - targetEV);
    // ISO-invariant sensors don't gain from very high ISO; others need it to beat read noise
    const sweet = c.inv === 2 ? 1600 : c.inv === 1 ? 3200 : 3200;
    const cap = Math.min(c.isoMax, c.inv === 2 ? 3200 : 6400);
    let note = '';
    if (iso > cap) { note = `The ideal brightness needs ISO ${Math.round(iso)}, above what this camera handles cleanly, so this uses ISO ${cap} and you brighten in editing (or stack more frames).`; iso = cap; }
    if (c.inv === 2 && iso > sweet && iso <= cap) note = 'This sensor is ISO-invariant: going above ISO 1600–3200 mostly clips highlights without less noise. Brightening in editing works just as well.';
    iso = Math.max(400, nearest(ISOS, iso));
    if (note) out.lines.push(note);
    if (T.kind === 'deep' && !x.tracker) out.warnings.push('Galaxies and nebulae are faint. Without a tracker, plan on 100–300 short frames to stack, and use the longest lens that keeps stars sharp.');
    if (a > 4 && T.kind !== 'trails') out.warnings.push(`f/${a} is slow for night sky work. Open the lens as wide as it goes (f/2.8 or wider is ideal).`);
    const frames = T.kind === 'deep' ? (x.tracker ? '40–80' : '150–300') : T.kind === 'trails' ? '60–240' : '15–30';
    out.settings = {
      Mode: B.bulb, Aperture: 'f/' + a + (a <= 2 ? ' (stop down to f/2.2–2.8 if the corners look smeared)' : ''),
      Shutter: fmtShutter(shutter), ISO: String(iso), 'White balance': '3900 K (or Auto, then fix in RAW)',
      Focus: 'Manual, at infinity, checked on a bright star', 'File type': 'RAW', Frames: frames + ' for stacking',
    };
    out.steps = [B.view, B.is, B.nr + ' (take 15–20 dark frames instead, for stacking)', B.extra,
      'Use the 2-second timer or a remote so pressing the button doesn\u2019t shake the camera'];
    if (x.dewRisk) out.steps.push('Dew is likely tonight: use a lens heater or hand warmer band, and check the front element every 20 minutes');
    out.lines.push(`Your setup sees ${out.fov} of sky (crop factor ${cf.toFixed(2)}, ${p.toFixed(1)} µm pixels).`);
    if (c.note) out.lines.push(c.note);
    return out;
  }

  return { ALL, find, match, recommend, TARGETS, SKIES, pitch, crop };
})();
