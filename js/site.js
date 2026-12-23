/* Blue Snapper website: smooth scrolling, reveals, counters, the source ledger and the scene loop. */
(function () {
  'use strict';
  const D = window.BS_DATA, SC = window.BS_SCENES;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(pointer: fine)').matches;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = n => Math.round(n).toLocaleString('en-US');

  /* ------------------------------------------------ numbers from the library */
  $$('[data-stat]').forEach(el => {
    const v = D.stats[el.dataset.stat]; if (v == null) return;
    if (el.hasAttribute('data-count')) el.dataset.count = v; else el.textContent = fmt(v);
  });
  [['lic-vetted', 'sources_vetted'], ['lic-excl', 'excluded'], ['lic-hold', 'on_hold']].forEach(([id, k]) => { const el = document.getElementById(id); if (el) el.textContent = D.stats[k]; });

  /* ------------------------------------------------ engineering review: counts from review/ */
  if (D.review) $$('[data-rv]').forEach(el => { const v = D.review[el.dataset.rv]; if (v != null) el.textContent = fmt(v); });

  /* ------------------------------------------------ smooth wheel scrolling (native scroll position, eased) */
  const smooth = (() => {
    let cur = scrollY, tgt = scrollY, on = false;
    const max = () => document.documentElement.scrollHeight - innerHeight;
    if (!REDUCED && FINE) {
      document.documentElement.classList.add('smooth');
      addEventListener('wheel', e => {
        if (e.ctrlKey || e.defaultPrevented) return;
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        for (let n = e.target; n && n !== document.body; n = n.parentElement) {          // let inner scrollers scroll
          if (n.nodeType === 1 && n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return;
        }
        e.preventDefault();
        let d = e.deltaY; if (e.deltaMode === 1) d *= 40; else if (e.deltaMode === 2) d *= innerHeight;
        if (!on) cur = scrollY;
        tgt = clamp(tgt + d, 0, max()); on = true;
      }, { passive: false });
      addEventListener('scroll', () => { if (!on) cur = tgt = scrollY; }, { passive: true });
      addEventListener('keydown', () => { on = false; cur = tgt = scrollY; });
      addEventListener('pointerdown', () => { on = false; cur = tgt = scrollY; });
    }
    return {
      to(y) { if (REDUCED || !FINE) { scrollTo({ top: y, behavior: REDUCED ? 'auto' : 'smooth' }); return; } if (!on) cur = scrollY; tgt = clamp(y, 0, max()); on = true; },
      tick(dt) {
        if (!on) return;
        cur += (tgt - cur) * (1 - Math.exp(-dt * 9));
        if (Math.abs(tgt - cur) < 0.5) { cur = tgt; on = false; }
        scrollTo(0, cur);
      }
    };
  })();
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href').slice(1), el = id ? document.getElementById(id) : document.body;
    if (!el) return; e.preventDefault();
    smooth.to(id === 'top' ? 0 : el.getBoundingClientRect().top + scrollY - 20);
    history.replaceState(null, '', `#${id}`);
  }));

  /* ------------------------------------------------ word reveal + fade reveal */
  $$('[data-split]').forEach(h => {
    let i = 0;
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach(w => {
          if (!w) return;
          if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(' ')); return; }
          const o = document.createElement('span'); o.className = 'w';
          const s = document.createElement('span'); s.textContent = w; s.style.setProperty('--i', i++);
          o.appendChild(s); frag.appendChild(o);
        });
        c.replaceWith(frag);
      } else if (c.nodeType === 1) walk(c);
    });
    walk(h);
    h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim());
  });
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('[data-split], .reveal').forEach(el => io.observe(el));

  /* ------------------------------------------------ counters */
  const cio = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; cio.unobserve(e.target);
    const el = e.target, to = +el.dataset.count, t0 = performance.now(), dur = REDUCED ? 0 : 1700;
    const step = now => { const k = dur ? clamp((now - t0) / dur, 0, 1) : 1, v = to * (1 - Math.pow(1 - k, 4)); el.textContent = fmt(v); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  $$('[data-count]').forEach(el => cio.observe(el));

  /* ------------------------------------------------ nav: background, hide on scroll down, active link, progress */
  const nav = $('#nav'), bar = $('.progress'), links = $$('.nav ul a');
  const secs = links.map(a => document.getElementById(a.getAttribute('href').slice(1)));
  let lastY = scrollY;
  function navTick() {
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle('scrolled', y > 30);
    if (Math.abs(y - lastY) > 4) { nav.classList.toggle('hide', y > lastY && y > innerHeight * 0.8); lastY = y; }
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    let on = -1; secs.forEach((s, i) => { if (s && s.getBoundingClientRect().top < innerHeight * 0.4) on = i; });
    links.forEach((a, i) => a.classList.toggle('on', i === on));
  }

  /* ------------------------------------------------ source ledger */
  const pillOf = lic => {
    const l = lic.toLowerCase();
    if (l.includes('cc0')) return ['cc0', 'CC0'];
    if (l.includes('cc by 4.0')) return ['by', 'CC BY 4.0'];
    if (l.includes('cc by 3.0')) return ['by', 'CC BY 3.0'];
    if (l.includes('public domain') || l.includes('us government')) return ['pd', 'Public domain'];
    return ['terms', 'Provider terms'];
  };
  function ledger(kind) {
    const t = $('#ledger');
    if (kind === 'acoustic') {
      t.innerHTML = `<thead><tr><th>Source</th><th class="hide-s">Sounds</th><th>License</th><th class="n">Labeled</th><th class="n hide-s">Soundscape</th></tr></thead><tbody>` +
        D.ledger.acoustic.map(r => { const [c, n] = pillOf(r.license); return `<tr><td><div class="nm">${r.name}${r.modeled ? '<span class="mdl">modeled</span>' : ''}</div><div class="sub">${r.where}</div></td><td class="hide-s">${r.what}</td><td><span class="pill ${c}" title="${r.license.replace(/"/g, '&quot;')}">${n}</span></td><td class="n">${r.clips ? fmt(r.clips) : '<span class="dim">–</span>'}</td><td class="n hide-s">${r.pol ? fmt(r.pol) : '<span class="dim">–</span>'}</td></tr>`; }).join('') + '</tbody>';
    } else {
      t.innerHTML = `<thead><tr><th>Dataset</th><th class="hide-s">Layer</th><th>License</th></tr></thead><tbody>` +
        D.ledger.ocean.map(r => { const [c, n] = pillOf(r.license); return `<tr><td><div class="nm">${r.name}${r.modeled ? '<span class="mdl">modeled</span>' : ''}</div><div class="sub">${r.license}</div></td><td class="hide-s">${r.module}</td><td><span class="pill ${c}" title="${r.license_full.replace(/"/g, '&quot;')}">${n}</span></td></tr>`; }).join('') + '</tbody>';
    }
  }
  $('#n-ac').textContent = D.ledger.acoustic.filter(r => !r.modeled).length; $('#n-oc').textContent = D.ledger.ocean.length;
  $$('[data-led]').forEach(b => b.addEventListener('click', () => {
    $$('[data-led]').forEach(x => x.setAttribute('aria-selected', String(x === b))); ledger(b.dataset.led);
  }));
  ledger('acoustic');

  /* ------------------------------------------------ metadata: the viewer recordings' sidecars */
  const mg = $('#meta-grid');
  if (D.meta && mg) {
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const wide = matchMedia('(min-width: 641px)'), three = matchMedia('(min-width: 1101px)');
    let cur = 'ship';
    function meta(k) {
      const m = D.meta[k], was = {};
      mg.querySelectorAll('details').forEach(d => { was[d.dataset.i] = d.open; });
      cur = k;
      $('#meta-file').textContent = `${m.file} · ${m.kb} KB`;
      // wide screens: every group open; phones: open groups stay open across a switch, the first one at the start
      const grp = (g, i) => `<details class="meta-g" data-i="${i}"${wide.matches || (i in was ? was[i] : i === 0) ? ' open' : ''}>` +
        `<summary><span class="ix">${esc(g.t)}</span></summary><dl>` +
        g.rows.map(([l, v, n, full, c]) => `<dt>${esc(l)}</dt><dd${c ? ` class="${c}"` : ''}${full ? ` title="${esc(full)}"` : ''}>${esc(v)}` +
          (n ? `<span class="nt">${esc(n)}</span>` : '') + '</dd>').join('') + '</dl></details>';
      // columns of paired groups (recorder + calibration, recording + quality, annotation + source); one column on phones
      const cols = three.matches ? [[0, 1], [2, 3], [4, 5]] : wide.matches ? [[0, 1, 3], [2, 4, 5]] : [[0, 1, 2, 3, 4, 5]];
      mg.innerHTML = cols.map(c => '<div class="meta-col">' + c.filter(i => m.groups[i]).map(i => grp(m.groups[i], i)).join('') + '</div>').join('');
    }
    $$('[data-meta]').forEach(b => b.addEventListener('click', () => {
      $$('[data-meta]').forEach(x => x.setAttribute('aria-selected', String(x === b))); meta(b.dataset.meta);
    }));
    mg.addEventListener('click', e => { if (wide.matches && e.target.closest('summary')) e.preventDefault(); });
    [wide, three].forEach(q => q.addEventListener('change', () => { mg.innerHTML = ''; meta(cur); }));
    meta('ship');
  }

  /* ------------------------------------------------ scenes */
  const scenes = [];
  function add(el, scene, prog) {
    if (!el || !scene) return;
    const s = { el, scene, prog, vis: false };
    new IntersectionObserver(es => es.forEach(e => { s.vis = e.isIntersecting; }), { rootMargin: '200px 0px' }).observe(el);
    const ro = new ResizeObserver(() => scene.resize()); ro.observe(el);
    scene.resize(); scenes.push(s);
  }
  const vh = () => innerHeight;
  // pinned (sticky) stages: progress through the tall container; unpinned (narrow screens): progress while it passes
  const pinProg = el => {
    const pin = el.querySelector('.pin'); let pinned = true;
    const check = () => { pinned = !pin || getComputedStyle(pin).position === 'sticky'; };
    check(); addEventListener('resize', check);
    return () => {
      const r = el.getBoundingClientRect(), h = vh();
      return pinned ? clamp(-r.top / Math.max(1, r.height - h), 0, 1) : clamp((0.85 * h - r.top) / Math.max(1, r.height - 0.05 * h), 0, 1);
    };
  };

  add($('#top'), SC.Globe($('#globe'), { ll: $('#hud-ll'), z: $('#hud-z'), u: $('#hud-u') }), () => clamp(scrollY / vh(), 0, 1));

  const vwr = $('[data-scene="viewer"]');
  if (vwr) {
    // the plot plays its four modes in turn while it is on screen; the cards under it show which one and how far
    const cards = $$('.scard', vwr), n = cards.length, rail = $('.scards', vwr), dots = $$('.sdots i', vwr);
    const viewer = SC.Viewer($('#viewer'), { ttl: $('#viewer-ttl'), sub: $('#viewer-sub'), chips: $('#viewer-chips') });
    const STEP_S = 8.5;
    // swiping: the reader is moving the card row sideways (finger or sideways wheel); cleared once the row settles
    // pinned: the card the reader picked (swipe, tap, click, dot or arrow key); it loops instead of moving on to the next card
    let auto = 0, autoT = 0, shown = -1, railK = -1, swiping = false, pinned = -1;
    // a picked card loops over this part of its step, so it never reaches the hand-over to the next card (tips fading, the humpback fading in)
    const LOOP = 0.93;
    // plays whenever a real part of it is on screen; never paused by touching or scrolling
    const onScreen = () => { const r = vwr.getBoundingClientRect(); return r.top < vh() - 80 && r.bottom > 80; };
    const prog = () => {
      const now = performance.now(), dt = autoT ? Math.min(0.5, (now - autoT) / 1000) : 0; autoT = now;
      if (!REDUCED && onScreen()) {
        if (pinned < 0) auto = (auto + dt / STEP_S) % n;
        else auto = pinned + ((auto - pinned + dt / STEP_S) % LOOP);
      }
      return clamp((REDUCED ? Math.floor(auto) + 0.95 : auto) / n, 0, 0.9999);
    };
    const go = i => { pinned = i; auto = i + 0.001; autoT = 0; };
    cards.forEach((c, i) => {
      c.addEventListener('click', () => { swiping = false; go(i); });
      c.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const j = (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; go(j); cards[j].focus({ preventScroll: true }); }
      });
    });
    dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
    // phones: the cards are a sideways row; keep the playing card in view, and a swipe picks the card it lands on
    const isRail = () => rail.scrollWidth > rail.clientWidth + 4;
    const railTo = k => {
      if (k === railK || swiping) return;      // never pull the row away from a swipe that is still settling
      railK = k;
      if (!isRail()) return;
      const c = cards[k];
      rail.scrollTo({ left: clamp(c.offsetLeft - (rail.clientWidth - c.offsetWidth) / 2, 0, rail.scrollWidth - rail.clientWidth), behavior: REDUCED ? 'auto' : 'smooth' });
    };
    // while the reader swipes, the plot switches as soon as another card is nearest the row's middle (no wait for the snap)
    const follow = () => {
      const mid = rail.scrollLeft + rail.clientWidth / 2;
      let best = 0, bd = Infinity;
      cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
      railK = best;
      if (best !== Math.floor(auto)) go(best);
    };
    // once the row has settled, the swipe is over and the row may follow the autoplay again
    let st = 0;
    const settle = () => {
      if (!isRail() || !swiping) return;               // the row's own scrolling
      swiping = false;
      follow();
    };
    const later = () => { clearTimeout(st); st = setTimeout(settle, 120); };
    // a touch only counts as a swipe once it moves more sideways than up or down; a page scroll that starts on the cards is not one
    let tx = 0, ty = 0, dir = 0;
    rail.addEventListener('touchstart', e => { const t = e.touches[0]; tx = t.clientX; ty = t.clientY; dir = 0; }, { passive: true });
    rail.addEventListener('touchmove', e => {
      if (dir) return;
      const t = e.touches[0], dx = Math.abs(t.clientX - tx), dy = Math.abs(t.clientY - ty);
      if (dx < 8 && dy < 8) return;
      dir = dx > dy ? 1 : -1;
      if (dir > 0) swiping = true;
    }, { passive: true });
    // after any touch that was not a swipe, put the playing card back in the middle (a touch can stop the row mid-slide)
    ['touchend', 'touchcancel'].forEach(ev => rail.addEventListener(ev, () => { if (swiping) later(); else railK = -1; }, { passive: true }));
    rail.addEventListener('wheel', e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) swiping = true; }, { passive: true });
    rail.addEventListener('scroll', () => { if (swiping && isRail()) { follow(); later(); } }, { passive: true });
    const wrapScene = { resize: () => { viewer.resize(); railK = -1; }, frame: (t, dt, p) => {
      viewer.frame(t, dt, p, n);
      const sp = p * n, k = Math.min(n - 1, Math.floor(sp));
      if (k + 10 * pinned !== shown) {               // redone when the card or the picked card changes
        shown = k + 10 * pinned;
        cards.forEach((c, i) => { c.classList.toggle('on', i === k); c.setAttribute('aria-selected', String(i === k)); c.style.setProperty('--f', pinned < 0 && i < k ? 1 : 0); });
        dots.forEach((d, i) => d.classList.toggle('on', i === k));
      }
      cards[k].style.setProperty('--f', Math.min(1, (sp - k) / (pinned === k ? LOOP : 1)).toFixed(4));
      railTo(k);
    } };
    add(vwr, wrapScene, prog);
  }
  add($('#cmp'), SC.Compare($('#cmp'), { table: $('#cmp-table'), facts: $('#cmp-facts'), legend: $('#cmp-leg') }), () => 0);
  // recording-site map (acoustics)
  if ($('#smap')) {
    const SM = D.sites, nNo = SM.no_position.length;
    $('#smap-n').textContent = ` · ${SM.sites.length} with a position · ${SM.programs} programs`;
    $('#smap-nopos').textContent = nNo ? `${nNo} site${nNo > 1 ? 's have' : ' has'} no stated position` : '';
    add($('#smap'), SC.SiteMap($('#smap'), { tip: $('#smap-tip'), info: $('#smap-info'), zoom: $('#smap-zoom') }), () => 0);
  }
  const ocs = $('[data-scene="ocean"]');
  add(ocs, SC.Ocean($('#oc-map'), $('#oc-sec'), $('#oc-km')), pinProg(ocs));
  add($('#profiles'), SC.Profiles($('#profiles'), { mo: $('#pr-mo'), months: $('#pr-months') }), () => 0);
  add($('[data-scene="flow"]'), SC.Flow($('#flow')), () => 0);
  add($('#sea'), SC.Sea($('#sea')), () => 0);
  const trk = $('[data-scene="track"]');
  add(trk, SC.Track($('#trk-plan'), $('#trk-btr'), $('#trk-ro')), pinProg(trk));
  add($('#acomms'), SC.Acomms($('#acomms'), { hello: $('#hello'), bits: $('#bits') }), () => 0);
  const reg = $('[data-scene="region"]');
  add(reg, SC.Region($('#rig'), $('#tree')), pinProg(reg));

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => scenes.forEach(s => s.scene.resize()));

  /* ------------------------------------------------ gallery: two drifting rows, drag to move, select to enlarge */
  (() => {
    const gal = $('#gal'); if (!gal) return;
    const items = $$('.gal-item', gal);                                    // the originals, in reading order
    items.forEach((f, i) => { f.dataset.i = i; });
    const SPEED = 30;                                                      // drift, px per second
    const rows = $$('.gal-row', gal).map(row => {
      const track = $('.gal-track', row), set = [...track.children];
      if (!REDUCED) for (let k = 0; k < 2; k++) set.forEach(f => {      // three copies: drift + drag stay inside them
        const c = f.cloneNode(true); c.setAttribute('aria-hidden', 'true'); $('button', c).tabIndex = -1; track.appendChild(c);
      });
      return { row, track, shift: $('.gal-shift', row), n: set.length, p: 0, x: 0, hover: false, drag: false, focus: false, raf: 0 };
    });
    const hold = r => r.row.classList.toggle('hold', r.hover || r.drag || r.focus);
    const put = (r, x) => { r.x = r.p ? (((x % r.p) + r.p) % r.p) - r.p : 0; r.shift.style.setProperty('--x', r.x.toFixed(1) + 'px'); };
    if (REDUCED) gal.classList.add('static');
    else {
      const pad = parseFloat(getComputedStyle($('.wrap')).paddingLeft) || 0;
      const size = () => rows.forEach(r => {
        const k = r.track.children, first = !r.p; r.p = k[r.n].offsetLeft - k[0].offsetLeft;
        r.track.style.setProperty('--p', r.p + 'px'); r.track.style.setProperty('--dur', (r.p / SPEED).toFixed(1) + 's');
        put(r, first ? pad : r.x);                                           // start with the first picture at the page margin
      });
      size(); new ResizeObserver(size).observe(gal);
      new IntersectionObserver(es => es.forEach(e => gal.classList.toggle('run', e.isIntersecting)), { rootMargin: '300px 0px' }).observe(gal);
      rows.forEach(r => {
        const R = r.row;
        R.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { r.hover = true; hold(r); } });
        R.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { r.hover = false; hold(r); } });
        R.addEventListener('focusin', e => {                               // keyboard focus: stop and keep the picture in view
          R.scrollLeft = 0;
          if (!e.target.matches(':focus-visible')) return;                 // a mouse or touch press is not keyboard focus
          r.focus = true; hold(r);
          const a = e.target.getBoundingClientRect(), b = R.getBoundingClientRect(), m = 40;
          if (a.left < b.left + m) put(r, r.x + (b.left + m - a.left)); else if (a.right > b.right - m) put(r, r.x - (a.right - b.right + m));
        });
        R.addEventListener('focusout', () => { r.focus = false; hold(r); });
        let id = null, x0 = 0, s0 = 0, moved = false, lx = 0, lt = 0, v = 0;
        R.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;
          cancelAnimationFrame(r.raf); id = e.pointerId; x0 = lx = e.clientX; lt = e.timeStamp; s0 = r.x; moved = false; v = 0;
        });
        R.addEventListener('pointermove', e => {
          if (e.pointerId !== id) return;
          const dx = e.clientX - x0;
          if (!moved && Math.abs(dx) > 6) { moved = true; r.drag = true; hold(r); R.classList.add('drag'); try { R.setPointerCapture(id); } catch (_) { /* the pointer already ended */ } }
          if (!moved) return;
          put(r, s0 + dx);
          const dt = e.timeStamp - lt; if (dt > 0) v = 0.6 * v + 0.4 * ((e.clientX - lx) / dt) * 1000;
          lx = e.clientX; lt = e.timeStamp;
        });
        const end = e => {
          if (e.pointerId !== id) return;
          id = null; r.drag = false; hold(r); R.classList.remove('drag');
          if (!moved || e.timeStamp - lt > 90 || Math.abs(v) < 80) return;   // fling
          let last = performance.now(); v = clamp(v, -2500, 2500);
          const step = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; v *= Math.exp(-dt * 4); put(r, r.x + v * dt); if (Math.abs(v) > 15) r.raf = requestAnimationFrame(step); };
          r.raf = requestAnimationFrame(step);
        };
        R.addEventListener('pointerup', end); R.addEventListener('pointercancel', end);
        R.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
        R.addEventListener('wheel', e => {                                 // sideways trackpad swipe moves the row
          if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
          e.preventDefault(); cancelAnimationFrame(r.raf); put(r, r.x - e.deltaX);
        }, { passive: false });
        R.addEventListener('dragstart', e => e.preventDefault());
      });
    }

    /* full-size viewer */
    const lb = $('#lb'), img = $('#lb-img'), cap = $('#lb-cap'), num = $('#lb-n');
    const meta = items.map(f => ({ full: f.dataset.full, thumb: $('img', f).getAttribute('src'), alt: $('img', f).alt, cap: $('figcaption', f).innerHTML }));
    let at = 0;
    const load = src => new Promise(ok => { const im = new Image(); im.onload = im.onerror = () => ok(src); im.src = src; });
    function show(i) {
      const k = at = (i + meta.length) % meta.length, m = meta[k];
      img.src = m.thumb; img.alt = m.alt; cap.innerHTML = m.cap; num.textContent = `${k + 1} / ${meta.length}`;
      load(m.full).then(() => { if (at === k) img.src = m.full; });
      [k + 1, k - 1].forEach(j => load(meta[(j + meta.length) % meta.length].full));
    }
    gal.addEventListener('click', e => {
      const f = e.target.closest('.gal-item'); if (!f || !e.target.closest('button')) return;
      show(+f.dataset.i); lb.showModal();
    });
    $('#lb-x').addEventListener('click', () => lb.close());
    $('#lb-prev').addEventListener('click', () => show(at - 1));
    $('#lb-next').addEventListener('click', () => show(at + 1));
    lb.addEventListener('click', e => { if (e.target === lb || e.target.tagName === 'FIGURE') lb.close(); });
    lb.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(at - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); show(at + 1); }
    });
    lb.addEventListener('wheel', e => e.preventDefault(), { passive: false }); // the page stays put behind it
    let tx = null, ty = 0;                                                  // swipe (touch events, so pinch zoom still works)
    lb.addEventListener('touchstart', e => { if (e.touches.length === 1 && (!window.visualViewport || visualViewport.scale < 1.05)) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } else tx = null; }, { passive: true });
    lb.addEventListener('touchend', e => {
      if (tx === null || e.touches.length) return;
      const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty; tx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) show(at + (dx < 0 ? 1 : -1));
    }, { passive: true });
  })();

  let last = performance.now(), t = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    smooth.tick(dt);
    navTick();
    for (const s of scenes) if (s.vis) s.scene.frame(t, dt, s.prog());
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
