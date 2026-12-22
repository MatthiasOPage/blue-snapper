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
      t.innerHTML = `<thead><tr><th>Source</th><th class="hide-s">Sounds</th><th>License</th><th class="n">Clips</th><th class="n hide-s">Soundscape</th></tr></thead><tbody>` +
        D.ledger.acoustic.map(r => { const [c, n] = pillOf(r.license); return `<tr><td><div class="nm">${r.name}${r.modeled ? '<span class="mdl">modeled</span>' : ''}</div><div class="sub">${r.where}</div></td><td class="hide-s">${r.what}</td><td><span class="pill ${c}" title="${r.license.replace(/"/g, '&quot;')}">${n}</span></td><td class="n">${r.clips ? fmt(r.clips) : '<span class="dim">–</span>'}</td><td class="n hide-s">${r.pol ? fmt(r.pol) : '<span class="dim">–</span>'}</td></tr>`; }).join('') + '</tbody>';
    } else {
      t.innerHTML = `<thead><tr><th>Dataset</th><th class="hide-s">Layer</th><th>License</th></tr></thead><tbody>` +
        D.ledger.ocean.map(r => { const [c, n] = pillOf(r.license); return `<tr><td><div class="nm">${r.name}${r.modeled ? '<span class="mdl">modeled</span>' : ''}</div><div class="sub">${r.license}</div></td><td class="hide-s">${r.module}</td><td><span class="pill ${c}" title="${r.license_full.replace(/"/g, '&quot;')}">${n}</span></td></tr>`; }).join('') + '</tbody>';
    }
  }
  $('#n-ac').textContent = D.ledger.acoustic.length; $('#n-oc').textContent = D.ledger.ocean.length;
  $$('.tabs button').forEach(b => b.addEventListener('click', () => {
    $$('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b))); ledger(b.dataset.led);
  }));
  ledger('acoustic');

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
    const steps = $$('.step', vwr), n = steps.length;
    const viewer = SC.Viewer($('#viewer'), { cap: $('#viewer-cap'), facts: $('#measure-facts'), tabs: $$('[data-tab]', vwr) });
    const stage = $('.stage', vwr), STEP_S = 6.5;
    let pinned = true, auto = 0, autoT = 0;
    const check = () => { pinned = getComputedStyle(stage).position === 'sticky'; };
    check(); addEventListener('resize', check);
    const prog = () => {
      if (!pinned) {                           // unpinned: the window plays the four modes in turn while it is on screen
        const now = performance.now(), dt = autoT ? Math.min(0.5, (now - autoT) / 1000) : 0; autoT = now;
        if (!REDUCED) auto = (auto + dt / STEP_S) % n;
        return clamp((REDUCED ? Math.floor(auto) + 0.95 : auto) / n, 0, 0.9999);
      }
      autoT = 0;
      const anchor = vh() * 0.5;               // pinned: step i + how far through it, at the middle of the screen
      let sp = 0;
      for (let i = 0; i < n; i++) { const r = steps[i].getBoundingClientRect(); if (r.top <= anchor) sp = i + clamp((anchor - r.top) / Math.max(1, r.height), 0, 0.999); }
      return clamp(sp / n, 0, 0.9999);
    };
    // the window's tabs: jump to that mode (unpinned) or scroll to its text (pinned)
    $$('[data-tab]', vwr).forEach(el => el.addEventListener('click', () => {
      const i = +el.dataset.tab;
      if (!pinned) { auto = i + 0.05; autoT = 0; return; }
      const r = steps[i].getBoundingClientRect();
      smooth.to(scrollY + r.top - vh() * 0.5 + r.height * 0.3);
    }));
    const wrapScene = { resize: () => viewer.resize(), frame: (t, dt, p) => {
      viewer.frame(t, dt, p, n); const k = Math.min(n - 1, Math.floor(p * n));
      steps.forEach((s, i) => s.classList.toggle('on', !pinned || i === k));
    } };
    add(vwr, wrapScene, prog);
  }
  const ocs = $('[data-scene="ocean"]');
  add(ocs, SC.Ocean($('#oc-map'), $('#oc-sec'), $('#oc-km')), pinProg(ocs));
  add($('#profiles'), SC.Profiles($('#profiles'), { mo: $('#pr-mo'), months: $('#pr-months'), facts: $('#pr-facts') }), () => 0);
  add($('[data-scene="flow"]'), SC.Flow($('#flow')), () => 0);
  add($('#sea'), SC.Sea($('#sea')), () => 0);
  const trk = $('[data-scene="track"]');
  add(trk, SC.Track($('#trk-plan'), $('#trk-btr'), $('#trk-ro')), pinProg(trk));
  add($('#acomms'), SC.Acomms($('#acomms'), { hello: $('#hello'), bits: $('#bits') }), () => 0);
  const reg = $('[data-scene="region"]');
  add(reg, SC.Region($('#rig'), $('#tree')), pinProg(reg));

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => scenes.forEach(s => s.scene.resize()));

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
