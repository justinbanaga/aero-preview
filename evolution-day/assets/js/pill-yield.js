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
 * it blink.
 *
 * WhatsApp is never more than one tap away: while the floating button is out
 * of the way (here, or while the hero search is on screen) and the utility
 * bar with its own WhatsApp link has scrolled off, the sticky header shows a
 * WhatsApp icon instead (`data-wa-handoff` on <body>; components/SiteHeader).
 *
 * Little work on scroll: an IntersectionObserver whose root box is the patch
 * of screen behind the button (its whole box, a little taller) reports every
 * control that starts or stops touching it, and only those few are measured
 * as the page scrolls.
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
const LEAD = 12
/** A control must really overlap the button, not just touch its edge, to count (px). */
const MIN_OVERLAP = 2

/** @returns {() => void} cleanup */
export function initPillYield() {
  const pill = document.querySelector('[data-ag-pill]')
  if (!(pill instanceof HTMLElement) || !('IntersectionObserver' in window)) return () => {}

  /** Controls the observer reports touching the patch behind the button. */
  /** @type {Set<Element>} */
  const touching = new Set()
  /** The patch, in viewport coordinates. */
  let box = { top: 0, left: 0, right: 0, bottom: 0 }
  let yielding = false
  let frame = 0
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
  /**
   * Is a control really under the button? The observer only reports a
   * control starting or stopping to touch the patch, not its overlap
   * growing, so the few that touch are measured here.
   */
  const covered = () => {
    for (const el of touching) {
      const r = el.getBoundingClientRect()
      const w = Math.min(r.right, box.right) - Math.max(r.left, box.left)
      const h = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top)
      if (w >= MIN_OVERLAP && h >= MIN_OVERLAP) return true
    }
    return false
  }
  const decide = () => {
    frame = 0
    const under = covered()
    if (under) {
      if (settle) clearTimeout(settle)
      settle = 0
      set(true)
    } else if (yielding && !settle) {
      settle = setTimeout(() => {
        settle = 0
        if (!covered()) set(false)
        else decide()
      }, SETTLE)
    }
  }

  // While anything touches the patch, re-measure as the page scrolls.
  const onScroll = () => {
    if (touching.size && !frame) frame = requestAnimationFrame(decide)
  }

  const watch = () => {
    if (io) io.disconnect()
    touching.clear()
    const r = pill.getBoundingClientRect()
    if (!r.width || !r.height) return decide()
    box = { top: r.top - LEAD, left: r.left, right: r.right, bottom: r.bottom + LEAD }
    // The root box, as margins in from each edge of the viewport.
    const top = Math.max(0, Math.round(r.top + r.height * INSET - LEAD))
    const left = Math.round(r.left + r.width * INSET)
    const right = Math.round(innerWidth - (r.right - r.width * INSET))
    const bottom = Math.max(0, Math.round(innerHeight - (r.bottom - r.height * INSET) - LEAD))
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) touching.add(e.target)
          else touching.delete(e.target)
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
  addEventListener('scroll', onScroll, { passive: true })
  watch()

  // The hand-off to the header.
  const utility = document.querySelector('header')?.previousElementSibling ?? null
  let utilityOnScreen = true
  const handoff = () => {
    const away = document.body.hasAttribute('data-pill-yield') || document.body.hasAttribute('data-home-search-inview')
    const on = away && !utilityOnScreen
    if (on !== document.body.hasAttribute('data-wa-handoff')) document.body.toggleAttribute('data-wa-handoff', on)
  }
  /** @type {IntersectionObserver | null} */
  let utilityIo = null
  if (utility) {
    utilityIo = new IntersectionObserver((entries) => {
      for (const e of entries) utilityOnScreen = e.isIntersecting
      handoff()
    })
    utilityIo.observe(utility)
  }
  const bodyMo = new MutationObserver(handoff)
  bodyMo.observe(document.body, { attributes: true, attributeFilter: ['data-pill-yield', 'data-home-search-inview'] })
  handoff()

  return () => {
    if (utilityIo) utilityIo.disconnect()
    bodyMo.disconnect()
    document.body.removeAttribute('data-wa-handoff')
    removeEventListener('resize', onResize)
    removeEventListener('scroll', onScroll)
    if (frame) cancelAnimationFrame(frame)
    if (resized) clearTimeout(resized)
    if (settle) clearTimeout(settle)
    if (io) io.disconnect()
    set(false)
  }
}
