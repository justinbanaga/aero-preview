/**
 * The hero's near plane: the promenade lamp, lifted out of the photograph so
 * that it can move against the skyline. Plain DOM, no framework, no imports,
 * so the Next page and a static copy of the page run exactly the same code.
 *
 * The hero is complete without this file: the photograph is one image, with
 * the lamp in it. This file fetches two small layers once the page has loaded
 * (the lamp with real alpha, and a patch of what stands behind it) and, only
 * when both have decoded, lays them over the photograph in a single frame. At
 * rest the three together are the photograph again, so nothing visibly changes
 * at that moment. From then on the lamp answers the pointer more than the
 * skyline does and lags the scroll less. That difference is the depth; the
 * movement itself is CSS (app/home.module.css), driven by values the Scroll
 * Craft engine already publishes on the hero.
 *
 * It does nothing under reduced motion or when the visitor has asked their
 * browser to save data, and it is used only where all three of these hold:
 *
 *   - the wide layout (921px and up). On phones there is no skyline band, and
 *     on the tablet layout the hero shows the lamp down to its base;
 *   - the lamp's cut foot is out of sight: below the hero's lower edge, or
 *     behind the apartment plate that rises over the hero's foot. The layer
 *     stops a little below what the hero shows; where it would stop in view,
 *     the lamp would part from its base as soon as it moved;
 *   - the screen shows the layers at three quarters of their own size or more.
 *     Smaller than that (a narrow window on an ordinary-density screen) the
 *     browser shrinks a layer differently from the way the photograph was
 *     shrunk for it, and the lamp looks crisper than its surroundings.
 *
 * If either layer fails to load, neither is used. If the window is resized so
 * that one of the three no longer holds, the layers are taken off again.
 *
 * Markup contract (app/page.tsx):
 *   hero    [data-hero-depth]    the hero section; the engine publishes --sc-p here
 *   plane   [data-hero-plane]    the photograph's own box, with
 *           data-depth-lamp / data-depth-plate naming the two files and
 *           data-photo-width giving the photograph's own width in pixels
 *   cover   [data-hero-cover]    the plate from the next section that rises
 *           over the hero's foot (optional)
 * Added by this file:
 *   img[data-hero-plate], img[data-hero-lamp] inside the plane
 *   data-depth="on" on the plane
 *   --hero-p0 on the hero: the engine's progress for the hero at the top of
 *   the page, which is the lamp's rest position
 *
 * Both layers are made from the photograph by
 * docs/scrollcraft/builds/homepage-evolution/tools/hero-planes.mjs.
 */

/**
 * @param {HTMLElement} hero
 * @returns {() => void} cleanup
 */
