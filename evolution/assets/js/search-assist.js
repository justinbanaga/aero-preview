/**
 * Progressive enhancement for a home availability search. Plain DOM, no
 * framework, no imports: the Next page mounts it from a client component and a
 * static copy of the page can load this same file as a module.
 *
 * The form is a server-rendered GET form and works without any of this. With
 * it:
 *   - a check-out on or before the check-in can no longer be chosen;
 *   - the chosen dates are echoed in an unambiguous British form with the
 *     night count. A native date input renders in the BROWSER's locale, not the
 *     page's, so a visitor on a US-locale device sees mm/dd/yyyy on a London
 *     site; the echo reads the same everywhere;
 *   - optionally, the fixed WhatsApp pill stays out of the way while the form
 *     is on screen on small viewports (it used to sit over the fields).
 *
 * Stay dates are calendar days, formatted in UTC so the day never shifts for a
 * visitor west of London (see the note in lib/format.ts).
 */

const DAY = 86_400_000
const ISO = /^\d{4}-\d{2}-\d{2}$/
const FMT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

/** @param {string} v */
function parse(v) {
  return ISO.test(v) ? Date.parse(`${v}T00:00:00Z`) : Number.NaN
}

/**
 * "Fri 12 Dec to Mon 15 Dec · 3 nights", or a prompt for the missing date.
 * @param {string} checkIn ISO date or ''
 * @param {string} checkOut ISO date or ''
 * @returns {string}
 */
export function stayEcho(checkIn, checkOut) {
  const a = parse(checkIn)
  const b = parse(checkOut)
  if (Number.isNaN(a)) return ''
  if (Number.isNaN(b) || b <= a) return `Check-in ${FMT.format(a)}. Now choose your check-out.`
  const nights = Math.round((b - a) / DAY)
  return `${FMT.format(a)} to ${FMT.format(b)} · ${nights} night${nights === 1 ? '' : 's'}.`
}

/**
 * @param {HTMLFormElement} form
 * @param {{ guardPill?: boolean }} [opts]
 * @returns {() => void} cleanup
 */
export function initSearchAssist(form, opts = {}) {
  const inEl = form.elements.namedItem('in')
  const outEl = form.elements.namedItem('out')
  const echo = form.querySelector('[data-stay-echo]')
  if (!(inEl instanceof HTMLInputElement) || !(outEl instanceof HTMLInputElement)) return () => {}

  const baseMin = outEl.min

  const sync = () => {
    const a = parse(inEl.value)
    if (Number.isNaN(a)) {
      outEl.min = baseMin
    } else {
      outEl.min = new Date(a + DAY).toISOString().slice(0, 10)
      if (outEl.value && outEl.value <= inEl.value) outEl.value = ''
    }
    if (echo) echo.textContent = stayEcho(inEl.value, outEl.value)
  }

  /** @param {Event} e */
  const onChange = (e) => {
    if (e.target !== inEl && e.target !== outEl) return
    sync()
    // Picking a check-in leads straight to the check-out, where the browser
    // allows it. showPicker needs a real user gesture and is not everywhere.
    if (e.target === inEl && e.isTrusted && inEl.value && !outEl.value) {
      try {
        outEl.showPicker?.()
      } catch {
        /* not allowed here: the visitor taps the field as usual */
      }
    }
  }
  form.addEventListener('change', onChange)
  sync()

  /** @type {IntersectionObserver | null} */
  let io = null
  if (opts.guardPill && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) document.body.setAttribute('data-home-search-inview', '1')
          else document.body.removeAttribute('data-home-search-inview')
        }
      },
      { threshold: 0.12 },
    )
    io.observe(form)
  }

  return () => {
    form.removeEventListener('change', onChange)
    if (io) {
      io.disconnect()
      document.body.removeAttribute('data-home-search-inview')
    }
  }
}
