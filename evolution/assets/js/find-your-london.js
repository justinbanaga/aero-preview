/**
 * "Find your London", the Price Atlas: the behaviour behind the home page's
 * neighbourhood map. Plain DOM, no framework, no imports, so the Next page and
 * a static copy of the page run exactly the same code.
 *
 * The atlas is a server-rendered GET form whose radio group IS the choice:
 * with JavaScript off, CSS alone swaps the panels and the form still submits
 * `area=<id>` to /properties. This file adds what CSS cannot:
 *
 *   - `data-active` on the root, for browsers without `:has()`;
 *   - the Map / List switch (the same radios, two layouts);
 *   - dates and guests: a dialog whose values travel with the search, and
 *     which starts from whatever the visitor already typed into a home search;
 *   - the phone's booking bar, shown only while the button itself is out of
 *     sight and the visitor is still reading about the neighbourhood;
 *   - the chosen neighbourhood carried into every home availability search,
 *     and a neighbourhood picked in a search's Location field moving the map.
 *
 * Markup contract (components/home/FindYourLondon.tsx):
 *   root           [data-fyl-root]
 *   radios         input[data-fyl-radio]  name="area"  (inside label[data-fyl-pin])
 *   panels         [data-fyl-panel="<id>"]   (several kinds per id)
 *   map frame      [data-fyl-frame]          data-view="map|list"
 *   switch         [data-fyl-switch] button[data-fyl-view]
 *   the form       form[data-fyl-form], its button [data-fyl-book], its column [data-fyl-right]
 *   trip           [data-fyl-edit] [data-fyl-trip-label] [data-fyl-trip-fields]
 *                  dialog[data-fyl-trip] form[data-fyl-trip-form] [data-fyl-reset] [data-fyl-close]
 *   booking bar    aside[data-fyl-dock] [data-fyl-dock-title] [data-fyl-dock-price] [data-fyl-dock-book]
 *   searches       form[data-home-search]
 */

const TRIP_KEYS = ['in', 'out', 'adults', 'children', 'mode']

/** Today in London, as YYYY-MM-DD. */
function todayIso() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

/** @param {string} v */
const isDate = (v) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v

/**
 * Only what /properties would accept (lib/properties-params.ts): both dates or
 * neither, today or later, check-out after check-in; 1–8 adults, 0–6 children.
 * @param {Record<string, string>} raw
 */
function cleanTrip(raw) {
  /** @type {Record<string, string>} */
  const t = {}
  if (['weekly', 'monthly'].includes(raw.mode)) t.mode = raw.mode
  if (isDate(raw.in) && isDate(raw.out) && raw.in >= todayIso() && raw.out > raw.in) {
    t.in = raw.in
    t.out = raw.out
  }
  if (/^[1-8]$/.test(raw.adults || '')) {
    t.adults = raw.adults
    t.children = /^[0-6]$/.test(raw.children || '') ? raw.children : '0'
  }
  return t
}

/** @param {HTMLFormElement} form */
function tripFrom(form) {
  /** @type {Record<string, string>} */
  const raw = {}
  const data = new FormData(form)
  for (const k of TRIP_KEYS) raw[k] = String(data.get(k) || '')
  return cleanTrip(raw)
}

/**
 * @param {HTMLElement} root
 * @param {{ onSelect?: (areaId: string) => void, onRelayout?: () => void }} [opts]
 * @returns {() => void} cleanup
 */