export function initHeroDepth(hero) {
  /** @type {HTMLElement | null} */
  const plane = hero.querySelector('[data-hero-plane]')
  const lampSrc = plane && plane.getAttribute('data-depth-lamp')
  const plateSrc = plane && plane.getAttribute('data-depth-plate')
  if (!plane || !lampSrc || !plateSrc) return () => {}
  const photoWidth = Number(plane.getAttribute('data-photo-width')) || 0
  /** The least share of their own size at which the layers are shown. */
  const LEAST_SCALE = 0.75
  /** How far out of sight the lamp's foot must start (it can rise 8px with the pointer). */
  const FOOT_MARGIN = 9

  const wide = matchMedia('(min-width: 921px)')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  /** @type {{ saveData?: boolean } | undefined} */
  const connection = /** @type {any} */ (navigator).connection
  let stopped = false
  let on = false
  let loading = false
  let timer = 0
  let idle = 0
  /** @type {HTMLImageElement[]} */
  let layers = []
  /** @type {ResizeObserver | null} */
  let ro = null

  // The engine's progress for a section in the flow of the page is
  // (scrollY + viewport - top) / (height + viewport). Its value at scrollY 0
  // is where the lamp rests; the stylesheet measures the lamp's travel from it.
  const restProgress = () => {
    const r = hero.getBoundingClientRect()
    const vh = window.innerHeight
    return Math.min(1, Math.max(0, (vh - (r.top + window.scrollY)) / (r.height + vh)))
  }
  const measure = () => hero.style.setProperty('--hero-p0', restProgress().toFixed(4))

  /** An element's distance from the top of the document, as laid out (transforms not counted). */
  const layoutTop = (el) => {
    let y = 0
    for (let node = el; node instanceof HTMLElement; node = node.offsetParent) y += node.offsetTop
    return y
  }

  /** A fraction the page set on the hero (see app/page.tsx). */
  const fraction = (name) => parseFloat(getComputedStyle(hero).getPropertyValue(name)) || 0

  /** Whether the lamp may stand apart on this screen, as it is now. */
  const suits = () => {
    if (!wide.matches || reduce.matches || (connection && connection.saveData)) return false
    // Device pixels the photograph's box covers, against the photograph's own.
    const shown = plane.getBoundingClientRect().width * (window.devicePixelRatio || 1)
    if (photoWidth && shown < photoWidth * LEAST_SCALE) return false
    // Where the lamp's layer ends, measured from the hero's top with the page
    // at the top (layout boxes, so no movement is counted). The engine holds
    // the plane a little above its place there on a short screen: count that.
    const rate = (parseFloat(plane.getAttribute('data-sc-parallax') || '0') || 0) * 100
    const lift = Math.min(0, rate * (restProgress() - 0.5))
    const foot = plane.offsetTop + (fraction('--hero-lamp-top') + fraction('--hero-lamp-height')) * plane.offsetHeight + lift
    // Out of sight below the hero's lower edge?
    if (foot - hero.clientHeight >= FOOT_MARGIN) return true
    // Or behind the plate that rises over the hero's foot? From rest the lamp
    // only ever falls behind the page and that plate only ever rises, so if the
    // plate covers the foot at rest it covers it all the way.
    const cover = document.querySelector('[data-hero-cover]')
    if (!(cover instanceof HTMLElement)) return false
    const box = cover.getBoundingClientRect()
    const centre = hero.getBoundingClientRect().left + plane.offsetLeft + (fraction('--hero-lamp-left') + fraction('--hero-lamp-width') / 2) * plane.offsetWidth
    const reach = 0.02 * plane.offsetWidth + 28 // half the lamp's base, plus its travel with the pointer
    if (!box.width || centre - reach < box.left || centre + reach > box.right) return false
    // The plate's own parallax sets it down below its place at rest, by at most this much.
    const drop = Math.abs(parseFloat(cover.getAttribute('data-sc-parallax') || '0') || 0) * 50
    return layoutTop(cover) + drop <= layoutTop(hero) + foot - FOOT_MARGIN
  }

  const off = () => {
    layers.forEach((img) => img.remove())
    layers = []
    plane.removeAttribute('data-depth')
    on = false
  }

  /** @param {string} src */
  const fetchLayer = (src) => {
    const img = new Image()
    img.decoding = 'async'
    img.alt = ''
    img.draggable = false
    img.src = src
    const ready = img.decode
      ? img.decode().catch(() => {
          // decode() can refuse for reasons that have nothing to do with the
          // file (a busy or backgrounded page). If the image did load, use it.
          if (!(img.complete && img.naturalWidth > 0)) throw new Error('hero layer did not load')
        })
      : new Promise((resolve, reject) => {
          img.onload = resolve
          img.onerror = reject
        })
    return ready.then(() => img)
  }

  const start = () => {
    if (stopped || on || loading || !suits()) return
    loading = true
    Promise.all([fetchLayer(plateSrc), fetchLayer(lampSrc)]).then(
      ([plate, lamp]) => {
        loading = false
        if (stopped || on || !suits()) return
        plate.setAttribute('data-hero-plate', '')
        lamp.setAttribute('data-hero-lamp', '')
        layers = [plate, lamp]
        measure()
        plane.append(plate, lamp)
        plane.setAttribute('data-depth', 'on')
        on = true
        if (!ro && 'ResizeObserver' in window) {
          ro = new ResizeObserver(measure)
          ro.observe(hero)
        }
      },
      () => {
        // A layer that will not load leaves the photograph as it is.
        loading = false
      },
    )
  }

  // After load, when the browser is idle: the layers never compete with the
  // first paint, the photograph or the search.
  const whenIdle = () => {
    if ('requestIdleCallback' in window) idle = requestIdleCallback(start, { timeout: 3000 })
    else timer = window.setTimeout(start, 600)
  }
  if (document.readyState === 'complete') whenIdle()
  else window.addEventListener('load', whenIdle, { once: true })
  // A window that is resized gets its lamp, or loses it, as the three
  // conditions come and go.
  let resized = 0
  const onResize = () => {
    clearTimeout(resized)
    resized = window.setTimeout(() => {
      if (stopped) return
      measure()
      if (on && !suits()) off()
      else start()
    }, 300)
  }
  window.addEventListener('resize', onResize)

  return () => {
    stopped = true
    window.removeEventListener('load', whenIdle)
    window.removeEventListener('resize', onResize)
    clearTimeout(resized)
    if (idle && 'cancelIdleCallback' in window) cancelIdleCallback(idle)
    if (timer) clearTimeout(timer)
    if (ro) ro.disconnect()
    off()
    hero.style.removeProperty('--hero-p0')
  }
}
