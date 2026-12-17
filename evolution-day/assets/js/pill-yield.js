/**
 * The fixed WhatsApp button steps aside whenever it would sit on a control.
 *
 * The button ([data-ag-pill], components/SiteFooter.tsx) is fixed to the
 * bottom-right corner. On phones and tablets that corner passes over the
 * page's own controls as it scrolls (a measured 15–19% of scroll positions on
 * the home page: both "Check availability" buttons, the map's names, the FAQ,
 * the newsletter, apartment cards), so a tap meant for the page opened
 * WhatsApp. While anything a visitor could tap lies under the button, it
 * fades out and takes no taps. It returns once nothing has been under it for
 * 0.4 seconds, so slow scrolling past a row of links does not make
 * it blink. (The header's WhatsApp link scrolls away with the header, so this
 * is not a promise that WhatsApp is always on screen; it is on screen
 * whenever the button would not be in the way.)
 *
 * No work on scroll: an IntersectionObserver whose root box is the patch of
 * screen behind the button (its whole box, a little taller) reports
 * every control entering or leaving it.
 *
 * Plain DOM, no imports, so the Next page and the static preview run the same
 * file. Publishes `data-pill-yield` on <body>; app/home.module.css fades the
 * button out while it is set.
 */

const CONTROL =
  'a[href], button, input, select, textarea, label, summary, [role="button"], [role="radio"], [role="tab"], [tabindex]:not([tabindex="-1"])'

/** The patch that counts: the button's whole box (its rim takes taps too). */
const INSET = 0
/** How long nothing must be under the button before it comes back, in ms. */
const SETTLE = 400
/** The observer reports a frame late; this much lead above and below (the way
 * the page scrolls) makes the button step aside before a control arrives. */
const LEAD = 10

/** @returns {() => void} cleanup */
export function initPillYield() {
  const pill = document.querySelector('[data-ag-pill]')
  if (!(pill instanceof HTMLElement) || !('IntersectionObserver' in window)) return () => {}

  /** @type {Set<Element>} */
  const under = new Set()
  let yielding = false
  /** @type {ReturnType<typeof setTimeout> | 0} */
  let settle = 0
  /** @type {IntersectionObserver | null} */
  let io = null

  const set = (/** @type {boolean} */ next) => {
    if (next === yielding) return
    yielding = next
    if (next) document.body.setAttribute('data-pill-yield', '1')
    else document.body.removeAttribute('data-pill-yield')
  }
  const decide = () => {
    if (under.size) {
      if (settle) clearTimeout(settle)
      settle = 0
      set(true)
    } else if (yielding && !settle) {
      settle = setTimeout(() => {
        settle = 0
        if (!under.size) set(false)
      }, SETTLE)
    }
  }

  const watch = () => {
    if (io) io.disconnect()
    under.clear()
    const r = pill.getBoundingClientRect()
    if (!r.width || !r.height) return decide()
    // The root box, as margins in from each edge of the viewport.
    const top = Math.max(0, Math.round(r.top + r.height * INSET - LEAD))
    const left = Math.round(r.left + r.width * INSET)
    const right = Math.round(innerWidth - (r.right - r.width * INSET))
    const bottom = Math.max(0, Math.round(innerHeight - (r.bottom - r.height * INSET) - LEAD))
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRect.width > 0 && e.intersectionRect.height > 0) under.add(e.target)
          else under.delete(e.target)
        }
        decide()
      },
      { rootMargin: `${-top}px ${-right}px ${-bottom}px ${-left}px` },
    )
    document.querySelectorAll(CONTROL).forEach((el) => {
      if (!pill.contains(el)) observer.observe(el)
    })
    io = observer
  }

  // The button's place depends on the viewport.
  /** @type {ReturnType<typeof setTimeout> | 0} */
  let resized = 0
  const onResize = () => {
    if (resized) clearTimeout(resized)
    resized = setTimeout(watch, 150)
  }
  addEventListener('resize', onResize, { passive: true })
  watch()

  return () => {
    removeEventListener('resize', onResize)
    if (resized) clearTimeout(resized)
    if (settle) clearTimeout(settle)
    if (io) io.disconnect()
    set(false)
  }
}
