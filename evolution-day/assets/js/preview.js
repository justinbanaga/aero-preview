// Mounts the page's own behaviour in the static preview. The real site does
// the same from two small React components (components/home/HomeEnhance.tsx,
// ScrollCraftMount.tsx); the modules themselves are identical.
import { initSearchAssist } from './search-assist.js'
import { initFindYourLondon } from './find-your-london.js'
import { initHeroDepth } from './hero-depth.js'
import { initPillYield } from './pill-yield.js'
initPillYield()

const hero = document.querySelector('[data-hero-depth]')
if (hero) initHeroDepth(hero)

document.querySelectorAll('form[data-home-search]').forEach((form) => {
  initSearchAssist(form, { guardPill: form.dataset.homeSearch === 'hero' })
})

const explorer = document.querySelector('[data-fyl-root]')
if (explorer) {
  initFindYourLondon(explorer, {
    onRelayout: () => window.ScrollCraft && window.ScrollCraft.instances.forEach((i) => i.layout()),
  })
}

// The phone menu is a native <details>; these are only its manners.
const menu = document.querySelector('header details')
if (menu) {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false
      menu.querySelector('summary').focus()
    }
  })
  document.addEventListener('pointerdown', (e) => {
    if (menu.open && e.target instanceof Node && !menu.contains(e.target)) menu.open = false
  })
}

// After load, when idle; whatever is on screen (or just below) is shown, not
// animated. Nothing is hidden until the engine is running (scroll-craft.css).
const start = () => {
  const root = document.getElementById('home')
  if (!root || !window.ScrollCraft) return
  const limit = innerHeight + 320
  root.querySelectorAll('[data-sc-in]').forEach((el) => {
    if (el.getBoundingClientRect().top < limit) {
      el.classList.add('sc-in')
      if (el.hasAttribute('data-sc-stagger')) Array.from(el.children).forEach((kid) => kid.classList.add('sc-in'))
    }
  })
  window.ScrollCraft.mount(root)
}
const whenIdle = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 300))
if (document.readyState === 'complete') whenIdle()
else addEventListener('load', whenIdle, { once: true })
