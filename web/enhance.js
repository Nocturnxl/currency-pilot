import './app.js'
import { icon } from './charts.js'

const $ = (id) => document.getElementById(id)
const mobile = window.matchMedia('(max-width: 880px)')
const nav = $('mobile-nav')
const anchor = document.createElement('div')
anchor.id = 'results-start'
nav.before(anchor)
const tabs = nav.querySelectorAll('button')
const main = $('main')
$('start-form').addEventListener('input', () => {
  $('start-error').hidden = true
  $('start-error').textContent = ''
})
function switchPane(name, scroll = false) {
  main.dataset.pane = name
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.pane === name))
  if (scroll && mobile.matches) {
    // Sticky navigation itself stays at 0px even after a long scroll.
    // Use its in-flow marker so a different route always opens at the top.
    if (anchor.getBoundingClientRect().top < 0 || anchor.getBoundingClientRect().top > innerHeight * 0.55)
      anchor.scrollIntoView({ block: 'start', behavior: 'instant' })
    if (name === 'orders') {
      const target = $('detail')
      target.setAttribute('tabindex', '-1')
      target.focus({ preventScroll: true })
    }
  }
}
for (const tab of tabs) tab.onclick = () => switchPane(tab.dataset.pane, true)
const restore = () => switchPane('orders')
for (const id of ['sample', 'rescan', 'home', 'stop', 'edit']) $(id).addEventListener('click', restore)
$('start-form').addEventListener('submit', restore)
$('routes').addEventListener('click', (e) => {
  if (e.target.closest('[data-index]') && mobile.matches) switchPane('orders', true)
})
$('detail').addEventListener('click', (e) => {
  if (e.target.closest('#empty-button') && mobile.matches) {
    switchPane(e.target.textContent.includes('Review') ? 'filters' : 'rotations', true)
  }
})
$('filters').addEventListener('submit', () => {
  if ($('filter-error').hidden) switchPane('orders', true)
})
main.addEventListener('click', (e) => {
  if (e.target.closest('#show-check') && !$('manual').open) switchPane('orders', true)
})
function updateCount() {
  $('mobile-count').textContent = $('count').textContent
  $('mobile-count').hidden = !$('filter-error').hidden
}
const countObserver = new MutationObserver(updateCount)
countObserver.observe($('count'), { childList: true })
countObserver.observe($('filter-error'), { attributes: true, attributeFilter: ['hidden'] })
restore()
const help = $('help')
help.setAttribute('aria-label', 'How it works')
help.innerHTML =
  icon('help') + '<span class="wide-label">How it works</span><span class="phone-label">Guide</span>'
const keys = (parent) => {
  for (const el of parent.querySelectorAll('input[type=number]')) {
    el.inputMode = ['any', '.05', '.25'].includes(el.getAttribute('step')) ? 'decimal' : 'numeric'
  }
}
keys(document)
const fields = new MutationObserver((changes) => {
  for (const change of changes) {
    for (const node of change.addedNodes) if (node.nodeType === 1) keys(node)
  }
})
for (const name of ['manual-body', 'detail']) fields.observe($(name), { childList: true, subtree: true })

// Use the browser's own install prompt where available. iOS exposes installation
// through Share. Instructions remain accessible even without an install event.
let promptEvent
const install = $('install')
const installed = window.matchMedia('(display-mode: standalone)')
install.hidden = installed.matches || navigator.standalone === true
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  promptEvent = e
})
window.addEventListener('appinstalled', () => {
  install.hidden = true
  promptEvent = null
})
install.onclick = async () => {
  if (promptEvent) {
    const next = promptEvent
    promptEvent = null
    try {
      await next.prompt()
      return
    } catch {
      /* Show manual instructions. */
    }
  }
  $('manual-head').textContent = 'Add Currency Pilot'
  $('manual-body').innerHTML =
    '<p>Keep the calculator beside your game. You can use the website without installing it.</p>' +
    '<h3>iPhone or iPad</h3><p>Open this page in Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown and tap Add.</p>' +
    '<h3>Android</h3><p>Open the browser menu and choose Add to Home screen or Install app.</p>' +
    '<h3>Computer</h3><p>Use the install icon in the browser address bar if available, or bookmark this page.</p>' +
    '<p>Open the app online once to save the example. A fresh scan still requires internet access.</p>'
  $('manual').showModal()
}
function network() {
  $('network').hidden = navigator.onLine
  $('go').disabled = !navigator.onLine
  document.body.classList.toggle('disconnected', !navigator.onLine)
}
window.addEventListener('online', network)
window.addEventListener('offline', network)
network()
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {
    $('install-note').hidden = false
  })
}
