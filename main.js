// Reveal each [data-reveal] once as it enters; never leaves content hidden.
(() => {
  const els = document.querySelectorAll('[data-reveal]');
  if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });
  els.forEach((el) => io.observe(el));
  addEventListener('load', () => setTimeout(() => {
    els.forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) el.classList.add('is-in'); });
  }, 2500));
})();

// The stage: the fixed photograph follows the project being read (scroll), or pointed at (hover/focus).
(() => {
  const stage = document.querySelector('.stage');
  if (!stage) return;
  const SHOTS = {
    portrait:   ['portrait',   'Muh Zulfikar Husen, S.T.',          'Geophysicist · Jakarta Selatan'],
    aceh:       ['aceh',       'Aceh Tamiang, Aceh',                '4.25° N 98.00° E · 14 lines, 10 villages'],
    bandung:    ['portrait',   'Bandung, West Java',                'LFPS module · 15 trainees'],
    prabumulih: ['prabumulih', 'Prabumulih, South Sumatra',         '3.43° S 104.23° E · 8 stations a well'],
    ampana:     ['ampana',     'Ampana to Pagimana, Central Sulawesi', '0.87° S 121.58° E · 4 survey areas'],
    tompaso:    ['tompaso',    'Tompaso, Minahasa',                 '1.18° N 124.80° E · 120 stations'],
    karaha:     ['karaha',     'Karaha–Talaga Bodas, West Java',    '7.21° S 108.07° E · 120 stations'],
  };
  const imgs = stage.querySelectorAll('img');
  const bar = stage.querySelector('.bar');
  const [l, r] = bar.querySelectorAll('span');
  let current = 'portrait', scrolled = 'portrait', timer;

  function show(key) {
    if (key === current || !SHOTS[key]) return;
    current = key;
    const [img, left, right] = SHOTS[key];
    imgs.forEach((el) => el.classList.toggle('is-on', el.dataset.shot === img));
    bar.classList.add('swap');
    clearTimeout(timer);
    timer = setTimeout(() => { l.textContent = left; r.textContent = right; bar.classList.remove('swap'); }, 180);
  }

  const sources = document.querySelectorAll('.read [data-shot]');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { scrolled = e.target.dataset.shot; show(scrolled); }
  }, { rootMargin: '-45% 0px -45% 0px' });
  sources.forEach((el) => io.observe(el));

  document.querySelectorAll('.row').forEach((row) => {
    row.addEventListener('pointerenter', () => show(row.dataset.shot));
    row.addEventListener('focus', () => show(row.dataset.shot));
  });
  document.querySelector('.ledger').addEventListener('pointerleave', () => show(scrolled));
})();

// Tabs: GravProc / GIz-Magneto, with arrow-key support.
(() => {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  function select(tab) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      select(next); next.focus();
    });
  });
})();

// The live thing: reduce one gravity station as the visitor edits it.
(() => {
  const form = document.querySelector('.calc');
  if (!form || typeof reduce !== 'function') return;
  const fmt = (v, sign) => {
    const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (sign) return (v < 0 ? '−' : '+') + s;
    return (v < 0 ? '−' : '') + s;
  };
  function update() {
    const n = (k) => parseFloat(form.elements[k].value);
    const v = { gObs: n('gObs'), lat: n('lat'), h: n('h'), rho: n('rho') };
    form.elements.rhoOut.value = v.rho.toFixed(2);
    if (Object.values(v).some(Number.isNaN) || Math.abs(v.lat) > 90) return; // keep last good result while typing
    const r = reduce(v);
    const out = { gN: fmt(r.gN), fac: fmt(r.fac, true), bc: fmt(-r.bc, true), faa: fmt(r.faa), sba: fmt(r.sba) };
    form.querySelectorAll('[data-k]').forEach((el) => { el.textContent = out[el.dataset.k]; });
  }
  form.addEventListener('input', update);
  update();
})();

// The raw-data clip: still under reduced motion, paused when off screen.
(() => {
  const v = document.querySelector('.raw video');
  if (!v) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); v.pause(); v.controls = true; return; }
  new IntersectionObserver(([e]) => { e.isIntersecting ? v.play().catch(() => {}) : v.pause(); }).observe(v);
})();

// Nav wayfinding: mark the section on screen.
(() => {
  const links = [...document.querySelectorAll('.pillnav a[href^="#"]')];
  const map = new Map();
  links.forEach((a) => { const sec = document.querySelector(a.getAttribute('href')); if (sec && sec.id !== 'top') map.set(sec, a); });
  if (!map.size || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => (a === map.get(e.target) ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  map.forEach((_, sec) => io.observe(sec));
})();

// Visit log (Google Sheet). Open the site once with ?nolog to stop logging this browser.
(() => {
  const LOG_URL = 'https://script.google.com/macros/s/AKfycbyKNyoHiNFz-m4rpYTZu-v93RDBmBCPNsManKizhEs2bsomhsRqJ_uc20WHI00fCvvLyw/exec';
  try {
    if (new URLSearchParams(location.search).has('nolog')) localStorage.setItem('nolog', '1');
    if (localStorage.getItem('nolog')) return;
  } catch { /* storage blocked: log as usual */ }
  if (!LOG_URL || navigator.webdriver || !location.hostname.endsWith('github.io')) return;
  const ua = navigator.userAgent;
  const os = (/Android|iPhone|iPad|Windows|Mac OS|Linux/.exec(ua) || ['?'])[0];
  let asal = '(langsung)';
  try { asal = new URL(document.referrer).hostname; } catch { /* no referrer */ }
  const kirim = (aksi) => navigator.sendBeacon?.(LOG_URL, JSON.stringify({
    aksi, asal, perangkat: `${/Mobi|Android|iPhone|iPad/.test(ua) ? 'HP/tablet' : 'Laptop/PC'}, ${os}`, bahasa: navigator.language,
  }));
  kirim('buka');
  document.querySelectorAll('a[href$=".pdf"]').forEach((a) => a.addEventListener('click', () => kirim('cv')));
})();