export function initFindYourLondon(root, opts = {}) {
  /** @type {HTMLInputElement[]} */
  const radios = Array.from(root.querySelectorAll('input[data-fyl-radio]'))
  if (!radios.length) return () => {}

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const $ = (/** @type {string} */ sel) => root.querySelector(sel)
  const form = /** @type {HTMLFormElement | null} */ ($('form[data-fyl-form]'))
  const frame = /** @type {HTMLElement | null} */ ($('[data-fyl-frame]'))
  const pins = /** @type {HTMLElement | null} */ ($('[data-fyl-pins]'))
  const book = /** @type {HTMLButtonElement | null} */ ($('[data-fyl-book]'))
  const right = /** @type {HTMLElement | null} */ ($('[data-fyl-right]'))
  const dock = /** @type {HTMLElement | null} */ ($('[data-fyl-dock]'))
  const dialog = /** @type {HTMLDialogElement | null} */ ($('dialog[data-fyl-trip]'))
  const tripForm = /** @type {HTMLFormElement | null} */ ($('form[data-fyl-trip-form]'))
  const tripFields = /** @type {HTMLElement | null} */ ($('[data-fyl-trip-fields]'))
  const tripLabel = $('[data-fyl-trip-label]')
  const edit = /** @type {HTMLButtonElement | null} */ ($('[data-fyl-edit]'))
  const sw = /** @type {HTMLElement | null} */ ($('[data-fyl-switch]'))
  const stops = /** @type {Array<() => void>} */ ([])
  /** @param {EventTarget} t @param {string} type @param {EventListener} fn @param {AddEventListenerOptions | boolean} [o] */
  const on = (t, type, fn, o) => {
    t.addEventListener(type, fn, o)
    stops.push(() => t.removeEventListener(type, fn, o))
  }

  let active = (radios.find((r) => r.checked) ?? radios[0]).value
  const publish = () => root.setAttribute('data-active', active)

  /** The chosen pin's name and starting price, as the pin itself carries them. */
  const pinOf = (/** @type {string} */ id) => root.querySelector(`label[data-fyl-pin="${CSS.escape(id)}"]`)
  const nameOf = (/** @type {string} */ id) => pinOf(id)?.getAttribute('data-name') || id
  const priceOf = (/** @type {string} */ id) => (pinOf(id)?.querySelector('b')?.textContent || '').trim()

  // ── The sticky offset: the header's real height ─────────────────────────
  const header = document.querySelector('header')
  if (header && 'ResizeObserver' in window && getComputedStyle(header).position === 'sticky') {
    const setTop = () => {
      const h = Math.round(header.getBoundingClientRect().height)
      if (h > 0) root.style.setProperty('--fyl-top', `${h}px`)
    }
    const ro = new ResizeObserver(setTop)
    ro.observe(header)
    setTop()
    stops.push(() => {
      ro.disconnect()
      root.style.removeProperty('--fyl-top')
    })
  }

  // ── Every home search aims at the chosen neighbourhood ──────────────────
  const aimSearches = () => {
    document.querySelectorAll('form[data-home-search] select[name="area"]').forEach((sel) => {
      if (sel instanceof HTMLSelectElement && Array.from(sel.options).some((o) => o.value === active)) {
        sel.value = active
      }
    })
  }

  // ── Map or list ─────────────────────────────────────────────────────────
  let view = 'map'
  const setView = (/** @type {string} */ next) => {
    view = next === 'list' ? 'list' : 'map'
    if (frame) frame.setAttribute('data-view', view)
    sw?.querySelectorAll('button[data-fyl-view]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-fyl-view') === view))
    })
    if (view === 'list' && pins) {
      // Sort the list by name, as the study's list did; the map keeps its own order.
      const labels = Array.from(pins.querySelectorAll('label[data-fyl-pin]'))
      labels
        .sort((a, b) => (a.getAttribute('data-name') || '').localeCompare(b.getAttribute('data-name') || '', 'en-GB'))
        .forEach((l) => pins.appendChild(l))
      const row = pinOf(active)
      if (row instanceof HTMLElement) pins.scrollTop = Math.max(0, row.offsetTop - pins.clientHeight / 2 + 30)
    }
    if (opts.onRelayout) requestAnimationFrame(opts.onRelayout)
  }
  if (sw && frame) {
    sw.hidden = false
    frame.setAttribute('data-view', 'map')
    sw.querySelectorAll('button[data-fyl-view]').forEach((b) =>
      on(b, 'click', () => setView(b.getAttribute('data-fyl-view') || 'map')),
    )
  }

  // ── Dates and guests ────────────────────────────────────────────────────
  /** @type {Record<string, string>} */
  let trip = {}
  let tripChosen = false // set by the dialog; until then the trip follows the home searches
  const fmt = (/** @type {string} */ v) =>
    new Date(`${v}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const writeTrip = () => {
    if (tripFields) {
      tripFields.replaceChildren(
        ...Object.entries(trip).map(([k, v]) => {
          const input = document.createElement('input')
          input.type = 'hidden'
          input.name = k
          input.value = v
          return input
        }),
      )
    }
    /** @type {string[]} */
    const parts = []
    if (trip.in && trip.out) parts.push(`${fmt(trip.in)} – ${fmt(trip.out)}`)
    if (trip.adults) {
      const n = Number(trip.adults) + Number(trip.children || 0)
      parts.push(`${n} guest${n === 1 ? '' : 's'}`)
    }
    if (!trip.in && trip.mode) parts.unshift(trip.mode === 'weekly' ? 'Weekly' : 'Monthly')
    if (tripLabel) tripLabel.textContent = parts.join(' · ') || 'Dates & guests'
  }
  /** Follow a home search the visitor has filled in, until they set the trip here. */
  const followSearch = (/** @type {HTMLFormElement} */ search) => {
    if (tripChosen) return
    const t = tripFrom(search)
    // A search's own defaults (two adults, nightly) are not a choice of trip.
    const chosen = Boolean(t.in) || (t.adults && t.adults !== '2') || (t.children && t.children !== '0') || Boolean(t.mode)
    trip = chosen ? t : {}
    writeTrip()
  }
  if (edit && dialog && tripForm) {
    edit.hidden = false
    const f = tripForm.elements
    const inEl = /** @type {HTMLInputElement} */ (f.namedItem('in'))
    const outEl = /** @type {HTMLInputElement} */ (f.namedItem('out'))
    const dates = () => {
      const today = todayIso()
      inEl.min = today
      inEl.required = Boolean(outEl.value)
      outEl.required = Boolean(inEl.value)
      outEl.min = inEl.value && isDate(inEl.value)
        ? new Date(Date.parse(`${inEl.value}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
        : today
    }
    on(inEl, 'input', dates)
    on(outEl, 'input', dates)
    on(edit, 'click', () => {
      for (const k of TRIP_KEYS) {
        const el = f.namedItem(k)
        if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
          el.value = trip[k] || ({ adults: '2', children: '0', mode: 'nightly' })[/** @type {'adults'} */ (k)] || ''
        }
      }
      dates()
      dialog.showModal()
    })
    on(tripForm, 'submit', (e) => {
      e.preventDefault()
      trip = tripFrom(tripForm)
      tripChosen = true
      writeTrip()
      dialog.close()
      const live = $('[data-fyl-live]')
      if (live) live.textContent = 'Search details applied.'
    })
    const reset = $('[data-fyl-reset]')
    if (reset) on(reset, 'click', () => {
      trip = {}
      tripChosen = true
      writeTrip()
      dialog.close()
    })
    const close = $('[data-fyl-close]')
    if (close) on(close, 'click', () => dialog.close())
    // A click on the backdrop closes it; a click inside never does.
    on(dialog, 'click', (e) => {
      if (e.target !== dialog || !(e instanceof MouseEvent)) return
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
    })
    // Start from a home search the visitor already filled in.
    on(document, 'change', (e) => {
      const t = e.target
      const search = t instanceof Element ? t.closest('form[data-home-search]') : null
      if (search instanceof HTMLFormElement) followSearch(search)
    })
    const hero = document.querySelector('form[data-home-search="hero"]')
    if (hero instanceof HTMLFormElement) followSearch(hero)
  }

  // ── The phone's booking bar ─────────────────────────────────────────────
  const pill = document.querySelector('[data-ag-pill]')
  let pillLifted = false
  const liftPill = (/** @type {number} */ by) => {
    if (!(pill instanceof HTMLElement)) return
    if (by > 0) {
      pill.style.bottom = `${by + 12}px`
      pillLifted = true
    } else if (pillLifted) {
      pill.style.removeProperty('bottom')
      pillLifted = false
    }
  }
  const writeDock = () => {
    if (!dock) return
    const title = dock.querySelector('[data-fyl-dock-title]')
    const price = dock.querySelector('[data-fyl-dock-price]')
    if (title) title.textContent = nameOf(active)
    if (price) price.textContent = `From ${priceOf(active)} / night`
  }
  let dockFrame = 0
  const placeDock = () => {
    dockFrame = 0
    if (!dock || !book || !frame) return
    const top = header ? header.getBoundingClientRect().height : 0
    const b = book.getBoundingClientRect()
    const map = frame.getBoundingClientRect()
    const reading = right ? right.getBoundingClientRect().bottom > top : true
    const needed = b.bottom < top || (b.top > innerHeight - 24 && innerWidth <= 900 && map.top < innerHeight * 0.75)
    const show = needed && reading && innerHeight > 460 && !(dialog && dialog.open)
    if (dock.hidden === show) dock.hidden = !show
    liftPill(show ? dock.getBoundingClientRect().height : 0)
  }
  const onScroll = () => {
    if (!dockFrame) dockFrame = requestAnimationFrame(placeDock)
  }
  if (dock && book && form) {
    writeDock()
    const dockBook = dock.querySelector('[data-fyl-dock-book]')
    if (dockBook) on(dockBook, 'click', () => form.requestSubmit(book))
    on(window, 'scroll', onScroll, { passive: true })
    on(window, 'resize', onScroll, { passive: true })
    placeDock()
    stops.push(() => {
      if (dockFrame) cancelAnimationFrame(dockFrame)
      dock.hidden = true
      liftPill(0)
    })
  }

  // ── The river draws itself once, when the map comes into view ───────────
  if (frame && !reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          frame.setAttribute('data-seen', '')
          io.disconnect()
        }
      },
      { threshold: 0.08 },
    )
    io.observe(frame)
    stops.push(() => io.disconnect())
  }

  // ── Choosing ────────────────────────────────────────────────────────────
  /** @param {string} id @param {boolean} byVisitor */
  const select = (id, byVisitor) => {
    active = id
    publish()
    writeDock()
    if (!byVisitor) return
    aimSearches()
    // Say the change aloud: name, count and starting rate.
    const live = $('[data-fyl-live]')
    const rate = root.querySelector(`[data-fyl-rate="${CSS.escape(id)}"]`)
    if (live) {
      const parts = rate ? Array.from(rate.children).map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()) : []
      live.textContent = `${[nameOf(id), ...parts].join(', ')}.`
    }
    // Panels differ in height, so anything measuring the page must re-measure.
    if (opts.onRelayout) requestAnimationFrame(opts.onRelayout)
    onScroll()
    if (opts.onSelect) opts.onSelect(id)
  }

  on(root, 'change', (e) => {
    const t = e.target
    if (t instanceof HTMLInputElement && t.hasAttribute('data-fyl-radio') && t.checked) {
      select(t.value, e.isTrusted)
    }
  })

  // A neighbourhood picked in a search's own Location field moves the map too.
  on(document, 'change', (e) => {
    const t = e.target
    if (!(t instanceof HTMLSelectElement) || t.name !== 'area' || !t.closest('form[data-home-search]')) return
    const radio = radios.find((r) => r.value === t.value)
    if (!radio || radio.checked) return
    radio.checked = true
    select(radio.value, false)
    aimSearches()
  })

  publish()

  return () => {
    stops.forEach((stop) => stop())
  }
}
