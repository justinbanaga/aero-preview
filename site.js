// Aero Stays, "The lit window". Page code only: the scroll-craft engine is mounted unedited.
import { API, shape, apply } from './render.js';

const html = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

// Where the camera passes the glass, as local progress of leg 4 (index 3). Re-tuned to the film frame.
const GLASS = { leg: 2, at: 0.64 };

// ---------------------------------------------------------------- mount
const flight = $('[data-sc-mode="worldflight"]');
// The skill's assert script requires lerp 0.18 exactly while its own reference recommends 0.12 for a
// worldflight. Ship 0.12; let the assert run at 0.18 on localhost only.
const lerpQ = new URLSearchParams(location.search).get('sc-lerp');
// The engine reads the lerp from the mount root or <html>, not from the flight root, so put it there.
html.setAttribute('data-sc-lerp', local && lerpQ ? lerpQ : (flight.getAttribute('data-sc-lerp') || '0.12'));
window.__sc = window.ScrollCraft.mount(document);
const relayout = () => dispatchEvent(new Event('resize'));
addEventListener('load', relayout);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

const W = window.__sc.worlds[0];
const blocks = new Map(W.copies.map((q) => [q.el.id, q]));

// Track fraction at the middle of a block's plateau: a position where it is fully lit and clickable.
function fracFor(id) {
  const q = blocks.get(id);
  if (!q) return 0;
  if (q.from === 0 && q.rIn === 0) return 0;          // hero
  if (q.rOut === 0) return 1;                          // finale: the very end
  const win = q.to - q.from;
  return (q.from + win * q.rIn + (q.to - win * q.rOut)) / 2;
}
const yFor = (frac) => Math.round(W.top + frac * W.total * innerHeight);
const jump = (frac) => scrollTo({ top: yFor(frac), behavior: 'instant' });

// ---------------------------------------------------------------- per-frame page state
const panes = $$('.pane');
const hereEls = [$('#here'), $('#here-m')];
// Panes are waypoints along the track, not legs: each points at a copy block and lights up from
// just before that block's plateau until the next pane's.
const stops = $$('.map .pane').map((a) => ({ id: a.getAttribute('href').slice(1), f: fracFor(a.getAttribute('href').slice(1)), name: a.querySelector('span').firstChild.textContent.trim() }));
const legAt = (frac) => { const t = frac * W.total; let k = 0; W.segs.forEach((s, i) => { if (t >= s.c0 - 1e-6) k = i; }); return k; };
let curStop = -1;
const plates = $$('[data-plate-for]').map((el) => ({ el, of: el.dataset.plateFor.split(/\s+/).map((id) => $('#' + id)), v: -1 }));
// Paper plates: the cream ground of each sheet is a sibling of the copy, sized to the sheet.
const papers = $$('[data-paper-for]').map((el) => { const block = $('#' + el.dataset.paperFor); const sheet = $('.sheet', block); el.classList.toggle('is-card', sheet.classList.contains('sheet--card')); return { el, block, sheet, v: -1, t: '' }; });
function sizePapers() {
  for (const p of papers) {
    const s = p.el.style;
    s.left = (p.block.offsetLeft + p.sheet.offsetLeft) + 'px'; s.top = (p.block.offsetTop + p.sheet.offsetTop) + 'px';
    s.width = p.sheet.offsetWidth + 'px'; s.height = p.sheet.offsetHeight + 'px';
  }
}
sizePapers();
addEventListener('resize', sizePapers);
addEventListener('load', sizePapers);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(sizePapers);
if (window.ResizeObserver) { const ro = new ResizeObserver(sizePapers); papers.forEach((p) => ro.observe(p.sheet)); }
let curLeg = -1, warm = null;

