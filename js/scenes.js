/* Blue Snapper website: canvas scenes. Each scene is {resize(), frame(t, dt, p)}; site.js drives them.
   Real data (globe relief, currents, sound-speed section, profiles, spectrograms) comes from js/data.js,
   built from the library by tools/build_assets.py. Scenes marked "illustration" are drawn from formulas. */
(function () {
  'use strict';
  const D = window.BS_DATA;
  const D2R = Math.PI / 180, TAU = Math.PI * 2;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const eOut = t => 1 - Math.pow(1 - t, 3);
  const eIO = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SMALL = matchMedia('(max-width: 640px)');
  const fmt = (x, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const C = { ink: '#e8edf2', ink2: '#9ba7b4', ink3: '#5f6b78', line: 'rgba(255,255,255,.08)', line2: 'rgba(255,255,255,.16)',
    blue: '#3d9bff', cyan: '#8fdcff', amber: '#ffb547', red: '#ff4f4f', bg: '#04060a', bg1: '#080c12' };
  const SANS = '"Inter", system-ui, "Segoe UI", sans-serif';
  const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
  const font = (px, w = 400, mono = false) => `${w} ${px}px ${mono ? MONO : SANS}`;

  function bytes(s, Type) {
    const bin = atob(s), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Type(u.buffer);
  }
  function fit(cv, maxDpr = 2) {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return { W: r.width, H: r.height, dpr };
  }
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function img(src) { const i = new Image(); i.decoding = 'async'; i.src = src; return i; }
  const MAGMA = [[0, '#000004'], [.13, '#1c1044'], [.25, '#4f127b'], [.38, '#812581'], [.5, '#b5367a'], [.63, '#e55964'], [.75, '#fb8761'], [.88, '#fec287'], [1, '#fcfdbf']];
  function grad(ctx, x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function ramp(stops) {                          // stops [[t, '#hex']] -> f(t) -> [r, g, b]
    const S = stops.map(([t, h]) => [t, hexRgb(h)]);
    return t => {
      t = clamp(t, 0, 1);
      let i = 1; while (i < S.length - 1 && S[i][0] < t) i++;
      const [t0, a] = S[i - 1], [t1, b] = S[i], u = (t - t0) / (t1 - t0 || 1);
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    };
  }

  /* ================================================================ relief (GEBCO 2026, 0.5 degree) */
  const Relief = (() => {
    const G = D.globe, NW = G.w, NH = G.h;
    let rgb = null, elev = null;
    const hi = { rgb: null, w: NW * 2, h: NH * 2, lat0: G.lat0 + G.step / 4, lon0: G.lon0 - G.step / 4, step: G.step / 2 };
    const ocean = ramp([[0, '#195080'], [0.1, '#144572'], [0.3, '#0e3459'], [0.55, '#0a2442'], [0.8, '#06172c'], [1, '#030c18']]);
    const land = ramp([[0, '#15181c'], [0.3, '#1b1f24'], [0.7, '#24282d'], [1, '#34383d']]);
    const ready = new Promise(res => {
      const im = img(G.png);
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = NW; c.height = NH;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
        const px = x.getImageData(0, 0, NW, NH).data;
        elev = new Float32Array(NW * NH);
        for (let i = 0; i < NW * NH; i++) {
          const v = px[i * 4];
          elev[i] = v <= 180 ? -11000 * Math.pow((v - 1) / 179, 2) : 6500 * Math.pow((v - 181) / 74, 2);
        }
        rgb = new Uint8ClampedArray(NW * NH * 3);
        const L = [-1, 1, 1.4], Ln = Math.hypot(...L), lx = L[0] / Ln, ly = L[1] / Ln, lz = L[2] / Ln;
        for (let r = 0; r < NH; r++) {
          const lat = G.lat0 - r * G.step, dx = 55600 * Math.max(0.05, Math.cos(lat * D2R)), dy = 55600;
          for (let c2 = 0; c2 < NW; c2++) {
            const i = r * NW + c2, e = elev[i];
            const eE = elev[r * NW + (c2 + 1) % NW], eW = elev[r * NW + (c2 + NW - 1) % NW];
            const eN = elev[Math.max(0, r - 1) * NW + c2], eS = elev[Math.min(NH - 1, r + 1) * NW + c2];
            const ex = e < 0 ? 22 : 8;
            const nx = -(eE - eW) / (2 * dx) * ex, ny = -(eN - eS) / (2 * dy) * ex, nn = Math.hypot(nx, ny, 1);
            const s = (nx * lx + ny * ly + lz) / nn;
            const f = e < 0 ? clamp(1 + 1.7 * (s - lz), 0.35, 1.7) : clamp(1 + 1.2 * (s - lz), 0.55, 1.5);
            const col = e < 0 ? ocean(Math.sqrt(-e / 6500)) : land(Math.sqrt(e / 5000));
            rgb[i * 3] = col[0] * f; rgb[i * 3 + 1] = col[1] * f; rgb[i * 3 + 2] = col[2] * f;
          }
        }
        // 2x bilinear copy for the globe (sampled nearest per frame: smooth coasts without a bigger download)
        const h2 = new Uint8ClampedArray(hi.w * hi.h * 3);
        for (let r = 0; r < hi.h; r++) {
          const fr = clamp((r + 0.5) / 2 - 0.5, 0, NH - 1.001), r0 = fr | 0, a = fr - r0;
          for (let c2 = 0; c2 < hi.w; c2++) {
            const fc = (c2 + 0.5) / 2 - 0.5, cf = Math.floor(fc), b = fc - cf, c0 = (cf + NW) % NW, c1 = (c0 + 1) % NW, o = (r * hi.w + c2) * 3;
            for (let k = 0; k < 3; k++) {
              h2[o + k] = (rgb[(r0 * NW + c0) * 3 + k] * (1 - b) + rgb[(r0 * NW + c1) * 3 + k] * b) * (1 - a) +
                (rgb[((r0 + 1) * NW + c0) * 3 + k] * (1 - b) + rgb[((r0 + 1) * NW + c1) * 3 + k] * b) * a;
            }
          }
        }
        hi.rgb = h2;
        res();
      };
    });
    function elevAt(lat, lon) {                    // nearest texel
      if (!elev) return NaN;
      const r = clamp(Math.round((G.lat0 - lat) / G.step), 0, NH - 1);
      const c = ((Math.round((lon - G.lon0) / G.step) % NW) + NW) % NW;
      return elev[r * NW + c];
    }
    // draw an equirectangular (or any inverse-projected) view into ctx; inv(px, py) -> [lat, lon] | null
    function paint(ctx, w, h, inv, dim = 1) {
      if (!(w >= 1 && h >= 1)) return;                // element not laid out yet (zero size)
      const id = ctx.createImageData(w, h), d = id.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const ll = inv(x + 0.5, y + 0.5), o = (y * w + x) * 4;
        if (!ll) { d[o + 3] = 0; continue; }
        let fr = (G.lat0 - ll[0]) / G.step, fc = (ll[1] - G.lon0) / G.step;
        fr = clamp(fr, 0, NH - 1.001);
        const r0 = fr | 0, a = fr - r0;
        const cf = Math.floor(fc), b = fc - cf, c0 = ((cf % NW) + NW) % NW, c1 = (c0 + 1) % NW;
        for (let k = 0; k < 3; k++) {
          const v00 = rgb[(r0 * NW + c0) * 3 + k], v01 = rgb[(r0 * NW + c1) * 3 + k];
          const v10 = rgb[((r0 + 1) * NW + c0) * 3 + k], v11 = rgb[((r0 + 1) * NW + c1) * 3 + k];
          d[o + k] = ((v00 * (1 - b) + v01 * b) * (1 - a) + (v10 * (1 - b) + v11 * b) * a) * dim;
        }
        d[o + 3] = 255;
      }
      ctx.putImageData(id, 0, 0);
    }
    return { ready, elevAt, paint, hi, get rgb() { return rgb; }, NW, NH, G };
  })();

  /* ================================================================ currents (GDP 15 m, 1 degree) */
  const Cur = (() => {
    const K = D.currents, U = bytes(K.u, Int8Array), V = bytes(K.v, Int8Array);
    const valid = [];
    for (let i = 0; i < U.length; i++) if (U[i] !== K.nodata && V[i] !== K.nodata) valid.push(i);
    function at(lat, lon) {                         // nearest cell -> [u, v] m/s or null
      const r = Math.round(K.lat0 - lat);
      if (r < 0 || r >= K.h) return null;
      const c = ((Math.round(lon - K.lon0) % K.w) + K.w) % K.w, i = r * K.w + c;
      if (U[i] === K.nodata || V[i] === K.nodata) return null;
      return [U[i] * K.scale, V[i] * K.scale];
    }
    function bil(lat, lon) {                        // bilinear, null if any corner is missing
      const fr = K.lat0 - lat, r0 = Math.floor(fr), a = fr - r0;
      if (r0 < 0 || r0 + 1 >= K.h) return null;
      const fc = lon - K.lon0, cf = Math.floor(fc), b = fc - cf, c0 = ((cf % K.w) + K.w) % K.w, c1 = (c0 + 1) % K.w;
      const i00 = r0 * K.w + c0, i01 = r0 * K.w + c1, i10 = i00 + K.w, i11 = i01 + K.w;
      if (U[i00] === K.nodata || U[i01] === K.nodata || U[i10] === K.nodata || U[i11] === K.nodata) return at(lat, lon);
      const u = ((U[i00] * (1 - b) + U[i01] * b) * (1 - a) + (U[i10] * (1 - b) + U[i11] * b) * a) * K.scale;
      const v = ((V[i00] * (1 - b) + V[i01] * b) * (1 - a) + (V[i10] * (1 - b) + V[i11] * b) * a) * K.scale;
      return [u, v];
    }
    function randomCell(R) { const i = valid[(R() * valid.length) | 0]; return [K.lat0 - Math.floor(i / K.w) + (R() - 0.5), K.lon0 + (i % K.w) + (R() - 0.5)]; }
    return { at, bil, randomCell };
  })();

  /* ================================================================ hero globe */
  function Globe(cv, hud) {
    const ctx = cv.getContext('2d');
    const off = document.createElement('canvas'), octx = off.getContext('2d');
    const tilt = 24 * D2R, sT = Math.sin(tilt), cT = Math.cos(tilt);
    let W = 0, H = 0, dpr = 1, R = 0, cx = 0, cy = 0, N = 0, idata = null, b32 = null;
    let pix = null, rowL = null, lonL = null, shL = null, nIn = 0;
    let lon0 = -48, lastHud = 0, ok = false, lastRec = 0;
    const NP = matchMedia('(max-width: 760px)').matches ? 1200 : 3000, TL = 14;
    const P = { lat: new Float32Array(NP), lon: new Float32Array(NP), age: new Float32Array(NP), life: new Float32Array(NP),
      spd: new Float32Array(NP), hl: new Float32Array(NP * TL), ho: new Float32Array(NP * TL), hn: new Uint8Array(NP) };
    const R1 = rng(7);
    function spawn(i) {
      const [la, lo] = Cur.randomCell(R1);
      P.lat[i] = la; P.lon[i] = lo; P.age[i] = 0; P.life[i] = 2.5 + R1() * 5; P.hn[i] = 0;
    }
    for (let i = 0; i < NP; i++) { spawn(i); P.age[i] = R1() * P.life[i]; }
    Relief.ready.then(() => { ok = true; build(); });

    function layout() {
      const narrow = W < 760;
      R = narrow ? Math.min(W * 0.62, H * 0.36) : Math.min(H * 0.56, W * 0.36);
      cx = narrow ? W * 0.5 : W * 0.66; cy = narrow ? H * 0.36 : H * 0.47;
    }
    function build() {
      if (!ok || !W) return;
      N = Math.min(720, Math.round(2 * R * Math.min(dpr, 1.5)));
      off.width = N; off.height = N;
      idata = octx.createImageData(N, N); b32 = new Uint32Array(idata.data.buffer);
      const idx = [], rows = [], lons = [], sh = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i + 0.5) / N * 2 - 1, y = 1 - (j + 0.5) / N * 2, rho = Math.hypot(x, y);
        if (rho >= 1) continue;
        const c = Math.asin(rho), sc = Math.sin(c), cc = Math.cos(c);
        const lat = rho < 1e-9 ? tilt : Math.asin(cc * sT + (y * sc * cT) / rho);
        const lonR = Math.atan2(x * sc, rho * cc * cT - y * sc * sT);
        idx.push(j * N + i);
        rows.push(clamp(Math.round((Relief.hi.lat0 - lat / D2R) / Relief.hi.step), 0, Relief.hi.h - 1));
        lons.push(lonR / D2R / Relief.hi.step);
        sh.push(0.28 + 0.78 * Math.pow(cc, 0.55));
      }
      nIn = idx.length; pix = Int32Array.from(idx); rowL = Int32Array.from(rows); lonL = Float32Array.from(lons); shL = Float32Array.from(sh);
    }
    function project(lat, lon) {                    // -> [x, y, visible-ness] in globe units
      const p = lat * D2R, l = (lon - lon0) * D2R, cp = Math.cos(p), sp = Math.sin(p), cl = Math.cos(l);
      const cosc = sT * sp + cT * cp * cl;
      return [cp * Math.sin(l), cT * sp - sT * cp * cl, cosc];
    }
    return {
      resize() { ({ W, H, dpr } = fit(cv)); layout(); build(); },
      frame(t, dt, p) {
        if (!REDUCED) lon0 -= dt * 2.4;
        if (lon0 < -180) lon0 += 360;
        const sc = 1 + 0.18 * eOut(p), oy = -H * 0.12 * p, alpha = 1 - 0.75 * p;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const r = R * sc, gx = cx, gy = cy + oy;
        ctx.globalAlpha = alpha;
        // atmosphere
        const g = ctx.createRadialGradient(gx, gy, r * 0.96, gx, gy, r * 1.28);
        g.addColorStop(0, 'rgba(61,155,255,.32)'); g.addColorStop(0.25, 'rgba(61,155,255,.10)'); g.addColorStop(1, 'rgba(61,155,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(gx, gy, r * 1.28, 0, TAU); ctx.fill();
        if (ok && nIn) {
          const hi = Relief.hi, rgb = hi.rgb, HW = hi.w, off0 = (lon0 - hi.lon0) / hi.step + HW * 8 + 0.5;
          for (let k = 0; k < nIn; k++) {
            const col = ((lonL[k] + off0) | 0) % HW, o = (rowL[k] * HW + col) * 3, s = shL[k];
            b32[pix[k]] = 0xff000000 | (clamp(rgb[o + 2] * s, 0, 255) << 16) | (clamp(rgb[o + 1] * s, 0, 255) << 8) | clamp(rgb[o] * s, 0, 255);
          }
          octx.putImageData(idata, 0, 0);
          ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(off, gx - r, gy - r, 2 * r, 2 * r);
        } else { ctx.fillStyle = '#071326'; ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.fill(); }
        // graticule
        ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(160,200,255,.07)'; ctx.beginPath();
        for (let lo = -180; lo < 180; lo += 30) { let pen = false; for (let la = -80; la <= 80; la += 4) { const q = project(la, lo); if (q[2] > 0) { const X = gx + q[0] * r, Y = gy - q[1] * r; pen ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); pen = true; } else pen = false; } }
        for (let la = -60; la <= 60; la += 30) { let pen = false; for (let lo = -180; lo <= 180; lo += 4) { const q = project(la, lo); if (q[2] > 0) { const X = gx + q[0] * r, Y = gy - q[1] * r; pen ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); pen = true; } else pen = false; } }
        ctx.stroke();
        // particles (15 m drifter currents, speed exaggerated)
        const step = REDUCED ? 0 : Math.min(dt, 0.05), rec = (t * 30 | 0) !== (lastRec | 0); if (rec) lastRec = t * 30;
        const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
        for (let i = 0; i < NP; i++) {
          P.age[i] += dt;
          const v = Cur.at(P.lat[i], P.lon[i]);
          if (!v || P.age[i] > P.life[i]) { spawn(i); continue; }
          const sp = Math.hypot(v[0], v[1]);
          P.spd[i] = sp;
          const K = sp > 1e-6 ? 6.5 * Math.sqrt(sp) / sp : 0;             // angular speed ~ sqrt(current speed), deg/s
          P.lat[i] += v[1] * K * step; P.lon[i] += v[0] * K * step / Math.max(0.2, Math.cos(P.lat[i] * D2R));
          if (P.lon[i] > 180) P.lon[i] -= 360; else if (P.lon[i] < -180) P.lon[i] += 360;
          // history (one point every frame, TL deep)
          const n = P.hn[i], base = i * TL;
          if (!rec && n > 0) { P.hl[base + n - 1] = P.lat[i]; P.ho[base + n - 1] = P.lon[i]; }
          else if (n < TL) { P.hl[base + n] = P.lat[i]; P.ho[base + n] = P.lon[i]; P.hn[i] = n + 1; }
          else { P.hl.copyWithin(base, base + 1, base + TL); P.ho.copyWithin(base, base + 1, base + TL); P.hl[base + TL - 1] = P.lat[i]; P.ho[base + TL - 1] = P.lon[i]; }
          const m = P.hn[i]; if (m < 2) continue;
          const bk = sp < 0.08 ? 0 : sp < 0.18 ? 1 : sp < 0.4 ? 2 : 3, path = paths[bk];
          let pen = false;
          for (let k = 0; k < m; k++) {
            const q = project(P.hl[base + k], P.ho[base + k]);
            if (q[2] < 0.08) { pen = false; continue; }
            const X = gx + q[0] * r, Y = gy - q[1] * r;
            if (pen && Math.abs(P.ho[base + k] - P.ho[base + k - 1]) > 90) pen = false;
            pen ? path.lineTo(X, Y) : path.moveTo(X, Y); pen = true;
          }
        }
        ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        const sty = ['rgba(90,150,230,.28)', 'rgba(110,180,255,.45)', 'rgba(150,215,255,.7)', 'rgba(230,248,255,.95)'];
        const lw = [0.7, 0.9, 1.1, 1.4];
        for (let b = 0; b < 4; b++) { ctx.strokeStyle = sty[b]; ctx.lineWidth = lw[b]; ctx.stroke(paths[b]); }
        ctx.globalCompositeOperation = 'source-over';
        // rim
        ctx.strokeStyle = 'rgba(143,220,255,.22)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
        if (t - lastHud > 0.25 && hud) {
          lastHud = t;
          const la = tilt / D2R, cl = ((((lon0 + 180) % 360) + 360) % 360) - 180;
          const e = Relief.elevAt(la, cl), v = Cur.at(la, cl);
          hud.ll.textContent = `${la.toFixed(2)}° N  ${Math.abs(cl).toFixed(2)}° ${cl < 0 ? 'W' : 'E'}`;
          hud.z.textContent = isFinite(e) ? (e < 0 ? `${fmt(-e)} m` : 'land') : '--';
          hud.u.textContent = v ? `${Math.hypot(v[0], v[1]).toFixed(2)} m/s` : '--';
        }
      }
    };
  }

  /* ================================================================ Data Viewer (spectrograms) */
  function Viewer(cv, ui) {
    const ctx = cv.getContext('2d');
    const S = D.spec.ship, Hb = D.spec.humpback, ship = img(S.file), hb = img(Hb.file);
    const tmp = document.createElement('canvas'), tctx = tmp.getContext('2d');
    const mask = document.createElement('canvas'), mctx = mask.getContext('2d');
    let W = 0, H = 0, dpr = 1, mode = -1;
    const M = S.measure;
    // humpback calls traced by the paint brush (image pixels of spec_humpback.jpg: 1600 x 560 = 74 s x 1500 Hz)
    const strokesPx = [
      [[480, 447], [481.7, 320], [490, 326], [493.3, 303], [496.7, 243], [501.7, 218], [511.7, 215], [516.7, 200]],
      [[561.7, 447], [561.7, 320], [573.3, 306.7], [576.7, 280], [580, 220], [584, 195]],
      [[633.3, 453], [636.7, 316.7], [641.7, 273.3], [645, 263.3]],
      [[716.7, 416.7], [723.3, 418.3], [733.3, 426.7], [741.7, 435], [751.7, 433.3], [761.7, 436.7], [770, 435]]
    ].map(s => s.map(([x, y]) => [x / 1600 * (Hb.t1 - Hb.t0) + Hb.t0, (1 - y / 560) * Hb.f1]));
    const strokeLen = strokesPx.map(s => s.reduce((a, q, i) => a + (i ? Math.hypot((q[0] - s[i - 1][0]) * 60, (q[1] - s[i - 1][1]) * 0.6) : 0), 0));
    const totalLen = strokeLen.reduce((a, b) => a + b, 0);
    // the window's header: what is on the plot
    function caption(m) {
      if (m === mode) return;
      mode = m;
      const w = S.where, set = (el, h) => { if (el) el.innerHTML = h; };
      if (m === 0) {
        set(ui.ttl, 'Ship passage');
        set(ui.sub, `SanctSound CI03 · Channel Islands, California · ${S.start_utc.slice(0, 10)} ${S.start_utc.slice(11, 16)} UTC · recorder ${w.sensor_m} m deep in ${fmt(w.bottom_m)} m`);
        set(ui.chips, `<span class="chip b">Calibrated</span><span class="chip">Public domain</span><span class="chip">${S.fs / 1000} kHz</span>`);
      } else {
        set(ui.ttl, 'Humpback whale song');
        set(ui.sub, `NOAA PIFSC · Hawaii · ${Hb.start_utc.slice(0, 10)} ${Hb.start_utc.slice(11, 16)} UTC`);
        set(ui.chips, `<span class="chip r">dBFS</span><span class="chip">Public domain</span><span class="chip">${Hb.fs / 1000} kHz</span>`);
      }
    }
    function mmss(s) { const m = Math.floor(s / 60), r = s - m * 60; return `${String(m).padStart(2, '0')}:${r.toFixed(0).padStart(2, '0')}`; }
    function axes(pl, v, unit, red, tb) {             // tb: y of the time labels when strips sit under the plot
      ctx.font = font(10.5, 400, true); ctx.fillStyle = C.ink3; ctx.strokeStyle = C.line; ctx.lineWidth = 1;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const span = v.t1 - v.t0, stepT = [5, 10, 15, 30, 60, 120].find(q => q / span * pl.w >= 62) || 120;
      for (let s = Math.ceil(v.t0 / stepT) * stepT; s <= v.t1; s += stepT) {
        const x = pl.x + (s - v.t0) / span * pl.w;
        ctx.fillRect(x, pl.y + pl.h, 1, 4); ctx.fillText(mmss(s), x, (tb || pl.y + pl.h) + 8);
      }
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const stepF = [100, 250, 500, 1000].find(q => q / (v.f1 - v.f0) * pl.h >= 24) || 1000;
      for (let f = tb ? stepF : 0; f <= v.f1; f += stepF) {            // with strips below, no 0 Hz label (it would meet theirs)
        const y = pl.y + pl.h - (f - v.f0) / (v.f1 - v.f0) * pl.h;
        ctx.fillRect(pl.x - 4, y, 4, 1); ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, pl.x - 8, y);
      }
      ctx.save(); ctx.translate(pl.x - 40, pl.y + pl.h / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(pl.h < 130 ? 'Hz' : 'Frequency (Hz)', 0, 0); ctx.restore();
      ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('Time from recording start (mm:ss)', pl.x + pl.w / 2, (tb || pl.y + pl.h) + 22);
      // colorbar
      const cb = { x: pl.x + pl.w + 16, y: pl.y, w: 9, h: pl.h };
      ctx.fillStyle = grad(ctx, 0, cb.y + cb.h, 0, cb.y, MAGMA); ctx.fillRect(cb.x, cb.y, cb.w, cb.h);
      ctx.fillStyle = C.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(v.vmax.toFixed(0), cb.x + 14, cb.y + 4); ctx.fillText(v.vmin.toFixed(0), cb.x + 14, cb.y + cb.h - 4);
      ctx.save(); ctx.translate(cb.x + 40, cb.y + cb.h / 2); ctx.rotate(Math.PI / 2); ctx.textAlign = 'center';
      ctx.fillStyle = red ? C.red : C.ink3;
      ctx.fillText(ctx.measureText(unit).width < cb.h - 8 ? unit : red ? 'dBFS' : 'dB', 0, 0); ctx.restore();
    }
    // a derived-product strip under the spectrogram, on its time axis: the series drawn up to g (0-1); returns a function
    // that draws the product's name, called after the playhead so the name sits on top of it
    const DV = D.derived;
    function strip(b, v, pr, key, name, color, g, a) {
      const y = pr[key], n = y.length, T = DV.t;
      let lo = Infinity, hi = -Infinity;
      for (const q of y) { if (q < lo) lo = q; if (q > hi) hi = q; }
      const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
      const X = tt => b.x + (tt - v.t0) / (v.t1 - v.t0) * b.w, Y = q => b.y + b.h - (q - lo) / (hi - lo) * b.h;
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(255,255,255,.025)'; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = C.line2; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      // two values on the axis (bottom and top of the series) and the unit
      ctx.font = font(10, 400, true); ctx.fillStyle = C.ink3; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const lab = q => pr.unit === 'Hz' ? (q >= 1000 ? `${(q / 1000).toFixed(1)}k` : q.toFixed(0)) : q.toFixed(0);
      const q0 = lo + pad, q1 = hi - pad;
      ctx.fillText(lab(q1), b.x - 8, Y(q1)); ctx.fillText(lab(q0), b.x - 8, Y(q0));
      ctx.save(); ctx.translate(b.x - 40, b.y + b.h / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(pr.unit === 'Hz' ? 'Hz' : 'dB', 0, 0); ctx.restore();
      // the series, drawn in from the left
      ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w * g, b.h); ctx.clip();
      ctx.strokeStyle = color; ctx.lineWidth = key === 'y' ? 1.2 : 1.8; ctx.lineJoin = 'round'; ctx.beginPath();
      for (let i = 0; i < n; i++) { const px = X(T[i]), py = Y(y[i]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke(); ctx.restore();
      ctx.globalAlpha = 1;
      // the product's name, as the app writes it
      return () => {
        ctx.globalAlpha = a;
        ctx.font = font(10, 500, true); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        const nw = ctx.measureText(name).width;
        ctx.fillStyle = 'rgba(4,6,10,.88)'; ctx.fillRect(b.x + 6, b.y + 5, nw + 12, 16);
        ctx.fillStyle = C.ink2; ctx.fillText(name, b.x + 12, b.y + 8);
        ctx.globalAlpha = 1;
      };
    }
    function toXY(pl, v, t, f) { return [pl.x + (t - v.t0) / (v.t1 - v.t0) * pl.w, pl.y + pl.h - (f - v.f0) / (v.f1 - v.f0) * pl.h]; }
    function drawImg(im, sp, pl, v) {                 // view v (t0..t1, f0..f1) out of image covering sp.t0..t1, 0..f1
      if (!im.complete || !im.naturalWidth) return;
      const iw = im.naturalWidth, ih = im.naturalHeight;
      const sx = (v.t0 - sp.t0) / (sp.t1 - sp.t0) * iw, sw = (v.t1 - v.t0) / (sp.t1 - sp.t0) * iw;
      const sy = (1 - v.f1 / sp.f1) * ih, sh = (v.f1 - v.f0) / sp.f1 * ih;
      ctx.drawImage(im, sx, sy, sw, sh, pl.x, pl.y, pl.w, pl.h);
    }
    // a data tip: box at the first corner (up-right, up-left, down-right, down-left) clear of `avoid` rects [x0, y0, x1, y1]
    function tipBox(x, y, lines, a, avoid = []) {
      ctx.globalAlpha = a;
      ctx.font = font(10.5, 500, true);
      const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 16, h = lines.length * 15 + 10;
      const cands = [[x + 12, y - h - 10], [x - w - 12, y - h - 10], [x + 12, y + 12], [x - w - 12, y + 12]]
        .filter(([cx, cy]) => cx >= 4 && cx + w <= W - 60 && cy >= 4 && cy + h <= H - 4);
      const hits = ([cx, cy]) => avoid.filter(r => cx < r[2] + 3 && cx + w > r[0] - 3 && cy < r[3] + 3 && cy + h > r[1] - 3).length;
      let [bx, by] = cands.length ? cands.reduce((b, c) => hits(c) < hits(b) ? c : b) : [x + 12, y + 12];
      avoid.push([bx, by, bx + w, by + h]);
      ctx.fillStyle = 'rgba(6,9,14,.88)'; ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(bx, by, w, h, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 6 + i * 15));
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.rect(x - 4, y - 4, 8, 8); ctx.stroke(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    return {
      resize() { ({ W, H, dpr } = fit(cv)); },
      frame(t, dt, p, n) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        const pl = { x: 58, y: 16, w: Math.max(40, W - 58 - 74), h: Math.max(40, H - 16 - 44) };
        const sp = clamp(p * n, 0, n - 0.001), step = Math.floor(sp), lp = sp - step;
        const small = pl.h < 230 || pl.w < 430;
        // the humpback for Paint (step 3): quick fades at the end of Measure and at the end of Paint, so a jump to either
        // shows its clip at once
        const toHb = sstep(2.965, 3.0, sp) * (1 - sstep(3.965, 4.0, sp));
        // derived strips (step 4): the spectrogram gives up room at the bottom for them
        const nS = small ? 1 : 2, sh = small ? 52 : clamp(pl.h * 0.16, 56, 82), sgap = small ? 9 : 10;
        const dA = step === 4 ? eOut(clamp((sp - 4) / 0.03, 0, 1)) : 0;
        const plS = dA > 0 ? { x: pl.x, y: pl.y, w: pl.w, h: pl.h - nS * (sh + sgap) * dA } : pl;
        const plF = pl;                                  // the whole plot area (spectrogram + strips)
        caption(toHb > 0.5 ? 1 : 0);
        // ------------------------------------------------ ship
        if (toHb < 1) {
          const v = { t0: S.t0, t1: S.t1, f0: 0, f1: S.f1, vmin: S.vmin, vmax: S.vmax };
          ctx.globalAlpha = 1 - toHb;
          const rev = REDUCED ? 1 : eOut(clamp(sp / 0.32, 0, 1));
          const pl = plS;                               // the ship's plot (shorter while the strips are shown)
          ctx.save(); ctx.beginPath(); ctx.rect(pl.x, pl.y, pl.w * rev, pl.h); ctx.clip();
          drawImg(ship, S, pl, v); ctx.restore();
          if (rev < 1) { ctx.fillStyle = C.amber; ctx.fillRect(pl.x + pl.w * rev - 1, pl.y, 2, pl.h); }
          axes(pl, v, S.unit, false, dA > 0.5 ? plF.y + plF.h : 0);
          // derived strips
          const ph = REDUCED ? 0.5 : ((t / 16) % 1);
          const names = [];
          if (dA > 0) {
            const g = REDUCED ? 1 : eOut(clamp((sp - 4.03) / 0.22, 0, 1));
            const [p0, p1] = DV.products;
            const y0 = pl.y + pl.h + sgap;
            names.push(strip({ x: pl.x, y: y0, w: pl.w, h: sh }, v, p0, 'y', small ? 'Band level · 50–1k Hz' : 'Band level · 50–1,000 Hz', C.amber, g, dA * (1 - toHb)));
            if (nS > 1) names.push(strip({ x: pl.x, y: y0 + sh + sgap, w: pl.w, h: sh }, v, p1, 'mean',
              `Running mean (${DV.T} s) of spectral centroid · 50–2,500 Hz`, C.cyan, g, dA * (1 - toHb)));
            ctx.globalAlpha = 1 - toHb;
          }
          // playhead (through the strips when they are shown)
          if (rev >= 1) {
            const x = pl.x + ph * pl.w, yb = dA > 0 ? plF.y + plF.h : pl.y + pl.h;
            ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(x, pl.y, 1, yb - pl.y);
            ctx.beginPath(); ctx.moveTo(x - 5, pl.y - 6); ctx.lineTo(x + 5, pl.y - 6); ctx.lineTo(x, pl.y); ctx.fill();
          }
          names.forEach(f => f());                        // strip names over the playhead
          ctx.globalAlpha = 1 - toHb;
          // data tips (step 1, kept faint afterwards)
          const tipA = sstep(0.97, 1.0, sp) * (1 - sstep(1.94, 2.02, sp));
          if (tipA > 0.01) {
            const marks = S.tips.map(tp => { const [x, y] = toXY(pl, v, tp.t, tp.f); return [x - 5, y - 5, x + 5, y + 5]; });
            S.tips.forEach((tp, i) => {
              const a = tipA * sstep(1 + i * 0.1, 1.035 + i * 0.1, sp + (step > 1 ? 9 : 0));
              if (a < 0.01) return;
              const [x, y] = toXY(pl, v, tp.t, tp.f);
              tipBox(x, y, small ? [`${fmt(tp.f)} Hz · ${tp.level.toFixed(0)} dB`] : [`t ${mmss(tp.t)}`, `f ${fmt(tp.f)} Hz`, `${tp.level.toFixed(1)} dB re 1 µPa²/Hz`], a, marks);
            });
          }
          // measure box (step 2)
          const mA = sstep(1.99, 2.015, sp) * (1 - sstep(2.94, 2.99, sp));
          if (mA > 0.01) {
            const g = eOut(clamp((sp - 2) / 0.06, 0, 1));            // the box opens in about half a second
            const tc = (M.t0 + M.t1) / 2, fc = (M.f0 + M.f1) / 2;
            const a0 = toXY(pl, v, lerp(tc, M.t0, g), lerp(fc, M.f1, g)), a1 = toXY(pl, v, lerp(tc, M.t1, g), lerp(fc, M.f0, g));
            ctx.globalAlpha = mA * (1 - toHb);
            ctx.fillStyle = 'rgba(255,181,71,.10)'; ctx.fillRect(a0[0], a0[1], a1[0] - a0[0], a1[1] - a0[1]);
            ctx.strokeStyle = C.amber; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.strokeRect(a0[0], a0[1], a1[0] - a0[0], a1[1] - a0[1]); ctx.setLineDash([]);
            [[a0[0], a0[1]], [a1[0], a0[1]], [a0[0], a1[1]], [a1[0], a1[1]]].forEach(([x, y]) => { ctx.fillStyle = C.amber; ctx.fillRect(x - 3, y - 3, 6, 6); });
            // the reading: a tag beside the finished box (right of it, or left when there is no room), joined by a short line
            const tA = sstep(2.055, 2.08, sp);
            if (tA > 0.01) {
              const k = eOut(clamp((sp - 2.055) / 0.07, 0, 1));
              const lines = small
                ? [`${(M.spl * k).toFixed(1)} dB SPL`, `${(M.sel * k).toFixed(1)} dB SEL`]
                : [`Band SPL ${(M.spl * k).toFixed(1)} dB re 1 µPa`, `SEL ${(M.sel * k).toFixed(1)} dB re 1 µPa²s`,
                  `Peak ${fmt(M.peak_hz * k)} Hz · ${(M.peak_psd * k).toFixed(1)} dB re 1 µPa²/Hz`, `Box ${(M.t1 - M.t0).toFixed(0)} s · ${M.f0}–${fmt(M.f1)} Hz`];
              const b0 = toXY(pl, v, M.t0, M.f1), b1 = toXY(pl, v, M.t1, M.f0);
              ctx.font = font(small ? 10.5 : 11, 500, true);
              const lh = small ? 15 : 16, tw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 20, th = lines.length * lh + 12;
              const right = b1[0] + 14 + tw <= pl.x + pl.w - 6;
              const tx = right ? b1[0] + 14 : Math.max(pl.x + 6, b0[0] - 14 - tw);
              const ty = clamp(b0[1] + 4, pl.y + 6, pl.y + pl.h - th - 6);
              ctx.globalAlpha = mA * tA * (1 - toHb);
              ctx.strokeStyle = C.amber; ctx.lineWidth = 1;
              ctx.beginPath(); ctx.moveTo(right ? b1[0] + 3 : b0[0] - 3, ty + 12); ctx.lineTo(right ? tx : tx + tw, ty + 12); ctx.stroke();
              ctx.fillStyle = 'rgba(4,6,10,.88)'; ctx.strokeStyle = 'rgba(255,181,71,.55)';
              ctx.beginPath(); ctx.roundRect(tx, ty, tw, th, 4); ctx.fill(); ctx.stroke();
              ctx.textBaseline = 'top'; ctx.textAlign = 'left';
              lines.forEach((l, i) => { ctx.fillStyle = i === 0 ? C.amber : i === lines.length - 1 && !small ? C.ink3 : C.ink2; ctx.fillText(l, tx + 10, ty + 7 + i * lh); });
            }
          }
          ctx.globalAlpha = 1;
        }
        // ------------------------------------------------ humpback + paint filter
        if (toHb > 0) {
          const v = { t0: 18, t1: 38, f0: 0, f1: Hb.f1, vmin: Hb.vmin, vmax: Hb.vmax };
          ctx.globalAlpha = toHb;
          drawImg(hb, Hb, pl, v);
          const lp3 = step === 3 ? lp : 0;
          const prog = clamp((lp3 - 0.02) / 0.6, 0, 1) * totalLen;
          const gray = sstep(0.02, 0.12, lp3);
          // mask of the painted strokes up to prog
          const bw = Math.max(10, pl.w * 0.022);
          tmp.width = mask.width = Math.round(pl.w * dpr); tmp.height = mask.height = Math.round(pl.h * dpr);
          mctx.setTransform(dpr, 0, 0, dpr, -pl.x * dpr, -pl.y * dpr); mctx.clearRect(pl.x, pl.y, pl.w, pl.h);
          mctx.lineCap = 'round'; mctx.lineJoin = 'round'; mctx.lineWidth = bw; mctx.strokeStyle = '#fff';
          let left = prog, tip = null;
          const outline = new Path2D();
          strokesPx.forEach((s, si) => {
            if (left <= 0) return;
            const path = new Path2D();
            let [x0, y0] = toXY(pl, v, s[0][0], s[0][1]); path.moveTo(x0, y0);
            for (let i = 1; i < s.length && left > 0; i++) {
              const d = Math.hypot((s[i][0] - s[i - 1][0]) * 60, (s[i][1] - s[i - 1][1]) * 0.6), f = Math.min(1, left / d);
              const [x1, y1] = toXY(pl, v, lerp(s[i - 1][0], s[i][0], f), lerp(s[i - 1][1], s[i][1], f));
              path.lineTo(x1, y1); tip = [x1, y1]; left -= d;
            }
            mctx.stroke(path); outline.addPath(path);
            void si;
          });
          if (gray > 0) {
            ctx.save(); ctx.beginPath(); ctx.rect(pl.x, pl.y, pl.w, pl.h); ctx.clip();
            ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = toHb * gray; ctx.fillStyle = '#808080'; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
            ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(4,6,10,${0.62 * gray})`; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
            ctx.restore();
            // amber edge, then the painted cells in color on top
            ctx.globalAlpha = toHb; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.strokeStyle = 'rgba(255,181,71,.85)'; ctx.lineWidth = bw + 3; ctx.stroke(outline);
            tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, tmp.width, tmp.height);
            if (hb.complete && hb.naturalWidth) {
              const iw = hb.naturalWidth, ih = hb.naturalHeight;
              tctx.drawImage(hb, (v.t0 - Hb.t0) / (Hb.t1 - Hb.t0) * iw, 0, (v.t1 - v.t0) / (Hb.t1 - Hb.t0) * iw, ih, 0, 0, tmp.width, tmp.height);
            }
            tctx.globalCompositeOperation = 'destination-in'; tctx.drawImage(mask, 0, 0); tctx.globalCompositeOperation = 'source-over';
            ctx.drawImage(tmp, pl.x, pl.y, pl.w, pl.h);
          }
          if (tip && prog < totalLen) {
            ctx.strokeStyle = C.amber; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(tip[0], tip[1], bw * 0.75, 0, TAU); ctx.stroke();
            ctx.fillStyle = C.amber; ctx.beginPath(); ctx.arc(tip[0], tip[1], 2, 0, TAU); ctx.fill();
          }
          axes(pl, v, 'dBFS: PSD, dB re 1 FS²/Hz', true);
          if (gray > 0.3) {
            ctx.font = font(10.5, 500, true); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
            const nCalls = Math.min(4, strokesPx.filter((s, i) => prog > strokeLen.slice(0, i).reduce((a, b) => a + b, 0)).length);
            const txt = small ? `${nCalls} painted · rest −100 dB` : `Paint filter · ${nCalls} painted area${nCalls === 1 ? '' : 's'} · outside down to −100 dB`;
            ctx.fillStyle = 'rgba(6,9,14,.86)'; const w = ctx.measureText(txt).width + 20;
            ctx.beginPath(); ctx.roundRect(pl.x + 14, pl.y + 14, w, 24, 4); ctx.fill();
            ctx.fillStyle = C.amber; ctx.fillText(txt, pl.x + 24, pl.y + 20);
          }
          ctx.globalAlpha = 1;
        }
      }
    };
  }

  /* ================================================================ Compare: spectra of four clips on shared axes */
  function Compare(cv, ui) {
    const ctx = cv.getContext('2d'), Dc = D.compare, R = Dc.rows;
    // the app's Stack colors (slots gold, coral, violet, teal), checked for color-vision separation on this background;
    // the legend, the table and the hover readout name every line, never color alone
    const COL = ['#d28e05', '#eb6263', '#9887ef', '#00a888'];
    const F0 = Dc.band[0], F1 = Dc.band[1];
    let W = 0, H = 0, dpr = 1, act = 0, hov = -1, hx = null, started = null;
    let lo = Infinity, hi = -Infinity;
    R.forEach(r => r.psd.forEach(q => { if (q < lo) lo = q; if (q > hi) hi = q; }));
    lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10;
    const pl = { x: 0, y: 0, w: 0, h: 0 };
    const X = f => pl.x + Math.log(f / F0) / Math.log(F1 / F0) * pl.w;
    const Fx = x => F0 * Math.pow(F1 / F0, (x - pl.x) / pl.w);
    const Y = q => pl.y + pl.h - (q - lo) / (hi - lo) * pl.h;
    const at = (r, f) => {                            // PSD of row r at frequency f (log-frequency interpolation)
      const F = r.f; if (f < F[0] || f > F[F.length - 1]) return null;
      let a = 0, b = F.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (F[m] <= f) a = m; else b = m; }
      const u = F[b] === F[a] ? 0 : Math.log(f / F[a]) / Math.log(F[b] / F[a]);
      return lerp(r.psd[a], r.psd[b], u);
    };
    // legend and table: click makes a clip active, hover brings its line forward (as the app's Stack legend and table)
    const sgn = d => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d).toFixed(1);
    function setAct(i) { act = i; table(); legend(); }
    function legend() {
      if (!ui.legend) return;
      ui.legend.innerHTML = R.map((r, i) => `<button type="button" data-i="${i}" class="${i === act ? 'act' : ''}" aria-pressed="${i === act}"><span class="sw" style="background:${COL[i]}"></span>${r.name}</button>`).join('');
      ui.legend.querySelectorAll('button').forEach(bt => {
        const i = +bt.dataset.i;
        bt.addEventListener('click', () => setAct(i));
        bt.addEventListener('pointerenter', () => { hov = i; });
        bt.addEventListener('pointerleave', () => { hov = -1; });
      });
    }
    function table() {
      if (!ui.table) return;
      const A = R[act];
      ui.table.innerHTML = `<thead><tr><th>Recording</th><th>Site</th><th class="opt">Range</th><th class="num">SPL</th><th class="num opt">PSD peak</th><th class="num">ΔSPL</th></tr></thead><tbody>` +
        R.map((r, i) => `<tr data-i="${i}" tabindex="0" class="${i === act ? 'act' : ''}" aria-selected="${i === act}"><td><span class="sw" style="background:${COL[i]}"></span>${r.name}</td>` +
          `<td>${r.site}<span class="opt"> · ${r.start_utc.slice(0, 7)}</span></td><td class="opt">${r.why}</td><td class="num">${r.spl.toFixed(1)}</td>` +
          `<td class="num opt">${fmt(r.peak_hz)} Hz · ${r.peak_psd.toFixed(1)}</td><td class="num">${i === act ? 'active' : sgn(r.spl - A.spl)}</td></tr>`).join('') +
        `</tbody><caption>SPL ${fmt(F0)} Hz–${fmt(F1 / 1000)} kHz in dB re 1 µPa; PSD peak in dB re 1 µPa²/Hz; ΔSPL against the active recording</caption>`;
      ui.table.querySelectorAll('tbody tr').forEach(tr => {
        const i = +tr.dataset.i;
        tr.addEventListener('click', () => setAct(i));
        tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAct(i); ui.table.querySelector(`tr[data-i="${i}"]`).focus(); } });
        tr.addEventListener('pointerenter', () => { hov = i; });
        tr.addEventListener('pointerleave', () => { hov = -1; });
      });
    }
    table(); legend();
    if (ui.facts) ui.facts.innerHTML = `Calibrated recordings share <span>${Dc.unit}</span>. Add an uncalibrated one and every line switches to dB re full scale, in red.`;
    // hover: a frequency cursor with every clip's value
    const setX = e => { const r = cv.getBoundingClientRect(); const x = e.clientX - r.left; hx = x >= pl.x && x <= pl.x + pl.w ? x : null; };
    cv.addEventListener('pointermove', setX);
    cv.addEventListener('pointerdown', setX);
    cv.addEventListener('pointerleave', () => { hx = null; });
    return {
      resize() {
        ({ W, H, dpr } = fit(cv));
        const sm = W < 520;
        Object.assign(pl, { x: sm ? 46 : 60, y: 18, w: Math.max(40, W - (sm ? 46 : 60) - 16), h: Math.max(40, H - 18 - (sm ? 40 : 46)) });
      },
      frame(t) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        if (started == null) { const r = cv.getBoundingClientRect(); if (r.top < innerHeight * 0.85 && r.bottom > 0) started = t; }
        const el = started == null ? 0 : t - started;
        // grid and axes (recessive)
        ctx.font = font(10.5, 400, true); ctx.lineWidth = 1;
        const dec = [10, 100, 1000, 10000], minor = [20, 50, 200, 500, 2000, 5000, 20000];
        ctx.strokeStyle = C.line;
        for (const f of [...dec, ...minor]) { if (f < F0 || f > F1) continue; const x = Math.round(X(f)) + 0.5; ctx.beginPath(); ctx.moveTo(x, pl.y); ctx.lineTo(x, pl.y + pl.h); ctx.stroke(); }
        const stepY = (hi - lo) / 10 * 18 <= pl.h / 3 ? 10 : 20;
        for (let q = lo; q <= hi; q += stepY) { const y = Math.round(Y(q)) + 0.5; ctx.beginPath(); ctx.moveTo(pl.x, y); ctx.lineTo(pl.x + pl.w, y); ctx.stroke(); }
        ctx.fillStyle = C.ink3; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        for (const f of dec) ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, X(f), pl.y + pl.h + 7);
        ctx.fillText('Frequency (Hz)', pl.x + pl.w / 2, pl.y + pl.h + 22);
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        for (let q = lo; q <= hi; q += stepY) ctx.fillText(`${q}`, pl.x - 8, Y(q));
        ctx.save(); ctx.translate(pl.x - (W < 520 ? 34 : 44), pl.y + pl.h / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center';
        ctx.fillText(W < 520 ? 'dB re 1 µPa²/Hz' : 'PSD, dB re 1 µPa²/Hz', 0, 0); ctx.restore();
        // lines: drawn in one after another, the active one last and thicker; a hovered table row stands out
        const ord = R.map((r, i) => i).filter(i => i !== act).concat(act);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (const i of ord) {
          const r = R[i], g = REDUCED ? 1 : eOut(clamp((el - i * 0.3) / 1.2, 0, 1));
          if (g <= 0) continue;
          const fEnd = Math.exp(Math.log(r.f[0]) + (Math.log(r.f[r.f.length - 1]) - Math.log(r.f[0])) * g);
          ctx.globalAlpha = hov >= 0 && hov !== i ? 0.28 : i === act ? 1 : 0.85;
          ctx.strokeStyle = C.bg1; ctx.lineWidth = i === act ? 5.5 : 4.5;          // a surface ring where lines cross
          const path = new Path2D(); let first = true;
          for (let k = 0; k < r.f.length && r.f[k] <= fEnd; k++) { const x = X(r.f[k]), y = Y(r.psd[k]); first ? path.moveTo(x, y) : path.lineTo(x, y); first = false; }
          ctx.stroke(path);
          ctx.strokeStyle = COL[i]; ctx.lineWidth = i === act ? 2.6 : 1.8; ctx.stroke(path);
        }
        ctx.globalAlpha = 1;
        // frequency cursor
        if (hx != null && el > 1.2) {
          const f = Fx(hx), vals = R.map((r, i) => [i, at(r, f)]).filter(v => v[1] != null).sort((a, b) => b[1] - a[1]);
          ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Math.round(hx) + 0.5, pl.y); ctx.lineTo(Math.round(hx) + 0.5, pl.y + pl.h); ctx.stroke();
          for (const [i, q] of vals) { ctx.fillStyle = C.bg1; ctx.beginPath(); ctx.arc(hx, Y(q), 5, 0, TAU); ctx.fill(); ctx.fillStyle = COL[i]; ctx.beginPath(); ctx.arc(hx, Y(q), 3.5, 0, TAU); ctx.fill(); }
          ctx.font = font(11, 500, true);
          const head = `${f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2) + ' kHz' : fmt(f) + ' Hz'}`;
          const lines = vals.map(([i, q]) => [i, `${R[i].name}  ${q.toFixed(1)} dB`]);
          const w = Math.max(ctx.measureText(head).width, ...lines.map(l => ctx.measureText(l[1]).width + 16)) + 18, h = 24 + lines.length * 16;
          const bx = hx + 14 + w <= pl.x + pl.w ? hx + 14 : hx - 14 - w, by = pl.y + 8;
          ctx.fillStyle = 'rgba(4,6,10,.9)'; ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.roundRect(bx, by, w, h, 4); ctx.fill(); ctx.stroke();
          ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = C.ink2; ctx.fillText(head, bx + 9, by + 7);
          lines.forEach(([i, s], k) => { ctx.fillStyle = COL[i]; ctx.fillRect(bx + 9, by + 27 + k * 16, 8, 3); ctx.fillStyle = C.ink; ctx.fillText(s, bx + 25, by + 22 + k * 16); });
        }
      }
    };
  }

  /* ================================================================ ocean: transect map + sound-speed section */
  const SHORT = ['Hatteras', 'Bermuda', 'Azores'];
  function Ocean(mapCv, secCv, kmEl) {
    const S = D.section, mctx = mapCv.getContext('2d'), sctx = secCv.getContext('2d');
    const codes = bytes(S.c, Uint8Array), nx = S.nx, nz = S.nz, depths = S.depths, dist = S.dist_km;
    const total = dist[dist.length - 1], ZMAX = 5500;
    const cmap = ramp([[0, '#06162c'], [0.3, '#0e3767'], [0.55, '#1f64b3'], [0.78, '#5aa8f5'], [1, '#e4f2ff']]);
    const mapBg = document.createElement('canvas'), secBg = document.createElement('canvas');
    let mw = 0, mh = 0, mdpr = 1, sw = 0, sh = 0, sdpr = 1, view = null, pl = null, ready = false, built = false;
    // the labeled axis column: deep water (> 3 km), axis near the transect median, closest to 40 % along
    const bottomAt = d => { const B = S.bottom; let k = 0; while (k < B.dist_km.length - 1 && B.dist_km[k] < d) k++; return B.depth_m[k]; };
    const axVals = S.axis.filter(z => z != null).sort((a, b) => a - b), axMed = axVals[axVals.length >> 1];
    let AXJ = -1, best = 1e9;
    S.axis.forEach((z, j) => {
      if (z == null || Math.abs(z - axMed) > 120 || !(bottomAt(dist[j]) > 3000)) return;
      const d = Math.abs(dist[j] / total - 0.4); if (d < best) { best = d; AXJ = j; }
    });
    const CJ = D.profile.section_j;                     // the cast: the transect sample the profiles below are read at
    const stIdx = S.pts.map(([la, lo]) => { let b = 0, bd = 1e9; S.lat.forEach((l, i) => { const d = Math.hypot(l - la, S.lon[i] - lo); if (d < bd) { bd = d; b = i; } }); return b; });
    Relief.ready.then(() => { ready = true; buildMap(); });
    function mapXY(lat, lon) { return [(lon - view.lonW) * view.s * view.k, (view.latN - lat) * view.s]; }
    function diamond(c, x, y, r) {                      // the cast's marker (white, dark outline)
      c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
      c.lineWidth = 1.5; c.strokeStyle = '#04060a'; c.stroke(); c.fillStyle = '#fff'; c.fill();
    }
    function buildMap() {
      if (!ready || !mw) return;
      const latc = 34.8, k = Math.cos(latc * D2R), lonSpan = mw > 700 ? 66 : 54, s = mw / (lonSpan * k);
      const lonc = -52;
      view = { lonW: lonc - lonSpan / 2, latN: latc + mh / s / 2, s, k };
      const sc = Math.min(1, 900 / mw);                      // paint at <= 900 px wide, scale up
      const w = Math.round(mw * sc), h = Math.round(mh * sc);
      mapBg.width = w; mapBg.height = h;
      Relief.paint(mapBg.getContext('2d'), w, h, (x, y) => [view.latN - y / sc / s, view.lonW + x / sc / (s * k)], 0.95);
      built = true;
    }
    function buildSec() {
      const top = sw < 640 ? 66 : 54;
      pl = { x: 64, y: top, w: Math.max(40, sw - 64 - 24), h: Math.max(40, sh - top - 40) };
      const w = Math.round(pl.w), h = Math.round(pl.h);
      secBg.width = w; secBg.height = h;
      const c2 = secBg.getContext('2d'), id = c2.createImageData(w, h), d = id.data;
      const lev = new Int16Array(h), fz = new Float32Array(h);
      for (let y = 0; y < h; y++) {
        const z = (y + 0.5) / h * ZMAX; let k = 0;
        while (k < nz - 2 && depths[k + 1] < z) k++;
        lev[y] = k; fz[y] = clamp((z - depths[k]) / (depths[k + 1] - depths[k]), 0, 1);
      }
      for (let x = 0; x < w; x++) {
        const fx = (x + 0.5) / w * (nx - 1), j = Math.floor(fx), b = fx - j, j1 = Math.min(nx - 1, j + 1);
        for (let y = 0; y < h; y++) {
          const k = lev[y], a = fz[y];
          const v00 = codes[k * nx + j], v01 = codes[k * nx + j1], v10 = codes[(k + 1) * nx + j], v11 = codes[(k + 1) * nx + j1];
          const o = (y * w + x) * 4;
          let v;
          if (v00 && v01 && v10 && v11) v = (v00 * (1 - b) + v01 * b) * (1 - a) + (v10 * (1 - b) + v11 * b) * a;
          else v = a < 0.5 ? (v00 || v01) : (v10 || v11 || v00 || v01);
          if (!v) { d[o + 3] = 0; continue; }
          const c = cmap((v - 1) / 254);
          d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
        }
      }
      c2.putImageData(id, 0, 0);
      // seabed
      const B = S.bottom;
      c2.beginPath(); c2.moveTo(0, h);
      B.dist_km.forEach((dk, i) => { const z = B.depth_m[i]; c2.lineTo(dk / total * w, clamp((isFinite(z) ? z : 0) / ZMAX, 0, 1) * h); });
      c2.lineTo(w, h); c2.closePath();
      c2.fillStyle = '#07090d'; c2.fill();
      c2.strokeStyle = 'rgba(232,237,242,.55)'; c2.lineWidth = 1.2; c2.beginPath();
      B.dist_km.forEach((dk, i) => { const z = B.depth_m[i], X = dk / total * w, Y = clamp((isFinite(z) ? z : 0) / ZMAX, 0, 1) * h; i ? c2.lineTo(X, Y) : c2.moveTo(X, Y); });
      c2.stroke();
    }
    function drawMap(f) {
      mctx.setTransform(mdpr, 0, 0, mdpr, 0, 0); mctx.clearRect(0, 0, mw, mh);
      if (built) { mctx.imageSmoothingQuality = 'high'; mctx.drawImage(mapBg, 0, 0, mw, mh); }
      if (!view) return;
      const n = Math.max(1, Math.round(f * (S.lat.length - 1)));
      mctx.lineWidth = 1; mctx.strokeStyle = 'rgba(255,255,255,.22)'; mctx.setLineDash([3, 4]); mctx.beginPath();
      S.lat.forEach((la, i) => { const [x, y] = mapXY(la, S.lon[i]); i ? mctx.lineTo(x, y) : mctx.moveTo(x, y); }); mctx.stroke(); mctx.setLineDash([]);
      mctx.lineWidth = 2.2; mctx.strokeStyle = C.amber; mctx.shadowColor = 'rgba(255,181,71,.6)'; mctx.shadowBlur = 10; mctx.beginPath();
      for (let i = 0; i <= n; i++) { const [x, y] = mapXY(S.lat[i], S.lon[i]); i ? mctx.lineTo(x, y) : mctx.moveTo(x, y); }
      mctx.stroke(); mctx.shadowBlur = 0;
      S.pts.forEach(([la, lo], i) => {
        const [x, y] = mapXY(la, lo), on = stIdx[i] <= n;
        mctx.fillStyle = on ? C.amber : 'rgba(255,255,255,.4)'; mctx.beginPath(); mctx.arc(x, y, on ? 4 : 3, 0, TAU); mctx.fill();
        mctx.font = font(10.5, 500, true); mctx.fillStyle = on ? C.ink : C.ink3; mctx.textBaseline = 'middle'; mctx.textAlign = 'left';
        const txt = (mw < 640 ? SHORT[i] : S.names[i]).toUpperCase(), w = mctx.measureText(txt).width;
        let lx = i === 0 ? x - 10 - w : i === 2 ? x + 10 : x - w / 2, ly = i === 1 ? y + 16 : y;
        if (lx < 8 || lx + w > mw - 8) { lx = clamp(x - w / 2, 8, mw - 8 - w); ly = y + 16; }
        mctx.fillText(txt, lx, Math.max(44, ly));
      });
      if (CJ != null && CJ <= n) {                        // cast: white diamond, label above right (the station's is below)
        const [cx, cy] = mapXY(S.lat[CJ], S.lon[CJ]);
        diamond(mctx, cx, cy, 5);
        mctx.font = font(10.5, 500, true); mctx.fillStyle = C.ink; mctx.textAlign = 'left'; mctx.textBaseline = 'bottom';
        mctx.fillText('CAST', cx + 8, cy - 6);
      }
      const [hx, hy] = mapXY(S.lat[n], S.lon[n]);
      mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.arc(hx, hy, 3.5, 0, TAU); mctx.fill();
      mctx.strokeStyle = 'rgba(255,255,255,.5)'; mctx.beginPath(); mctx.arc(hx, hy, 9, 0, TAU); mctx.stroke();
    }
    function drawSec(f, labA) {
      sctx.setTransform(sdpr, 0, 0, sdpr, 0, 0); sctx.clearRect(0, 0, sw, sh);
      const X = pl.x + f * pl.w;
      sctx.save(); sctx.beginPath(); sctx.rect(pl.x, pl.y, f * pl.w, pl.h); sctx.clip();
      sctx.imageSmoothingQuality = 'high'; sctx.drawImage(secBg, pl.x, pl.y, pl.w, pl.h);
      // channel axis
      sctx.fillStyle = C.amber;
      S.axis.forEach((z, j) => { if (z == null || j % 4) return; const x = pl.x + dist[j] / total * pl.w, y = pl.y + z / ZMAX * pl.h; sctx.beginPath(); sctx.arc(x, y, 1.6, 0, TAU); sctx.fill(); });
      sctx.restore();
      // frame + axes
      sctx.strokeStyle = C.line2; sctx.lineWidth = 1; sctx.strokeRect(pl.x + 0.5, pl.y + 0.5, pl.w - 1, pl.h - 1);
      sctx.font = font(10.5, 400, true); sctx.fillStyle = C.ink3; sctx.textAlign = 'right'; sctx.textBaseline = 'middle';
      for (let z = 0; z <= ZMAX; z += 1000) { const y = pl.y + z / ZMAX * pl.h; sctx.fillRect(pl.x - 4, y, 4, 1); sctx.fillText(z ? `${z / 1000} km` : '0', pl.x - 8, y); }
      sctx.textAlign = 'center'; sctx.textBaseline = 'top';
      const dk = [500, 1000, 2000].find(q => q / total * pl.w >= 48) || 2000;
      for (let k = 0; k <= total; k += dk) { const x = pl.x + k / total * pl.w; sctx.fillRect(x, pl.y + pl.h, 1, 4); sctx.fillText(`${fmt(k)}`, x, pl.y + pl.h + 8); }
      sctx.textAlign = 'right'; sctx.fillText('Distance along transect (km)', pl.x + pl.w, pl.y + pl.h + 22);
      sctx.save(); sctx.translate(pl.x - 44, pl.y + pl.h / 2); sctx.rotate(-Math.PI / 2); sctx.textAlign = 'center'; sctx.fillText('Depth', 0, 0); sctx.restore();
      // station lines
      const placed = [];
      stIdx.forEach((j, i) => {
        const x = pl.x + dist[j] / total * pl.w;
        sctx.strokeStyle = 'rgba(255,255,255,.25)'; sctx.setLineDash([2, 4]); sctx.beginPath(); sctx.moveTo(x, pl.y); sctx.lineTo(x, pl.y + pl.h); sctx.stroke(); sctx.setLineDash([]);
        sctx.fillStyle = dist[j] / total <= f + 0.002 ? C.ink : C.ink3; sctx.font = font(10.5, 500, true);
        const txt = (pl.w < 640 ? SHORT[i] : S.names[i]).toUpperCase(), w = sctx.measureText(txt).width;
        const al = i === 0 ? 'left' : i === 2 ? 'right' : 'center', ax = x + (i === 0 ? 4 : i === 2 ? -4 : 0);
        const x0 = al === 'left' ? ax : al === 'right' ? ax - w : ax - w / 2, x1 = x0 + w;
        let row = 0; while (placed.some(q => q.row === row && x0 < q.x1 + 10 && x1 > q.x0 - 10)) row++;
        placed.push({ x0, x1, row });
        sctx.textAlign = al; sctx.textBaseline = 'bottom';
        sctx.fillText(txt, ax, pl.y - 6 - row * 14);
      });
      // the cast: a line from the surface to the seabed with a diamond and its label at the top
      if (CJ != null && dist[CJ] / total <= f + 0.002) {
        const x = Math.round(pl.x + dist[CJ] / total * pl.w) + 0.5, yb = pl.y + clamp(D.profile.bottom_m / ZMAX, 0, 1) * pl.h;
        sctx.strokeStyle = 'rgba(4,6,10,.7)'; sctx.lineWidth = 3; sctx.beginPath(); sctx.moveTo(x, pl.y + 8); sctx.lineTo(x, yb); sctx.stroke();
        sctx.strokeStyle = '#fff'; sctx.lineWidth = 1.2; sctx.beginPath(); sctx.moveTo(x, pl.y + 8); sctx.lineTo(x, yb); sctx.stroke();
        diamond(sctx, x, pl.y + 8, 5);
        sctx.font = font(10.5, 500, true); const tw = sctx.measureText('CAST').width;
        sctx.fillStyle = 'rgba(4,6,10,.72)'; sctx.fillRect(x + 9, pl.y + 1, tw + 10, 15);
        sctx.fillStyle = C.ink; sctx.textAlign = 'left'; sctx.textBaseline = 'middle'; sctx.fillText('CAST', x + 14, pl.y + 9);
      }
      // reveal front
      if (f < 1) { sctx.fillStyle = C.amber; sctx.fillRect(X - 1, pl.y, 2, pl.h); }
      // colorbar
      const cb = { x: pl.x + pl.w - 190, y: pl.y + pl.h - 30, w: 150, h: 6 };
      sctx.fillStyle = 'rgba(4,6,10,.7)'; sctx.fillRect(cb.x - 10, cb.y - 22, cb.w + 52, 40);
      const g = sctx.createLinearGradient(cb.x, 0, cb.x + cb.w, 0); for (let i = 0; i <= 10; i++) { const c = cmap(i / 10); g.addColorStop(i / 10, `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`); }
      sctx.fillStyle = g; sctx.fillRect(cb.x, cb.y, cb.w, cb.h);
      sctx.fillStyle = C.ink2; sctx.font = font(10, 400, true); sctx.textBaseline = 'bottom'; sctx.textAlign = 'left';
      sctx.fillText(`${S.cmin.toFixed(0)}`, cb.x, cb.y - 4); sctx.textAlign = 'right'; sctx.fillText(`${S.cmax.toFixed(0)} m/s`, cb.x + cb.w + 36, cb.y - 4);
      // axis label on a deep-water column (not over the Bermuda pedestal)
      if (labA > 0.01 && AXJ >= 0) {
        const j = AXJ, z = S.axis[j], x = pl.x + dist[j] / total * pl.w, y = pl.y + z / ZMAX * pl.h;
        const nar = pl.w < 560;
        const t1 = `${nar ? '' : 'SOUND '}CHANNEL AXIS · ${fmt(z)} m`, t2 = nar ? 'slowest sound, longest reach' : 'slowest sound: where it travels farthest';
        sctx.font = font(11, 500, true); const w1 = sctx.measureText(t1).width;
        sctx.font = font(10.5, 400, true); const w2 = sctx.measureText(t2).width, tw = Math.max(w1, w2);
        const mode = x + 64 + tw < pl.x + pl.w - 6 ? 'r' : x - 64 - tw > pl.x + 6 ? 'l' : 'b';
        const lx = mode === 'r' ? x + 64 : mode === 'l' ? x - 64 - tw : clamp(x - tw / 2, pl.x + 8, pl.x + pl.w - tw - 8);
        const ly = mode === 'b' ? y + 52 : y + 30;
        sctx.globalAlpha = labA;
        sctx.fillStyle = 'rgba(4,6,10,.72)'; sctx.beginPath(); sctx.roundRect(lx - 8, ly - 12, tw + 16, 42, 4); sctx.fill();
        sctx.strokeStyle = C.amber; sctx.lineWidth = 1; sctx.beginPath(); sctx.arc(x, y, 6, 0, TAU); sctx.stroke();
        sctx.beginPath();
        if (mode === 'b') { sctx.moveTo(x, y + 6); sctx.lineTo(x, ly - 12); }
        else { const r = mode === 'r'; sctx.moveTo(x + (r ? 6 : -6), y); sctx.lineTo(x + (r ? 46 : -46), ly); sctx.lineTo(r ? lx - 4 : lx + tw + 4, ly); }
        sctx.stroke();
        sctx.font = font(11, 500, true); sctx.fillStyle = C.amber; sctx.textAlign = 'left'; sctx.textBaseline = 'middle';
        sctx.fillText(t1, lx, ly);
        sctx.font = font(10.5, 400, true); sctx.fillStyle = C.ink2;
        sctx.fillText(t2, lx, ly + 16);
        sctx.globalAlpha = 1;
      }
    }
    return {
      resize() {
        ({ W: mw, H: mh, dpr: mdpr } = fit(mapCv)); ({ W: sw, H: sh, dpr: sdpr } = fit(secCv));
        buildMap(); buildSec();
      },
      frame(t, dt, p) {
        const f = REDUCED ? 1 : eIO(sstep(0.04, 0.78, p));
        drawMap(f); drawSec(f, sstep(0.8, 0.9, p));
        if (kmEl) kmEl.textContent = `${fmt(f * total)} km`;
      }
    };
  }

  /* ================================================================ water-column profiles (Bermuda, month player) */
  function Profiles(cv, ui) {
    const ctx = cv.getContext('2d'), P = D.profile, ZM = 2000;
    const keep = P.depths.map((z, i) => (z <= ZM ? i : -1)).filter(i => i >= 0);
    const zs = keep.map(i => P.depths[i]);
    const pick = a => keep.map(i => a[i]);
    const ann = { c: pick(P.c), t: pick(P.t), s: pick(P.s), sig: pick(P.sig) };
    const mon = Array.from({ length: 12 }, (_, m) => { const M = P.months[m + 1]; return { c: pick(M.c), t: pick(M.t), s: pick(M.s), sig: pick(M.sig) }; });
    const rangeOf = arrs => { let a = Infinity, b = -Infinity; arrs.forEach(r => r.forEach(v => { if (v != null) { a = Math.min(a, v); b = Math.max(b, v); } })); const pad = (b - a) * 0.08; return [a - pad, b + pad]; };
    const plots = [
      { key: 'c', title: 'Sound speed', unit: 'm/s', r: rangeOf([ann.c, ...mon.map(m => m.c)]), month: true, d: 0 },
      { key: 't', title: 'Temperature', unit: '°C', r: rangeOf([ann.t, ...mon.map(m => m.t)]), month: true, d: 1 },
      { key: 's', title: 'Salinity', unit: 'PSS-78', r: rangeOf([ann.s, ...mon.map(m => m.s)]), month: true, d: 2 },
      { key: 'sig', title: 'Density σθ', unit: 'kg/m³', r: rangeOf([ann.sig, ...mon.map(m => m.sig)]), month: true, d: 2 }
    ];
    const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    if (ui.months) ui.months.innerHTML = MO.map(() => '<i></i>').join('');
    const ticks = ui.months ? [...ui.months.children] : [];
    let W = 0, H = 0, dpr = 1, lastM = -1, clock = 0;
    return {
      resize() { ({ W, H, dpr } = fit(cv)); },
      frame(t, dt) {
        clock += REDUCED ? 0 : dt;
        const mf = (clock / 1.5) % 12, m0 = Math.floor(mf), m1 = (m0 + 1) % 12, a = eIO(clamp((mf - m0 - 0.35) / 0.65, 0, 1));
        const shown = a > 0.5 ? m1 : m0;
        if (shown !== lastM) { lastM = shown; if (ui.mo) ui.mo.textContent = MO[shown]; ticks.forEach((el, i) => el.classList.toggle('on', i === shown)); }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        const gap = W < 560 ? 14 : 26, top = 48, left = 46, bottom = 34, lab = 24;   // lab: room for the panel's labels
        const cols = W < 560 ? 2 : 4, rows = cols === 2 ? 2 : 1;
        const pw = (W - left - gap * (cols - 1) - 14) / cols, ph = (H - lab - top * rows - bottom * rows - 10 * (rows - 1)) / rows;
        plots.forEach((pp, i) => {
          const cx = i % cols, cy = Math.floor(i / cols);
          const x0 = left + cx * (pw + gap), y0 = lab + top + cy * (ph + top + bottom + 10);
          const X = v => x0 + (v - pp.r[0]) / (pp.r[1] - pp.r[0]) * pw, Y = z => y0 + z / ZM * ph;
          ctx.strokeStyle = C.line; ctx.lineWidth = 1;
          for (let z = 0; z <= ZM; z += 500) { ctx.beginPath(); ctx.moveTo(x0, Y(z)); ctx.lineTo(x0 + pw, Y(z)); ctx.stroke(); }
          ctx.strokeStyle = C.line2; ctx.strokeRect(x0 + 0.5, y0 + 0.5, pw - 1, ph - 1);
          ctx.font = font(11, 560); ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          ctx.fillText(pp.title, x0, y0 - 20);
          ctx.font = font(10, 400, true); ctx.fillStyle = C.ink3; ctx.fillText(pp.unit, x0, y0 - 6);
          ctx.textAlign = 'center'; ctx.textBaseline = 'top';
          [pp.r[0], (pp.r[0] + pp.r[1]) / 2, pp.r[1]].forEach((v, k) => { const dd = pp.key === 'c' ? 0 : pp.key === 'sig' ? 1 : 1; ctx.textAlign = k === 0 ? 'left' : k === 2 ? 'right' : 'center'; ctx.fillText(v.toFixed(dd), X(v), y0 + ph + 6); });
          if (cx === 0) { ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; for (let z = 0; z <= ZM; z += 500) ctx.fillText(z ? `${fmt(z)}` : '0 m', x0 - 6, Y(z)); }
          const line = (arr, style, w, dash) => {
            ctx.strokeStyle = style; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); let pen = false;
            arr.forEach((v, k) => { if (v == null) { pen = false; return; } const px = X(v), py = Y(zs[k]); pen ? ctx.lineTo(px, py) : ctx.moveTo(px, py); pen = true; });
            ctx.stroke(); ctx.setLineDash([]);
          };
          line(ann[pp.key], 'rgba(155,167,180,.45)', 1, [3, 3]);
          const A = mon[m0][pp.key], B = mon[m1][pp.key];
          line(A.map((v, k) => (v == null || B[k] == null ? null : lerp(v, B[k], a))), C.amber, 2);
          if (pp.key === 'c' && P.metrics.axis_depth_m <= ZM) {
            const y = Y(P.metrics.axis_depth_m);
            ctx.strokeStyle = 'rgba(143,220,255,.5)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + pw, y); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = C.cyan; ctx.font = font(9.5, 400, true); ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText('axis', x0 + pw - 4, y - 3);
          }
        });
        ctx.font = font(10, 400, true); ctx.fillStyle = C.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        // the longest wording that fits the panel
        const cap = ['amber: month · dashed: annual mean · below 1,500 m: seasonal mean (WOA23 has no monthly fields there)',
          'amber: month · dashed: annual mean · below 1,500 m: seasonal mean', 'month: amber · annual: dashed · seasonal below 1,500 m',
          'month: amber · annual: dashed'];
        let ci = 0; ctx.font = font(W < 560 ? 9 : 10, 400, true);
        while (ci < cap.length - 1 && ctx.measureText(cap[ci]).width > W - 20) ci++;
        ctx.fillText(cap[ci], W < 560 ? 10 : left, H - 6);
      }
    };
  }

  /* ================================================================ recording sites (acoustics world map) */
  function SiteMap(cv, ui) {
    const ctx = cv.getContext('2d'), SM = D.sites, bg = document.createElement('canvas');
    // the 0.1° shaded relief of this map's window (stays sharp zoomed in); the 0.5° globe grid paints a stand-in until it loads
    const RL = SM.relief, rimg = RL ? img(RL.img) : null; let rok = false;
    if (rimg) rimg.onload = () => { rok = true; dirty = true; };
    // equirectangular; the seam in the empty stretch between the Indian Ocean and the western Pacific
    const LON_W = -255, LAT_N = 72, LAT_S = -62;
    const P = SM.sites.map(q => ({ ...q, lw: q.lo >= LON_W + 360 ? q.lo - 360 : q.lo, m: q.n + q.k }));
    // world coordinates u, v = map pixels at zoom 1; the view = zoom z around the world point (ux, vy) at the panel center
    let W = 0, H = 0, dpr = 1, s0 = 1, WW = 0, HH = 0, built = false, clock = -1, dirty = true;
    let z = 1, ux = 0, vy = 0, ZMAX = 8, tgt = null, zc = -1, cl = [], hov = null, lastVk = '';
    const pts = new Map(); let gest = null;
    const small = () => W < 640;
    const R = m => (small() ? 0.85 : 1) * (2.6 + 0.07 * Math.sqrt(m));
    const RC = c => c.ids.length > 1 ? Math.max(R(c.m), small() ? 8 : 7.5) : R(c.m);    // merged points fit their count
    const X = u => (u - ux) * z + W / 2, Y = v => (v - vy) * z + H / 2;
    const fitView = (z1, u, v) => [WW * z1 <= W ? WW / 2 : clamp(u, W / (2 * z1), WW - W / (2 * z1)),
      HH * z1 <= H ? HH / 2 : clamp(v, H / (2 * z1), HH - H / (2 * z1))];
    const pannable = () => WW * z > W + 1 || HH * z > H + 1;
    function build() {
      if (W < 2 || H < 2) { built = false; return; }
      s0 = Math.max(W / 360, H / (LAT_N - LAT_S)); WW = 360 * s0; HH = (LAT_N - LAT_S) * s0;
      ZMAX = clamp(60 / s0, 8, 26);                                     // 60 px per degree at most (6 px per 0.1° relief cell); sites
                                                                        // closer than that (a few km) stay one point that lists them
      P.forEach(q => { q.u = (q.lw - LON_W) * s0; q.v = (LAT_N - q.la) * s0; });
      z = 1; tgt = null; [ux, vy] = fitView(1, (-100 - LON_W) * s0, HH / 2);   // narrow screens: start on North America
      const sc = Math.min(1, 1400 / WW), w = Math.round(WW * sc), h = Math.round(HH * sc);
      bg.width = w; bg.height = h;
      Relief.paint(bg.getContext('2d'), w, h, (x, y) => [LAT_N - y / sc / s0, LON_W + x / sc / s0], 0.8);
      zc = -1; hov = null; built = true; dirty = true;
    }
    Relief.ready.then(() => { if (W) build(); });
    // pins that touch merge into one point (sum of their items, count of sites inside), the most overlapping pair first
    function cluster() {
      zc = z;
      const C = P.map((q, i) => ({ ids: [i], u: q.u, v: q.v, m: q.m }));
      for (;;) {
        let best = null, bo = 0;
        for (let a = 0; a < C.length; a++) for (let b = a + 1; b < C.length; b++) {
          const o = RC(C[a]) + RC(C[b]) + 1 - Math.hypot(C[a].u - C[b].u, C[a].v - C[b].v) * z;
          if (o > bo) { bo = o; best = [a, b]; }
        }
        if (!best) break;
        const [a, b] = best, ids = C[a].ids.concat(C[b].ids);
        C[a] = { ids, u: ids.reduce((s, i) => s + P[i].u, 0) / ids.length, v: ids.reduce((s, i) => s + P[i].v, 0) / ids.length, m: C[a].m + C[b].m };
        C.splice(b, 1);
      }
      C.forEach(c => { c.key = c.ids.slice().sort((a, b) => a - b).join(','); });
      cl = C.sort((a, b) => b.m - a.m);                                 // big first, small drawn on top
      if (hov && !cl.some(c => c.key === hov.key)) show(null);
    }
    function go(z1, u, v) { z1 = clamp(z1, 1, ZMAX); const [a, b] = fitView(z1, u, v); tgt = { z: z1, u: a, v: b }; if (REDUCED) { z = z1; ux = a; vy = b; tgt = null; } dirty = true; }
    function zoomAt(f, ax, ay, now) {                                    // keep the world point under (ax, ay) in place
      const b = tgt || { z, u: ux, v: vy }, z1 = clamp(b.z * f, 1, ZMAX);
      const wu = (ax - W / 2) / b.z + b.u, wv = (ay - H / 2) / b.z + b.v;
      if (now) { z = z1; [ux, vy] = fitView(z1, wu - (ax - W / 2) / z1, wv - (ay - H / 2) / z1); tgt = null; dirty = true; }
      else go(z1, wu - (ax - W / 2) / z1, wv - (ay - H / 2) / z1);
    }
    function zoomInto(c) {                                              // far enough that the merged sites come apart
      const us = c.ids.map(i => P[i].u), vs = c.ids.map(i => P[i].v);
      const sp = Math.max(Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs), 1e-6);
      go(Math.max(z * 2, Math.min(0.45 * Math.min(W, H) / sp, z * 6)), (Math.max(...us) + Math.min(...us)) / 2, (Math.max(...vs) + Math.min(...vs)) / 2);
    }
    function hit(x, y, touch) {                                          // the point whose edge is nearest the pointer
      let best = null, bs = 1e9;
      cl.forEach(c => { const r = RC(c), d = Math.hypot(X(c.u) - x, Y(c.v) - y); if (d <= r + (touch ? 12 : 5) && d - r < bs) { bs = d - r; best = c; } });
      return best;
    }
    const HINT = 'Tap a site for details.';
    const items = (n, k) => [n ? `${fmt(n)} labeled recording${n > 1 ? 's' : ''}` : '', k ? `${fmt(k)} soundscape sample${k > 1 ? 's' : ''}` : ''].filter(Boolean).join('<br>');
    function card(c, touch) {
      if (c.ids.length === 1) {
        const q = P[c.ids[0]], yrs = q.y ? (q.y[0] === q.y[1] ? `${q.y[0]}` : `${q.y[0]}–${q.y[1]}`) : '';
        return `<div class="pg">${q.p}</div><div class="st">${q.s}</div><div>${items(q.n, q.k)}</div>` +
          `<div>${[yrs, `${q.d} deployment${q.d > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}</div>` + (q.top.length ? `<div class="lb">${q.top.join(', ')}</div>` : '');
      }
      const ss = c.ids.map(i => P[i]).sort((a, b) => b.m - a.m), N = 5;
      return `<div class="pg">${ss.length} sites</div><div>${items(ss.reduce((s, q) => s + q.n, 0), ss.reduce((s, q) => s + q.k, 0))}</div>` +
        ss.slice(0, N).map(q => `<div class="li">${q.s}<span> · ${q.p}</span></div>`).join('') + (ss.length > N ? `<div class="li"><span>and ${ss.length - N} more</span></div>` : '') +
        (z < ZMAX - 0.01 ? `<div class="hn">${touch ? 'Tap' : 'Click'} to zoom in</div>` : '');
    }
    // phones: the details go in a card under the map; wider screens: a readout beside the point
    const narrow = () => ui.info && getComputedStyle(ui.info).display !== 'none';
    function show(c, touch) {
      if ((c && c.key) === (hov && hov.key)) return; hov = c; dirty = true;
      if (narrow()) { ui.info.innerHTML = c ? card(c, true) : HINT; ui.info.classList.toggle('on', !!c); if (ui.tip) ui.tip.classList.remove('on'); return; }
      const tip = ui.tip; if (!tip) return;
      if (!c) { tip.classList.remove('on'); return; }
      tip.innerHTML = card(c, touch);
      // right, left, below or above the point: the first that fits in the panel without covering it
      const px = X(c.u), py = Y(c.v), tw = tip.offsetWidth || 220, th = tip.offsetHeight || 90, g = RC(c) + 10;
      const yc = clamp(py - th / 2, 6, H - th - 6), xc = clamp(px - tw / 2, 6, W - tw - 6);
      const cand = [[px + g, yc], [px - g - tw, yc], [xc, py + g], [xc, py - g - th]];
      const fits = ([x, y]) => x >= 6 && x + tw <= W - 6 && y >= 6 && y + th <= H - 6 && (x >= px + g - 1 || x + tw <= px - g + 1 || y >= py + g - 1 || y + th <= py - g + 1);
      const [lx, ly] = cand.find(fits) || [xc, py > H / 2 ? 6 : H - th - 6];
      tip.style.left = `${lx}px`; tip.style.top = `${ly}px`; tip.classList.add('on');
    }
    function tap(x, y, touch) {
      const c = hit(x, y, touch);
      if (c && c.ids.length > 1 && z < ZMAX - 0.01) { show(null); zoomInto(c); return; }
      show(c, touch);
    }
    // pointer: drag pans, two fingers pinch, a tap picks; Ctrl + wheel (a trackpad pinch) zooms; a plain wheel scrolls the page
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => {
      const [x, y] = pos(e); pts.set(e.pointerId, [x, y]); tgt = null;
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* not supported */ }
      if (pts.size === 1) gest = { kind: 'drag', x, y, u: ux, v: vy, moved: false };
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        gest = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z, wu: (mx - W / 2) / z + ux, wv: (my - H / 2) / z + vy };
      }
    });
    cv.addEventListener('pointermove', e => {
      const [x, y] = pos(e);
      if (!pts.has(e.pointerId)) {                                       // mouse hover
        if (e.pointerType === 'mouse') { const c = hit(x, y, false); show(c, false); cv.style.cursor = c ? 'pointer' : pannable() ? 'grab' : 'default'; }
        return;
      }
      pts.set(e.pointerId, [x, y]);
      if (gest && gest.kind === 'pinch' && pts.size >= 2) {
        const [a, b] = [...pts.values()], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        z = clamp(gest.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / gest.d, 1, ZMAX);
        [ux, vy] = fitView(z, gest.wu - (mx - W / 2) / z, gest.wv - (my - H / 2) / z); dirty = true; show(null);
      } else if (gest && gest.kind === 'drag') {
        const dx = x - gest.x, dy = y - gest.y;
        if (!gest.moved && Math.hypot(dx, dy) > 5) gest.moved = true;
        if (gest.moved && pannable()) { [ux, vy] = fitView(z, gest.u - dx / z, gest.v - dy / z); dirty = true; show(null); cv.style.cursor = 'grabbing'; }
      }
    });
    const lift = e => {
      const had = pts.delete(e.pointerId); if (!had) return;
      if (e.type === 'pointerup' && gest && gest.kind === 'drag' && !gest.moved && pts.size === 0) { const [x, y] = pos(e); tap(x, y, e.pointerType !== 'mouse'); }
      if (pts.size === 1) { const [p] = [...pts.values()]; gest = { kind: 'drag', x: p[0], y: p[1], u: ux, v: vy, moved: true }; }
      else if (!pts.size) { gest = null; if (e.pointerType === 'mouse') cv.style.cursor = pannable() ? 'grab' : 'default'; }
    };
    cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pts.size) show(null); });
    cv.addEventListener('dblclick', e => { const [x, y] = pos(e); if (!hit(x, y, false)) zoomAt(2, x, y); });
    cv.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); const [x, y] = pos(e); zoomAt(Math.exp(-e.deltaY * 0.01), x, y, true); show(null); }, { passive: false });
    const btn = k => ui.zoom && ui.zoom.querySelector(`[data-z="${k}"]`);
    if (ui.zoom) {
      btn('in').addEventListener('click', () => { show(null); zoomAt(2, W / 2, H / 2); });
      btn('out').addEventListener('click', () => { show(null); zoomAt(0.5, W / 2, H / 2); });
      btn('home').addEventListener('click', () => { show(null); go(1, (-100 - LON_W) * s0, HH / 2); });
    }
    function legend() {
      const ph = small(), vals = ph ? [100, 10000] : [100, 1000, 10000], x0 = 16, yb = H - 14;
      ctx.font = font(10, 400, true);
      const rs = vals.map(v => R(v)), rc = ph ? 8 : 7.5, rr = Math.max(...rs, rc), cy = yb - rr - 2;
      const lab = 'merged sites', wSizes = vals.reduce((s, v, i) => s + 2 * rs[i] + 6 + ctx.measureText(fmt(v)).width + 14, 0);
      const boxW = wSizes + 10 + 2 * rc + 6 + ctx.measureText(lab).width + 12, boxH = rr * 2 + 26;
      ctx.fillStyle = 'rgba(4,6,10,.72)'; ctx.fillRect(x0 - 8, yb - boxH, boxW, boxH + 6);
      ctx.fillStyle = C.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText('Items per site', x0, yb - boxH + 5);
      let x = x0; ctx.textBaseline = 'middle';
      vals.forEach((v, i) => {
        const r = rs[i];
        ctx.strokeStyle = C.amber; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x + r, cy, r, 0, TAU); ctx.stroke();
        ctx.fillStyle = C.ink2; ctx.fillText(fmt(v), x + 2 * r + 6, cy);
        x += 2 * r + 6 + ctx.measureText(fmt(v)).width + 14;
      });
      x += 10; mark(x + rc, cy, rc, 3, 1);
      ctx.font = font(10, 400, true); ctx.fillStyle = C.ink2; ctx.textAlign = 'left'; ctx.fillText(lab, x + 2 * rc + 6, cy);
    }
    function mark(x, y, r, n, a, on) {                                   // a site (n = 1) or merged sites with their count
      if (n > 1) { ctx.strokeStyle = `rgba(255,181,71,${0.45 * a})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, TAU); ctx.fillStyle = 'rgba(4,6,10,.85)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = on ? '#ffd28a' : 'rgba(255,181,71,.9)'; ctx.fill();
      if (n > 1 && r >= 6) { ctx.font = font(r >= 10 ? 11 : 10, 700, true); ctx.fillStyle = '#04060a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y + 0.5); }
    }
    return {
      resize() {                                                        // rebuild only on a real size change (keeps the zoom and pan)
        const w0 = W, h0 = H; ({ W, H, dpr } = fit(cv));
        if (ui.info && !hov) ui.info.innerHTML = HINT;
        if (Relief.rgb && (!built || Math.abs(W - w0) > 0.5 || Math.abs(H - h0) > 0.5)) build(); else dirty = true;
      },
      frame(t, dt) {
        if (clock < 0) clock = 0; else clock += REDUCED ? 99 : dt;
        if (tgt) {                                                      // eased zoom / pan toward the target view
          const k = 1 - Math.exp(-dt * 12);
          z = Math.exp(lerp(Math.log(z), Math.log(tgt.z), k)); ux = lerp(ux, tgt.u, k); vy = lerp(vy, tgt.v, k);
          if (Math.abs(Math.log(z / tgt.z)) < 0.002 && Math.abs(ux - tgt.u) * z < 0.3 && Math.abs(vy - tgt.v) * z < 0.3) { z = tgt.z; ux = tgt.u; vy = tgt.v; tgt = null; }
          [ux, vy] = fitView(z, ux, vy); dirty = true;
        }
        const vk = `${z.toFixed(4)} ${ux.toFixed(2)} ${vy.toFixed(2)}`;
        if (vk !== lastVk) {
          lastVk = vk; dirty = true;
          if (ui.zoom) { btn('in').disabled = z >= ZMAX - 0.01; btn('out').disabled = btn('home').disabled = z <= 1.001; }
          const ta = z > 1.02 ? 'none' : 'pan-y'; if (cv.style.touchAction !== ta) cv.style.touchAction = ta;
        }
        if (!built) return;
        if (zc < 0 || Math.abs(z - zc) > 1e-4) cluster();
        if (clock >= 3 && !dirty) return;
        dirty = false;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        ctx.imageSmoothingQuality = 'high';
        const src = rok ? rimg : bg.width ? bg : null;
        if (src) {                                                      // the visible part of the relief image
          const kx = (rok ? rimg.naturalWidth : bg.width) / WW, ky = (rok ? rimg.naturalHeight : bg.height) / HH;
          const u0 = Math.max(0, ux - W / (2 * z)), u1 = Math.min(WW, ux + W / (2 * z)), v0 = Math.max(0, vy - H / (2 * z)), v1 = Math.min(HH, vy + H / (2 * z));
          ctx.drawImage(src, u0 * kx, v0 * ky, (u1 - u0) * kx, (v1 - v0) * ky, X(u0), Y(v0), (u1 - u0) * z, (v1 - v0) * z);
        }
        cl.forEach(c => {
          const x = X(c.u), y = Y(c.v), r0 = RC(c); if (x < -r0 - 6 || x > W + r0 + 6 || y < -r0 - 6 || y > H + r0 + 6) return;
          const t0 = 0.2 + c.u / WW * 1.3, a = REDUCED ? 1 : eOut(clamp((clock - t0) / 0.35, 0, 1)); if (a <= 0) return;
          const rp = clamp((clock - t0) / 0.9, 0, 1);                         // ripple as the point lands
          if (!REDUCED && rp > 0 && rp < 1) { ctx.strokeStyle = `rgba(255,181,71,${0.55 * (1 - rp)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r0 * a + rp * 16, 0, TAU); ctx.stroke(); }
          mark(x, y, r0 * a, c.ids.length, a, hov && hov.key === c.key);
        });
        if (hov) { const x = X(hov.u), y = Y(hov.v); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, RC(hov) + (hov.ids.length > 1 ? 6 : 4), 0, TAU); ctx.stroke(); }
        legend();
        if (WW * z > W + 1 && (z > 1.02 || small())) {                 // where the view is, when the map is wider than the panel
          const bw = W * W / (WW * z), bx = (ux - W / (2 * z)) / WW * W;
          ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(0, H - 3, W, 3); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(bx, H - 3, bw, 3);
        }
        if (HH * z > H + 1 && z > 1.02) {
          const bh = H * H / (HH * z), by = (vy - H / (2 * z)) / HH * H;
          ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(W - 3, 0, 3, H); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(W - 3, by, 3, bh);
        }
      }
    };
  }

  /* ================================================================ streamlines (GDP 15 m currents, flat map) */
  function Flow(cv) {
    const ctx = cv.getContext('2d'), bg = document.createElement('canvas');
    let W = 0, H = 0, dpr = 1, lines = [], view = null, building = 0;
    const LAT_N = 72, LAT_S = -66;
    function rebuild() {
      const s = H / (LAT_N - LAT_S); let lonSpan = W / s, lonW = -30 - lonSpan / 2;
      if (lonSpan > 360) { lonSpan = 360; lonW = -180; }
      view = { s, lonW, sx: W / lonSpan, latN: LAT_N };
      const id = ++building;
      Relief.ready.then(() => {
        if (id !== building) return;
        const sc = Math.min(1, 1100 / W), w = Math.round(W * sc), h = Math.round(H * sc);
        bg.width = w; bg.height = h;
        Relief.paint(bg.getContext('2d'), w, h, (x, y) => [LAT_N - y / sc / view.s, view.lonW + x / sc / view.sx], 0.6);
        setTimeout(() => { if (id === building) trace(); }, 30);
      });
    }
    function vel(x, y) {
      const lat = view.latN - y / view.s, lon = view.lonW + x / view.sx;
      const v = Cur.bil(lat, lon); if (!v) return null;
      const vx = v[0] / Math.max(0.15, Math.cos(lat * D2R)) * view.sx, vy = -v[1] * view.s, m = Math.hypot(vx, vy);
      return m < 1e-9 ? null : [vx / m, vy / m, Math.hypot(v[0], v[1])];
    }
    function trace() {
      const dsep = clamp(Math.min(W, H) / 46, 9, 16), dtest = dsep * 0.45, cs = dtest, gw = Math.ceil(W / cs) + 1, gh = Math.ceil(H / cs) + 1;
      const grid = new Array(gw * gh);
      const near = (x, y, d, own) => {
        const gx = (x / cs) | 0, gy = (y / cs) | 0, r = Math.ceil(d / cs);
        for (let j = gy - r; j <= gy + r; j++) for (let i = gx - r; i <= gx + r; i++) {
          if (i < 0 || j < 0 || i >= gw || j >= gh) continue; const cell = grid[j * gw + i]; if (!cell) continue;
          for (let k = 0; k < cell.length; k += 3) { if (cell[k + 2] === own) continue; if (Math.hypot(cell[k] - x, cell[k + 1] - y) < d) return true; }
        }
        return false;
      };
      const add = (x, y, own) => { const i = (x / cs) | 0, j = (y / cs) | 0, k = j * gw + i; (grid[k] || (grid[k] = [])).push(x, y, own); };
      const out = [], R = rng(11), seeds = [];
      for (let y = dsep / 2; y < H; y += dsep) for (let x = dsep / 2; x < W; x += dsep) seeds.push([x + (R() - 0.5) * dsep * 0.6, y + (R() - 0.5) * dsep * 0.6]);
      for (let i = seeds.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [seeds[i], seeds[j]] = [seeds[j], seeds[i]]; }
      const h = 1.5, maxN = 260;
      seeds.forEach(([sx, sy], li) => {
        const v0 = vel(sx, sy); if (!v0 || v0[2] < 0.03 || near(sx, sy, dsep, -1)) return;
        const half = dir => {
          const pts = []; let x = sx, y = sy;
          for (let n = 0; n < maxN; n++) {
            const a = vel(x, y); if (!a || a[2] < 0.02) break;
            const mx = x + dir * a[0] * h * 0.5, my = y + dir * a[1] * h * 0.5, b = vel(mx, my); if (!b) break;
            x += dir * b[0] * h; y += dir * b[1] * h;
            if (x < 0 || y < 0 || x >= W || y >= H || near(x, y, dtest, li)) break;
            pts.push([x, y, b[2]]);
          }
          return pts;
        };
        const back = half(-1).reverse(), fwd = half(1), pts = [...back, [sx, sy, v0[2]], ...fwd];
        if (pts.length < 14) return;
        pts.forEach(([x, y]) => add(x, y, li));
        const sp = pts.reduce((a, q) => a + q[2], 0) / pts.length;
        out.push({ pts, sp, ph: R() * 400 });
      });
      lines = out;
      // base layer: faint lines
      const c2 = bg.getContext('2d'), sc = bg.width / W;
      c2.save(); c2.scale(sc, sc); c2.lineWidth = 0.8; c2.strokeStyle = 'rgba(120,170,230,.16)';
      lines.forEach(L => { c2.beginPath(); L.pts.forEach(([x, y], i) => (i ? c2.lineTo(x, y) : c2.moveTo(x, y))); c2.stroke(); });
      c2.restore();
    }
    return {
      resize() { const o = [W, H]; ({ W, H, dpr } = fit(cv)); if (o[0] !== W || o[1] !== H) { lines = []; rebuild(); } },
      frame(t) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        if (bg.width) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bg, 0, 0, W, H); }
        if (!lines.length) return;
        ctx.lineCap = 'round'; ctx.globalCompositeOperation = 'lighter';
        const B = [[0, 0.1, 'rgba(80,140,220,.38)', 0.8, 26], [0.1, 0.2, 'rgba(110,180,255,.55)', 1, 40], [0.2, 0.4, 'rgba(150,215,255,.75)', 1.25, 60], [0.4, 9, 'rgba(235,250,255,.95)', 1.6, 90]];
        B.forEach(([a, b, col, lw, spd]) => {
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash([14, 46]);
          lines.forEach(L => {
            if (L.sp < a || L.sp >= b) return;
            ctx.lineDashOffset = -(REDUCED ? 0 : t * spd) - L.ph;
            ctx.beginPath(); L.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
          });
        });
        ctx.setLineDash([]); ctx.globalCompositeOperation = 'source-over';
      }
    };
  }

  /* ================================================================ synthetic sea surface (illustration) */
  function Sea(cv) {
    const ctx = cv.getContext('2d'), g = 9.81, Hs = 2.5, Tp = 9, fp = 1 / Tp, gam = 3.3, s = 10, th0 = 75 * D2R;
    const R = rng(3), N = 56, comps = [];
    const f0 = 0.6 * fp, f1 = 3.2 * fp, df = (f1 - f0) / N;
    for (let i = 0; i < N; i++) {
      const f = f0 + (i + R()) * df, sg = f <= fp ? 0.07 : 0.09;
      const S = Math.pow(f, -5) * Math.exp(-1.25 * Math.pow(fp / f, 4)) * Math.pow(gam, Math.exp(-Math.pow(f - fp, 2) / (2 * sg * sg * fp * fp)));
      let th; for (;;) { const c = (R() - 0.5) * Math.PI * 1.6; if (R() < Math.pow(Math.cos(c / 2), 2 * s)) { th = th0 + c; break; } }
      const w = TAU * f, k = w * w / g;
      comps.push({ S, w, kx: k * Math.cos(th), ky: k * Math.sin(th), ph: R() * TAU });
    }
    const m0 = comps.reduce((a, c) => a + c.S * df, 0), sc = Hs / (4 * Math.sqrt(m0));
    comps.forEach(c => { c.a = Math.sqrt(2 * c.S * df) * sc; });
    let W = 0, H = 0, dpr = 1, clock = 0;
    const NX = 120, NY = 58, X0 = -170, X1 = 170, Y0 = 8, Y1 = 420, CAM = 22;
    const eta = new Float32Array(NX);
    return {
      resize() { ({ W, H, dpr } = fit(cv)); },
      frame(t, dt) {
        clock += REDUCED ? 0 : dt;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        const hor = H * 0.24, f = W * 0.62, cx = W / 2;
        const bgG = ctx.createLinearGradient(0, 0, 0, H); bgG.addColorStop(0, '#060a10'); bgG.addColorStop(1, '#03050a');
        for (let j = NY - 1; j >= 0; j--) {
          const yy = Y0 + (Y1 - Y0) * Math.pow(j / (NY - 1), 1.35), z = yy + 12;
          for (let i = 0; i < NX; i++) {
            const xx = X0 + (X1 - X0) * i / (NX - 1); let e = 0;
            for (let k = 0; k < N; k++) { const c = comps[k]; e += c.a * Math.cos(c.kx * xx + c.ky * yy - c.w * clock + c.ph); }
            eta[i] = e;
          }
          const crest = new Path2D();
          for (let i = 0; i < NX; i++) {
            const xx = X0 + (X1 - X0) * i / (NX - 1), X = cx + f * xx / z, Y = hor + f * (CAM - eta[i] * 2.2) / z * 0.42;
            i ? crest.lineTo(X, Y) : crest.moveTo(X, Y);
          }
          const near = 1 - j / (NY - 1);
          const body = new Path2D(crest); body.lineTo(W + 10, H + 10); body.lineTo(-10, H + 10); body.closePath();
          ctx.fillStyle = bgG; ctx.fill(body);
          ctx.strokeStyle = `rgba(${lerp(70, 160, near) | 0},${lerp(130, 215, near) | 0},255,${lerp(0.18, 0.95, Math.pow(near, 0.8))})`;
          ctx.lineWidth = lerp(0.6, 1.5, near); ctx.stroke(crest);
        }
        ctx.font = font(10.5, 400, true); ctx.fillStyle = C.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText(W < 560 ? `Hs ${Hs} m · Tp ${Tp} s · γ ${gam} · s = ${s}` : `Hs ${Hs} m · Tp ${Tp} s · γ ${gam} · cos-2s, s = ${s} · ${N} components`, 14, H - 12);
      }
    };
  }

  /* ================================================================ track + expected bearing-time record (illustration) */
  function Track(planCv, btrCv, ro) {
    const pc = planCv.getContext('2d'), bc = btrCv.getContext('2d');
    const T = 20 * 60, v = 12 * 0.514444 / 1000, xc = 1.2, y0 = v * T / 2;   // km, km/s
    const pos = t => [xc, y0 - v * t];                                       // straight track, heading 180
    const brg = t => { const [x, y] = pos(t); return ((Math.atan2(x, y) / D2R) + 360) % 360; };
    const rng2 = t => Math.hypot(...pos(t));
    const rr = t => { const [x, y] = pos(t); return -y * v / Math.hypot(x, y) * 1000; };     // m/s
    let pw = 0, ph = 0, pd = 1, bw = 0, bh = 0, bd = 1;
    const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    function plan(tn) {
      pc.setTransform(pd, 0, 0, pd, 0, 0); pc.clearRect(0, 0, pw, ph);
      const TOP = 46, RO_W = 260, RO_H = 112;          // header labels; HTML readout (bottom left)
      let cx, cy, R;
      if (pw - RO_W > (ph - TOP) * 0.9) { R = Math.min((ph - TOP - 24) / 2, (pw - RO_W - 40) / 2); cx = RO_W + 10 + (pw - RO_W - 10) / 2; cy = TOP + (ph - TOP) / 2; }
      else { R = Math.max(30, Math.min(pw / 2 - 30, (ph - TOP - RO_H - 24) / 2)); cx = pw / 2; cy = TOP + 12 + R; }
      const sc = R / 4.5;
      const P = ([x, y]) => [cx + x * sc, cy - y * sc];
      // rings + bearings
      pc.strokeStyle = C.line2; pc.lineWidth = 1;
      for (let r = 1; r <= 4; r++) { pc.beginPath(); pc.arc(cx, cy, r * sc, 0, TAU); pc.stroke(); }
      pc.font = font(10, 400, true); pc.fillStyle = C.ink3; pc.textAlign = 'left'; pc.textBaseline = 'middle';
      const tiny = R < 120;
      pc.textAlign = 'right';
      for (let r = tiny ? 2 : 1; r <= 4; r += tiny ? 2 : 1) pc.fillText(`${r} km`, cx - 5, cy - r * sc + 8);
      for (let b = 0; b < 360; b += 30) {
        const a = b * D2R, r0 = 4 * sc, r1 = 4.15 * sc;
        pc.beginPath(); pc.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); pc.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1); pc.stroke();
        if (tiny && b % 90) continue;
        const rl = 4 * sc + (tiny ? 13 : 0.4 * sc);
        pc.textAlign = 'center'; pc.fillText(b === 0 ? 'N' : `${b}°`, cx + Math.sin(a) * rl, cy - Math.cos(a) * rl);
      }
      // full track (future dashed), travelled solid
      pc.setLineDash([4, 5]); pc.strokeStyle = 'rgba(255,255,255,.22)'; pc.beginPath(); pc.moveTo(...P(pos(0))); pc.lineTo(...P(pos(T))); pc.stroke(); pc.setLineDash([]);
      pc.strokeStyle = C.amber; pc.lineWidth = 2; pc.beginPath(); pc.moveTo(...P(pos(0))); pc.lineTo(...P(pos(tn))); pc.stroke();
      pc.fillStyle = 'rgba(255,181,71,.9)';
      for (let s = 0; s <= tn; s += 60) { const [x, y] = P(pos(s)); pc.beginPath(); pc.arc(x, y, 2.2, 0, TAU); pc.fill(); }
      // CPA
      const cpa = P(pos(T / 2)), passed = tn >= T / 2;
      pc.strokeStyle = passed ? C.cyan : 'rgba(143,220,255,.3)'; pc.setLineDash([2, 3]); pc.beginPath(); pc.moveTo(cx, cy); pc.lineTo(...cpa); pc.stroke(); pc.setLineDash([]);
      pc.beginPath(); pc.arc(cpa[0], cpa[1], 7, 0, TAU); pc.stroke();
      if (passed) {
        const txt = 'CPA 1.2 km'; pc.font = font(10.5, 500, true); pc.textAlign = 'left'; pc.textBaseline = 'middle';
        const w = pc.measureText(txt).width, y = cpa[1] + 22;
        const x = cpa[0] + 14 + w < cx + 4 * sc - 4 ? cpa[0] + 14 : cpa[0] - 14 - w;     // inside the outer ring, clear of its labels
        pc.fillStyle = 'rgba(4,6,10,.85)'; pc.beginPath(); pc.roundRect(x - 6, y - 10, w + 12, 20, 4); pc.fill();
        pc.fillStyle = C.cyan; pc.fillText(txt, x, y);
      }
      // line of sight + ship
      const sp = P(pos(tn));
      pc.strokeStyle = 'rgba(255,181,71,.45)'; pc.lineWidth = 1; pc.beginPath(); pc.moveTo(cx, cy); pc.lineTo(...sp); pc.stroke();
      pc.save(); pc.translate(...sp); pc.rotate(Math.PI); pc.fillStyle = '#fff';
      pc.beginPath(); pc.moveTo(0, -9); pc.lineTo(5.5, 7); pc.lineTo(0, 4); pc.lineTo(-5.5, 7); pc.closePath(); pc.fill(); pc.restore();
      // receiver
      pc.fillStyle = C.blue; pc.beginPath(); pc.arc(cx, cy, 5, 0, TAU); pc.fill();
      pc.strokeStyle = 'rgba(61,155,255,.5)'; pc.beginPath(); pc.arc(cx, cy, 11, 0, TAU); pc.stroke();
    }
    function btr(tn) {
      bc.setTransform(bd, 0, 0, bd, 0, 0); bc.clearRect(0, 0, bw, bh);
      const top = SMALL.matches ? 62 : 46, pl = { x: 52, y: top, w: bw - 52 - 22, h: bh - top - 46 };
      const X = b => pl.x + b / 180 * pl.w, Y = s => pl.y + s / T * pl.h;
      bc.strokeStyle = C.line; bc.lineWidth = 1;
      for (let b = 0; b <= 180; b += 30) { bc.beginPath(); bc.moveTo(X(b), pl.y); bc.lineTo(X(b), pl.y + pl.h); bc.stroke(); }
      for (let s = 0; s <= T; s += 300) { bc.beginPath(); bc.moveTo(pl.x, Y(s)); bc.lineTo(pl.x + pl.w, Y(s)); bc.stroke(); }
      bc.strokeStyle = C.line2; bc.strokeRect(pl.x + 0.5, pl.y + 0.5, pl.w - 1, pl.h - 1);
      bc.font = font(10, 400, true); bc.fillStyle = C.ink3; bc.textAlign = 'center'; bc.textBaseline = 'top';
      for (let b = 0; b <= 180; b += 30) bc.fillText(`${b}°`, X(b), pl.y + pl.h + 6);
      bc.fillText('Bearing from the recorder (degrees true)', pl.x + pl.w / 2, pl.y + pl.h + 22);
      bc.textAlign = 'right'; bc.textBaseline = 'middle';
      for (let s = 0; s <= T; s += 300) bc.fillText(mmss(s), pl.x - 6, Y(s));
      // trace
      bc.strokeStyle = C.amber; bc.lineWidth = 2; bc.shadowColor = 'rgba(255,181,71,.6)'; bc.shadowBlur = 8; bc.beginPath();
      for (let s = 0; s <= tn; s += 5) { const x = X(brg(s)), y = Y(s); s ? bc.lineTo(x, y) : bc.moveTo(x, y); }
      bc.stroke(); bc.shadowBlur = 0;
      if (tn >= T / 2) {
        const x = X(90), y = Y(T / 2); bc.fillStyle = C.cyan; bc.beginPath(); bc.arc(x, y, 4, 0, TAU); bc.fill();
        bc.font = font(10.5, 500, true); bc.textAlign = 'left'; bc.fillText('CPA', x + 8, y);
      }
      // playhead
      const yp = Y(tn); bc.strokeStyle = 'rgba(255,255,255,.6)'; bc.lineWidth = 1; bc.beginPath(); bc.moveTo(pl.x, yp); bc.lineTo(pl.x + pl.w, yp); bc.stroke();
      bc.fillStyle = '#fff'; bc.beginPath(); bc.arc(X(brg(tn)), yp, 4, 0, TAU); bc.fill();
      bc.strokeStyle = '#fff'; bc.beginPath(); bc.arc(X(brg(tn)), yp, 9, 0, TAU); bc.stroke();
    }
    return {
      resize() { ({ W: pw, H: ph, dpr: pd } = fit(planCv)); ({ W: bw, H: bh, dpr: bd } = fit(btrCv)); },
      frame(t, dt, p) {
        const tn = T * sstep(0.06, 0.94, p);
        plan(tn); btr(tn);
        if (ro) ro.innerHTML = `<b>Time</b>${mmss(tn)} from recording start<br><b>Range</b>${rng2(tn).toFixed(2)} km<br><b>Bearing</b>${brg(tn).toFixed(0).padStart(3, '0')}° true<br><b>Range rate</b>${rr(tn) >= 0 ? '+' : '−'}${Math.abs(rr(tn)).toFixed(1)} m/s`;
      }
    };
  }

  /* ================================================================ simulated modem packet (illustration) */
  function Acomms(cv, ui) {
    const ctx = cv.getContext('2d'), noise = document.createElement('canvas');
    const text = 'Hello World', bits = [];
    [...text].forEach(ch => { const b = ch.charCodeAt(0).toString(2).padStart(8, '0'); [...b].forEach(x => bits.push(+x)); });
    const SYNC = 1.1, GUARD = 0.35, BIT = 0.1, TOT = SYNC + GUARD + bits.length * BIT;   // drawing units, not seconds
    let W = 0, H = 0, dpr = 1, clock = 0, lastB = -2;
    if (ui.hello) ui.hello.innerHTML = [...text].map(c => `<span>${c === ' ' ? '&nbsp;' : c}</span>`).join('');
    const letters = ui.hello ? [...ui.hello.children] : [];
    function buildNoise() {
      const w = Math.max(1, Math.round(W / 2)), h = Math.max(1, Math.round(H / 2)); noise.width = w; noise.height = h;
      const c2 = noise.getContext('2d'), id = c2.createImageData(w, h), d = id.data, R = rng(5), mg = ramp(MAGMA.map(([o, c]) => [o, c]));
      for (let i = 0; i < w * h; i++) { const v = Math.pow(R(), 2.2) * 0.42 + 0.04 * (1 - (i / w | 0) / h); const c = mg(v); d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
      c2.putImageData(id, 0, 0);
    }
    return {
      resize() { ({ W, H, dpr } = fit(cv)); buildNoise(); },
      frame(t, dt) {
        clock += dt;
        const cyc = 11.5, ph = REDUCED ? 1 : clamp((clock % cyc) / 9, 0, 1), u = ph * TOT;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 0.9; ctx.drawImage(noise, 0, 0, W, H); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true;
        const x0 = 26, x1 = W - 26, X = q => x0 + q / TOT * (x1 - x0);
        const yLo = H * 0.8, yHi = Math.max(H * 0.2, 56), y0 = H * 0.6, y1 = Math.max(H * 0.42, 86);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, X(u), H); ctx.clip();
        ctx.lineCap = 'round'; ctx.shadowBlur = 14;
        ctx.shadowColor = 'rgba(252,200,140,.9)'; ctx.strokeStyle = '#fde7b4'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(X(0.05), yLo); ctx.lineTo(X(SYNC - 0.05), yHi); ctx.stroke();
        bits.forEach((b, i) => {
          const a = SYNC + GUARD + i * BIT, y = b ? y1 : y0;
          ctx.strokeStyle = b ? '#fcd59a' : '#f59a6a'; ctx.shadowColor = b ? 'rgba(252,213,154,.8)' : 'rgba(245,154,106,.8)';
          ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(X(a + 0.012), y); ctx.lineTo(X(a + BIT - 0.012), y); ctx.stroke();
        });
        ctx.restore(); ctx.shadowBlur = 0;
        if (ph < 1) { ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(X(u), 0, 1, H); }
        // annotations
        ctx.font = font(10.5, 500, true); ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillStyle = C.ink2;
        const nar = W < 560, ends = [-1e9, -1e9, -1e9];
        [[0.05, 'SYNC SWEEP'], [SYNC, nar ? 'GUARD' : 'GUARD 25 ms'], [SYNC + GUARD, nar ? `DATA · ${bits.length} BITS` : `DATA · ${bits.length} BITS · MSB FIRST`]].forEach(([q, txt]) => {
          const x = X(q), w = ctx.measureText(txt).width;
          let row = ends.findIndex(e => x > e + 12); if (row < 0) row = 2;                 // first row where it does not touch
          ends[row] = x + w;
          if (u >= q) ctx.fillText(txt, x, H * 0.84 + row * 17);
        });
        ctx.textAlign = 'right'; ctx.fillStyle = C.ink3; ctx.textBaseline = 'middle';
        ctx.fillText('f₁ = 1', x1, y1 - 16); ctx.fillText('f₀ = 0', x1, y0 + 16);
        // DOM: letters + bits
        const bi = Math.floor((u - SYNC - GUARD) / BIT);
        if (bi !== lastB) {
          lastB = bi;
          letters.forEach((el, i) => { el.className = bi >= (i + 1) * 8 ? 'done' : bi >= i * 8 ? 'on' : ''; });
          if (ui.bits) {
            let h = '';
            for (let i = 0; i < bits.length; i++) { const cls = i < bi ? 'done' : i === bi ? 'on' : ''; h += `<span class="${cls}">${bits[i]}</span>${i % 8 === 7 ? ' ' : ''}`; }
            const ch = clamp(Math.floor(bi / 8), 0, 10);
            ui.bits.innerHTML = `<div>${h}</div><div style="margin-top:8px">${bi < 0 ? 'synchronizing…' : `'${text[ch]}' = 0x${text.charCodeAt(ch).toString(16).toUpperCase()} = ${text.charCodeAt(ch).toString(2).padStart(8, '0')}`}</div>`;
          }
        }
      }
    };
  }

  /* ================================================================ region project: exploded layer stack */
  function Region(rig, tree) {
    const layers = ['Bathymetry · GEBCO', 'Sound speed · WOA23', 'Seabed', 'Magnetic anomaly', 'Vessel traffic', 'Currents', 'Recordings'];
    const R = rng(21), plates = [];
    const box = { s: 42.0, n: 44.6, w: -70.2, e: -66.4 }, ext = { s: 39, n: 46, w: -72.5, e: -63.5 };
    const tabs = {};
    const vn = (x, y, sd) => {
      const g = tabs[sd] || (tabs[sd] = (() => { const r = rng(sd), a = new Float32Array(256); for (let i = 0; i < 256; i++) a[i] = r(); return a; })());
      const f = (a, b) => g[((a & 15) * 16 + (b & 15))], xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, s = q => q * q * (3 - 2 * q);
      return lerp(lerp(f(xi, yi), f(xi + 1, yi), s(u)), lerp(f(xi, yi + 1), f(xi + 1, yi + 1), s(u)), s(v));
    };
    const fbm = (x, y, sd) => vn(x, y, sd) * 0.6 + vn(x * 2.1, y * 2.1, sd + 1) * 0.3 + vn(x * 4.3, y * 4.3, sd + 2) * 0.1;
    // each layer = a 256 x 256 texture, drawn onto the one canvas as a flat sheet (orthographic tilt, affine map)
    const ctx = rig.getContext('2d');
    let dirty = true;
    layers.forEach((name, i) => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; plates.push({ cv, i, name }); });
    function paint() {
      plates.forEach(({ cv, i }) => {
        const c = cv.getContext('2d'), id = c.createImageData(256, 256), d = id.data;
        const blue = ramp([[0, '#06162c'], [0.5, '#1f64b3'], [1, '#bfe2ff']]);
        const div = ramp([[0, '#2a5fa8'], [0.5, '#151a22'], [1, '#b8563f']]);
        const sed = [[48, 62, 74], [74, 66, 52], [58, 74, 64], [86, 80, 70]];
        for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
          const o = (y * 256 + x) * 4, u = x / 256, v = y / 256; let col = [10, 16, 25], a = 255;
          if (i === 0 && Relief.rgb) {
            const lat = ext.n - v * (ext.n - ext.s), lon = ext.w + u * (ext.e - ext.w);
            const fr = (Relief.G.lat0 - lat) / 0.5, fc = (lon - Relief.G.lon0) / 0.5, r0 = Math.floor(fr), c0 = Math.floor(fc), aa = fr - r0, bb = fc - c0, NW = Relief.NW, rg = Relief.rgb;
            col = [0, 1, 2].map(k => { const q = (rr, cc) => rg[(rr * NW + cc) * 3 + k]; return (q(r0, c0) * (1 - bb) + q(r0, c0 + 1) * bb) * (1 - aa) + (q(r0 + 1, c0) * (1 - bb) + q(r0 + 1, c0 + 1) * bb) * aa; });
            col = col.map(q => q * 1.35);
          } else if (i === 1) col = blue(0.25 + 0.55 * fbm(u * 3, v * 3, 4) + 0.2 * v);
          else if (i === 2) { const q = fbm(u * 5, v * 5, 9); col = sed[q < 0.38 ? 0 : q < 0.5 ? 1 : q < 0.62 ? 2 : 3]; }
          else if (i === 3) col = div(0.5 + 0.5 * Math.sin((u * 1.4 + v * 0.9) * 14 + fbm(u * 4, v * 4, 12) * 6) * (0.4 + 0.6 * fbm(u * 2, v * 2, 13)));
          else if (i === 4) { const l1 = Math.abs(v - (0.25 + 0.5 * u + 0.08 * Math.sin(u * 7))), l2 = Math.abs(u - (0.7 - 0.3 * v)); const q = Math.exp(-l1 * l1 / 0.0006) + 0.7 * Math.exp(-l2 * l2 / 0.0004) + 0.15 * fbm(u * 8, v * 8, 31); col = [10 + 240 * q * 0.9, 14 + 170 * q, 22 + 60 * q]; }
          else if (i === 5) col = [8, 14, 24];
          else { col = [8, 12, 18]; a = 235; }
          d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = a;
        }
        c.putImageData(id, 0, 0);
        if (i === 5) { c.strokeStyle = 'rgba(143,220,255,.75)'; c.lineWidth = 1.4; for (let y = 16; y < 256; y += 26) for (let x = 16; x < 256; x += 26) { const a2 = fbm(x / 90, y / 90, 41) * TAU * 1.4, L = 7 + 7 * fbm(x / 60, y / 60, 43); c.beginPath(); c.moveTo(x - Math.cos(a2) * L, y - Math.sin(a2) * L); c.lineTo(x + Math.cos(a2) * L, y + Math.sin(a2) * L); c.lineTo(x + Math.cos(a2 - 2.6) * 4 + Math.cos(a2) * (L - 1), y + Math.sin(a2 - 2.6) * 4 + Math.sin(a2) * (L - 1)); c.stroke(); } }
        if (i === 6) { const r2 = rng(8); for (let k = 0; k < 9; k++) { const x = 40 + r2() * 176, y = 40 + r2() * 176; c.fillStyle = C.blue; c.beginPath(); c.arc(x, y, 4, 0, TAU); c.fill(); c.strokeStyle = 'rgba(61,155,255,.45)'; c.beginPath(); c.arc(x, y, 11, 0, TAU); c.stroke(); } }
      });
    }
    Relief.ready.then(() => { paint(); dirty = true; }); paint();
    const bx = { l: (box.w - ext.w) / (ext.e - ext.w) * 100, t: (ext.n - box.n) / (ext.n - ext.s) * 100, r: (box.e - ext.w) / (ext.e - ext.w) * 100, b: (ext.n - box.s) / (ext.n - ext.s) * 100 };
    const lines = [
      ['d', 'project_gulf_of_maine_20261221T0930Z/'],
      ['', '├── project.json            ', 'h', 'SHA-256 of every file'],
      ['', '├── README.txt'],
      ['', '├── groups.json             ', 'c', 'group "Region: Gulf of Maine"'],
      ['d', '├── library/'],
      ['', '│   ├── bathymetry/gebco_2026/   ', 'c', 'region.json · region_f1.npy'],
      ['', '│   ├── sound_speed/woa23/       ', 'c', 'c · t_an · s_an · in_area'],
      ['', '│   ├── seabed/                  ', 'c', 'lithology · thickness · samples'],
      ['', '│   ├── magnetic/                ', 'c', 'emag2v3 · models'],
      ['', '│   ├── shipping/                ', 'c', 'four traffic datasets'],
      ['', '│   ├── currents/ waves/ wind/   ', 'c', 'climatologies, every month'],
      ['', '│   ├── tracks/tracks.sqlite     ', 'c', 'tracks inside the area'],
      ['', '│   ├── catalog.sqlite           ', 'c', 'recordings made inside'],
      ['', '│   └── clips/                   ', 'c', 'FLAC + sidecars, bit-exact'],
      ['d', '└── netcdf/                   ', 'c', 'every layer as NetCDF']
    ];
    tree.innerHTML = lines.map(([k, a, k2, b]) => `<span class="l"><span class="${k}">${a}</span>${b ? `<span class="${k2}">${b}</span>` : ''}</span>`).join('');
    const tl = [...tree.children];
    const narrow = matchMedia('(max-width: 900px)');
    let W = 0, H = 0, dpr = 1, lastP = -1;
    const poly = q => { ctx.moveTo(q[0][0], q[0][1]); for (let k = 1; k < q.length; k++) ctx.lineTo(q[k][0], q[k][1]); ctx.closePath(); };
    function draw(p) {
      const e = eIO(sstep(0.02, 0.4, p)), cutK = eIO(sstep(0.32, 0.6, p)), dim = sstep(0.55, 0.72, p);
      const rx = lerp(62, 56, e) * D2R, rz = lerp(-44, -34, p) * D2R;
      const nar = narrow.matches, capH = nar ? 58 : 0, avail = H - capH;
      ctx.font = font(11, 400, true);
      const labW = nar ? 0 : Math.max(...plates.map(q => ctx.measureText(q.name.toUpperCase()).width)) + 26;
      const s = Math.max(100, nar ? Math.min(W * 0.66, avail * 0.62) : Math.min(W * 0.56, avail * 0.6, (W - labW - 16) / 1.42));
      const gap = lerp(0.012, 0.125, e) * s;
      const cz = Math.cos(rz), sz = Math.sin(rz), cX = Math.cos(rx), sX = Math.sin(rx);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const halfW = 0.5 * s * (Math.abs(cz) + Math.abs(sz));
      const cx = clamp(W / 2 - labW / 2, halfW + 6, Math.max(halfW + 6, W - halfW - labW - 6)), cy = avail / 2 + (nar ? 4 : 0);
      const P = (u, v, z) => { const x = (u - 0.5) * s, y = (v - 0.5) * s; return [cx + x * cz - y * sz, cy + (x * sz + y * cz) * cX - z * sX]; };
      const cu0 = lerp((bx.l + bx.r) / 200, bx.l / 100, cutK), cu1 = lerp((bx.l + bx.r) / 200, bx.r / 100, cutK);
      const cv0 = lerp((bx.t + bx.b) / 200, bx.t / 100, cutK), cv1 = lerp((bx.t + bx.b) / 200, bx.b / 100, cutK);
      plates.forEach(({ cv, i }) => {                                     // bottom plate first: later plates lie in front
        const z = (i - 3) * gap, quad = [P(0, 0, z), P(1, 0, z), P(1, 1, z), P(0, 1, z)];
        ctx.beginPath(); poly(quad); ctx.fillStyle = '#081019'; ctx.fill();
        const [ox, oy] = quad[0];
        ctx.setTransform(dpr * s * cz / 256, dpr * s * sz * cX / 256, -dpr * s * sz / 256, dpr * s * cz * cX / 256, dpr * ox, dpr * oy);
        ctx.imageSmoothingQuality = 'high'; ctx.globalAlpha = 0.95; ctx.drawImage(cv, 0, 0); ctx.globalAlpha = 1;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (cutK > 0.01) {
          const cq = [P(cu0, cv0, z), P(cu1, cv0, z), P(cu1, cv1, z), P(cu0, cv1, z)];
          if (dim > 0.01) { ctx.beginPath(); poly(quad); poly(cq); ctx.fillStyle = `rgba(4,6,10,${0.62 * dim})`; ctx.fill('evenodd'); }
          ctx.beginPath(); poly(cq); ctx.fillStyle = 'rgba(255,181,71,.06)'; ctx.fill();
          ctx.save(); ctx.shadowColor = 'rgba(255,181,71,.55)'; ctx.shadowBlur = 12; ctx.strokeStyle = C.amber; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
        }
        ctx.beginPath(); poly(quad); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1; ctx.stroke();
      });
      // layer names beside the right-hand corners (wide screens; narrow screens show the caption under the stack)
      const la = (0.35 + 0.65 * e) * sstep(11, 16, gap * sX);
      if (!nar && la > 0.01) {
        ctx.globalAlpha = la; ctx.fillStyle = C.ink2; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        plates.forEach(({ i, name }) => {
          const z = (i - 3) * gap, c = [P(0, 0, z), P(1, 0, z), P(1, 1, z), P(0, 1, z)].reduce((a, q) => q[0] > a[0] ? q : a);
          ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.moveTo(c[0] + 4, c[1]); ctx.lineTo(c[0] + 14, c[1]); ctx.stroke();
          ctx.fillText(name.toUpperCase(), c[0] + 18, c[1]);
        });
        ctx.globalAlpha = 1;
      }
    }
    return {
      resize() { ({ W, H, dpr } = fit(rig)); dirty = true; },
      frame(t, dt, p) {
        if (dirty || Math.abs(p - lastP) > 1e-5) { draw(p); lastP = p; dirty = false; }   // draws only when it changes
        const nOn = Math.round(sstep(0.45, 0.95, p) * tl.length);
        tl.forEach((el, i) => el.classList.toggle('in', i < nOn));
      }
    };
  }

  window.BS_SCENES = { Globe, SiteMap, Viewer, Compare, Ocean, Profiles, Flow, Sea, Track, Acomms, Region, Relief };
})();
