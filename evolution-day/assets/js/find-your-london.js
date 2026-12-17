/**
 * "Find your London": the behaviour behind the home page's neighbourhood
 * explorer. Plain DOM, no framework, no imports, so the Next page and a static
 * copy of the page run exactly the same code.
 *
 * The explorer is a server-rendered GET form whose radio group IS the choice:
 * with JavaScript off, CSS alone swaps the panels and the form still submits
 * `area=<id>` to /properties. This file adds what CSS cannot:
 *
 *   - `data-active` on the root, for browsers without `:has()`;
 *   - the day's three states (morning, evening, weekend) as the visitor
 *     scrolls through the chosen neighbourhood, published as `data-time` and
 *     computed from scroll position, never from event order;
 *   - the chosen neighbourhood carried into every home availability search;
 *   - a restart at the top of the day when the choice changes mid-scroll.
 *
 * Markup contract (components/home/FindYourLondon.tsx):
 *   root            [data-fyl-root]
 *   radios          input[data-fyl-radio]  name="area"
 *   panels          [data-fyl-panel="<id>"]   (several kinds per id)
 *   day chapters    [data-fyl-chapter="morning|evening|weekend"]
 *   the day column  [data-fyl-day]
 *   searches        form[data-home-search] select[name="area"]
 */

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
  // The layout where the map stays on screen (FindYourLondon.module.css, above 980px).
  const wide = matchMedia('(min-width: 981px)')
  const day = root.querySelector('[data-fyl-day]')
  let active = (radios.find((r) => r.checked) ?? radios[0]).value
  let time = 'morning'
  /** @type {Element[]} */
  let chapters = []
  let frame = 0
  let near = true
  /** @type {IntersectionObserver | null} */
  let io = null

  // The scene's whole state, readable by CSS and by tests. It is deliberately
  // NOT published as `data-sc-verify-state`: that attribute tells the Scroll
  // Craft harness the page is a fixed stage, which switches its dead-scroll
  // check on for every ordinary section. Here the map is only a companion to
  // content that scrolls, so the functional checks assert these two instead.
  const publish = () => {
    root.setAttribute('data-active', active)
    root.setAttribute('data-time', time)
  }

  // The time of day is a pure function of where the page is: the last chapter
  // of the chosen neighbourhood whose top has passed the middle of the
  // viewport. Above the day it is morning. (An observer's event ORDER is not a
  // position: jump the page and it reports whichever chapter it saw last.)
  // While the day scrolls back to its morning after a new choice, the time
  // stays morning: the new neighbourhood's own evening may be passing under
  // the middle of the screen on the way up.
  let holding = false
  const measure = () => {
    frame = 0
    // The restart is over once the day has arrived where it was sent.
    if (holding && day instanceof HTMLElement) {
      const target = parseFloat(getComputedStyle(day).scrollMarginTop) || 0
      if (Math.abs(day.getBoundingClientRect().top - target) < 2) holding = false
    }
    if (holding) return
    const mid = innerHeight * 0.5
    let next = 'morning'
    for (const el of chapters) {
      const r = el.getBoundingClientRect()
      if (r.height > 0 && r.top <= mid) next = el.getAttribute('data-fyl-chapter') || next
    }
    if (next !== time) {
      time = next
      publish()
    }
  }
  const onScroll = () => {
    if (near && !frame) frame = requestAnimationFrame(measure)
  }

  const watchChapters = () => {
    chapters = Array.from(
      root.querySelectorAll(`[data-fyl-panel="${CSS.escape(active)}"] [data-fyl-chapter]`),
    )
    measure()
  }

  // The names (and, on wide screens, the map) stick just under the site
  // header. The stylesheet carries a fallback height per breakpoint, but the
  // header's real height depends on whether its navigation has wrapped, which
  // no media query can know: between the two the page showed through a gap
  // above the names. With scripting on, the offset is the measured height.
  /** @type {ResizeObserver | null} */
  let ro = null
  const header = document.querySelector('header')
  if (header && 'ResizeObserver' in window && getComputedStyle(header).position === 'sticky') {
    const setTop = () => {
      const h = Math.round(header.getBoundingClientRect().height)
      if (h > 0) root.style.setProperty('--fyl-top', `${h}px`)
    }
    ro = new ResizeObserver(setTop)
    ro.observe(header)
    setTop()
  }

  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll, { passive: true })
  // Nothing to measure while the explorer is far from the screen.
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) near = entry.isIntersecting
        // Ready the map's night drawing while the section is near the screen
        // (the stylesheet has it drawn, barely visible), so neither the
        // evening's first frame nor a jump into the evening is spent drawing it.
        // Only where the map stays on screen through the day (the wide
        // layout): on phones it has scrolled away before evening, and drawing
        // the night there would only cost scrolling.
        root.toggleAttribute('data-night-warm', near && wide.matches)
        if (near) onScroll()
      },
      { rootMargin: '50% 0px 50% 0px' },
    )
    io.observe(root)
  }

  /** Aim every home search at the chosen neighbourhood. */
  const aimSearches = () => {
    document.querySelectorAll('form[data-home-search] select[name="area"]').forEach((sel) => {
      if (sel instanceof HTMLSelectElement && Array.from(sel.options).some((o) => o.value === active)) {
        sel.value = active
      }
    })
  }

  /**
   * @param {string} id
   * @param {boolean} byVisitor
   */
  const select = (id, byVisitor) => {
    active = id
    time = 'morning'
    publish()
    // Mid-day when the choice changed: the new day starts from its morning.
    // (Measured only now: before `publish()` both the old and the new
    // neighbourhood's panels were displayed for a moment, and reading the
    // layout then let the browser's scroll anchoring throw the page down by a
    // whole panel before the restart scrolled it back.)
    const restart = byVisitor && day instanceof HTMLElement && day.getBoundingClientRect().top < 0
    holding = restart
    watchChapters()
    if (!byVisitor) return
    aimSearches()
    // Say the change aloud: the count line for the chosen neighbourhood.
    const live = root.querySelector('[data-fyl-live]')
    const line = root.querySelector(`p[data-fyl-panel="${CSS.escape(id)}"]`)
    if (live && line) live.textContent = `${(line.textContent || '').replace(/\s+/g, ' ').trim()}.`
    // Bring the chosen chip into view in its strip (phones) without moving the page.
    const radio = radios.find((r) => r.value === id)
    const chip = radio ? radio.closest('label') : null
    const strip = chip ? chip.parentElement : null
    if (chip && strip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({
        left: chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2,
        behavior: reduce ? 'auto' : 'smooth',
      })
    }
    if (restart && day instanceof HTMLElement) {
      day.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
      const release = () => {
        if (!holding) return
        holding = false
        removeEventListener('scrollend', release)
        measure()
      }
      addEventListener('scrollend', release)
      setTimeout(release, reduce ? 150 : 1600)
    }
    // Panels differ in height, so anything measuring the page must re-measure.
    if (opts.onRelayout) requestAnimationFrame(opts.onRelayout)
    if (opts.onSelect) opts.onSelect(id)
  }

  /** @param {Event} e */
  const onChange = (e) => {
    const t = e.target
    if (t instanceof HTMLInputElement && t.hasAttribute('data-fyl-radio') && t.checked) {
      select(t.value, e.isTrusted)
    }
  }
  root.addEventListener('change', onChange)

  // A map pin is a <label> for its radio in the names row. Left to the
  // browser, a click focuses that radio and scrolls the page up to the row.
  // Mid-day that jump comes before the restart above, and with reduced
  // motion it stopped the restart from running at all, leaving the new day
  // far down the screen. Mid-day only, then, check it here, focus it without
  // scrolling and carry on as a choice. Otherwise the browser does exactly
  // what it always did.
  /** @param {MouseEvent} e */
  const onPinClick = (e) => {
    const t = e.target
    const pin = t instanceof Element ? t.closest('label[data-fyl-pin]') : null
    if (!(pin instanceof HTMLLabelElement) || !root.contains(pin)) return
    const radio = radios.find((r) => r.id === pin.htmlFor)
    if (!radio) return
    // Already chosen, or not mid-day: exactly what the browser always did.
    if (radio.checked || !(day instanceof HTMLElement) || day.getBoundingClientRect().top >= 0) return
    e.preventDefault()
    radio.focus({ preventScroll: true })
    radio.checked = true
    select(radio.value, true)
  }
  root.addEventListener('click', onPinClick)

  // A neighbourhood picked in a search's own Location field moves the map too.
  /** @param {Event} e */
  const onSearchArea = (e) => {
    const t = e.target
    if (!(t instanceof HTMLSelectElement) || t.name !== 'area' || !t.closest('form[data-home-search]')) return
    const radio = radios.find((r) => r.value === t.value)
    if (!radio || radio.checked) return
    radio.checked = true
    select(radio.value, false)
    aimSearches()
  }
  document.addEventListener('change', onSearchArea)

  // The map's night: a copy of the day drawing with every id renamed, laid
  // over it (components/home/AtlasEngraving.tsx leaves the layer empty). Its
  // palette and its fade are in the stylesheet.
  const nightLayer = root.querySelector('[data-fyl-night]')
  const dayDrawing = root.querySelector('svg.atl-london')
  if (nightLayer && dayDrawing && !nightLayer.firstElementChild) {
    nightLayer.innerHTML = dayDrawing.outerHTML.replace(/(id="|href="#|url\(#)atl-/g, '$1atn-')
  }

  publish()
  watchChapters()

  return () => {
    root.removeEventListener('change', onChange)
    root.removeEventListener('click', onPinClick)
    document.removeEventListener('change', onSearchArea)
    removeEventListener('scroll', onScroll)
    removeEventListener('resize', onScroll)
    if (frame) cancelAnimationFrame(frame)
    if (io) io.disconnect()
    if (ro) {
      ro.disconnect()
      root.style.removeProperty('--fyl-top')
    }
  }
}