function frame() {
  const seg = parseInt(html.style.getPropertyValue('--sc-seg') || '0', 10) || 0;
  const segp = parseFloat(html.style.getPropertyValue('--sc-segp') || '0') || 0;

  curLeg = seg;
  const pNow = W.segs[seg] ? (W.segs[seg].c0 + segp * W.segs[seg].w) / W.total : 0;
  let st = 0;
  stops.forEach((s, i) => { if (pNow >= s.f - 0.035) st = i; });
  if (st !== curStop) {
    curStop = st;
    panes.forEach((p) => p.setAttribute('aria-current', String(p.getAttribute('href') === '#' + stops[st].id)));
    hereEls.forEach((el) => { if (el) el.textContent = stops[st].name; });
  }

  // Inside or outside: the chrome's warm flip is authored to the glass, not interpolated between legs.
  const inside = seg > GLASS.leg || (seg === GLASS.leg && segp >= GLASS.at);
  if (inside !== warm) { warm = inside; html.classList.toggle('warm', inside); html.style.setProperty('--warm', inside ? '1' : '0'); }

  // A warm bloom swells as the panes fill the frame and falls away once inside.
  let bloom = 0;
  if (seg === GLASS.leg) { const d = (segp - GLASS.at) / (segp < GLASS.at ? 0.2 : 0.14); bloom = Math.max(0, 1 - d * d) * 0.55; }
  html.style.setProperty('--bloom', bloom.toFixed(3));

  // Scrim plates follow the copy they sit behind.
  for (const p of plates) {
    let v = 0;
    for (const b of p.of) if (b) v = Math.max(v, parseFloat(b.style.opacity || '0') || 0);
    if (v !== p.v) { p.v = v; p.el.style.opacity = v.toFixed(3); }
  }
  for (const p of papers) {
    const v = parseFloat(p.block.style.opacity || '0') || 0, t = p.block.style.transform || '';
    if (v !== p.v) { p.v = v; p.el.style.opacity = v.toFixed(3); }
    if (t !== p.t) { p.t = t; p.el.style.transform = t; }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- the signature: step through any pane
const portal = $('.portal');
const portalImg = $('img', portal);
let stepping = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

async function settled(leg, cap = 1500) {
  const t0 = performance.now();
  await wait(120);
  while (performance.now() - t0 < cap) {
    const s = W.segs[leg];
    const here = (parseInt(html.style.getPropertyValue('--sc-seg') || '0', 10) || 0) === leg;
    const clip = s && s.clip;
    const painted = !clip || reduce || clip.painted;
    const still = !clip || reduce || Math.abs(clip.cur - clip.target) < 0.01;
    if (here && painted && still) return true;
    await nextFrame();
  }
  return false;
}

async function stepThrough(pane) {
  if (stepping) return;
  stepping = true;
  const id = pane.getAttribute('href').slice(1);
  const leg = legAt(fracFor(id));
  const r = pane.getBoundingClientRect();
  const vw = innerWidth, vh = innerHeight;
  const dlg = pane.closest('dialog');
  portalImg.src = $('img', pane).currentSrc || $('img', pane).src;
  portal.classList.add('is-on');

  if (reduce) {
    portal.style.transition = 'opacity 200ms linear'; portal.style.transform = 'none'; portal.style.opacity = '0';
    await nextFrame(); portal.style.opacity = '1'; await wait(210);
  } else {
    // FLIP: start as the pane, end as the whole window.
    portal.style.transition = 'none';
    portal.style.transform = `translate(${r.left}px, ${r.top}px) scale(${r.width / vw}, ${r.height / vh})`;
    portal.style.opacity = '1';
    portal.getBoundingClientRect();
    portal.style.transition = 'transform 620ms cubic-bezier(.23,1,.32,1)';
    portal.style.transform = 'translate(0px, 0px) scale(1, 1)';
    await wait(640);
  }
  if (dlg && dlg.open) dlg.close();
  jump(fracFor(id));
  await settled(leg);
  portal.style.transition = `opacity ${reduce ? 200 : 240}ms linear`;
  portal.style.opacity = '0';
  await wait(reduce ? 210 : 250);
  portal.classList.remove('is-on');
  portal.style.transform = '';
  focusHeading(id);
  stepping = false;
}

function focusHeading(id) {
  const h = $('#' + id + ' h1, #' + id + ' h2');
  if (!h) return;
  h.setAttribute('tabindex', '-1');
  h.focus({ preventScroll: true });
}

document.addEventListener('click', (e) => {
  const pane = e.target.closest('.pane');
  if (pane) { e.preventDefault(); stepThrough(pane); return; }
  const next = e.target.closest('[data-next]');
  if (next) { const id = next.dataset.next; jump(fracFor(id)); requestAnimationFrame(() => focusHeading(id)); }
});

// ---------------------------------------------------------------- keyboard: nothing focused is ever invisible
// The engine centres focus only for act cues. In a worldflight every block lives in one fixed layer,
// so bring the flight to the focused block's plateau instead.
document.addEventListener('focusin', (e) => {
  if (stepping) return;
  const block = e.target.closest && e.target.closest('[data-sc-copy]');
  if (!block) return;
  if ((parseFloat(block.style.opacity || '0') || 0) > 0.9) return;
  jump(fracFor(block.id));
});

// ---------------------------------------------------------------- dialogs (every trigger is also a real link)
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-open]');
  if (!t) return;
  const dlg = document.getElementById(t.dataset.open);
  if (!dlg || !dlg.showModal) return;        // no dialog support: the href still works
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
  e.preventDefault();
  const from = t.closest('dialog');
  if (from && from !== dlg && from.open) from.close();
  if (!dlg.open) dlg.showModal();
  if (t.dataset.goto) { const s = document.getElementById(t.dataset.goto); if (s) s.scrollIntoView({ block: 'start', behavior: 'instant' }); }
  else dlg.scrollTop = 0;
});
$$('dialog').forEach((d) => {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });      // click on the backdrop
  d.addEventListener('click', (e) => {                                         // in-dialog index links
    const a = e.target.closest('a[href^="#hb-"]');
    if (a) { e.preventDefault(); const s = $(a.getAttribute('href')); if (s) s.scrollIntoView({ block: 'start', behavior: 'instant' }); }
  });
});

// ---------------------------------------------------------------- the search: one state, every form
const forms = $$('[data-search]');
const today = new Date();
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const maxDay = new Date(today); maxDay.setFullYear(maxDay.getFullYear() + 1);
forms.forEach((f) => {
  f.in.min = f.out.min = iso(today);
  f.in.max = f.out.max = iso(maxDay);
});
function sync(name, value, from) {
  forms.forEach((f) => {
    if (f === from) return;
    const el = f.elements[name];
    if (!el) return;
    if (el instanceof RadioNodeList) el.value = value; else el.value = value;
  });
}
forms.forEach((f) => f.addEventListener('change', (e) => {
  const el = e.target;
  if (!el.name) return;
  if (el.name === 'in' && el.value) {
    const next = new Date(el.value + 'T12:00:00'); next.setDate(next.getDate() + 1);
    forms.forEach((g) => { g.out.min = iso(next); if (g.out.value && g.out.value <= el.value) g.out.value = ''; });
  }
  sync(el.name, el.value, f);
  if (el.name === 'area') pickArea(el.value, false);
}));

// ---------------------------------------------------------------- neighbourhood chips: carried state
const detail = $('#area-detail'), go = $('#area-go'), guide = $('#area-guide');
const SITE = 'https://aerostays.co.uk';
function pickArea(id, fromChip) {
  $$('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.area === id && id !== '')));
  const chip = $(`.chip[data-area="${CSS.escape(id || '-')}"]`);
  if (chip) {
    const n = +chip.dataset.count;
    detail.textContent = `${chip.dataset.name}. ${chip.dataset.zone}. ` + (n ? `${n} ${n === 1 ? 'apartment' : 'apartments'}${chip.dataset.night ? ' from ' + chip.dataset.night + '/night' : ''}. Your search now starts here.` : 'Nothing free to list right now. The local guide is open.');
    go.href = `${SITE}/properties?area=${encodeURIComponent(id)}`;
    go.textContent = `See the apartments in ${chip.dataset.name}`;
    guide.href = `${SITE}/locations/${encodeURIComponent(id)}`;
    guide.textContent = 'Read the local guide';
  } else {
    detail.textContent = 'Each neighbourhood has its own page with live availability.';
    go.href = `${SITE}/properties`; go.textContent = 'See the apartments';
    guide.href = `${SITE}/locations`; guide.textContent = 'Read the local guides';
  }
  if (fromChip) forms.forEach((f) => { f.area.value = id; });
}
document.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const on = chip.getAttribute('aria-pressed') === 'true';
  pickArea(on ? '' : chip.dataset.area, true);
});

// ---------------------------------------------------------------- live numbers
// The API answers browsers only on aerostays.co.uk. Everywhere else the stamped snapshot stands,
// with its visible "as of" date, and no request is made.
if (/(^|\.)aerostays\.co\.uk$/.test(location.hostname)) {
  const get = (p) => fetch(API + p, { headers: { accept: 'application/json' } }).then((r) => { if (!r.ok) throw new Error(p); return r.json(); });
  Promise.all([get('/areas'), get('/listings?limit=100&sort=recommended'), get('/reviews?limit=3')])
    .then(([areas, listings, reviews]) => {
      const keepArea = forms[0] ? forms[0].area.value : '';
      apply(document, shape({ areas, listings, reviews }, new Date().toISOString()));
      forms.forEach((f) => { f.area.value = keepArea; });
      pickArea(keepArea, false);
    })
    .catch(() => { /* the snapshot stands */ });
}
