import { chromium } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '.local/ui')
await mkdir(out, { recursive: true })
const host = 'https://pilot.test'
const errors = []
const browser = await chromium.launch({ channel: process.env.PILOT_BROWSER || 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1350, height: 900 } })
await page.addInitScript(() => {
  let contents = ''
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async (text) => {
        contents = text
      },
      readText: async () => contents,
    },
  })
})
page.on('pageerror', (e) => {
  console.log(String(e))
  errors.push(e.message)
})
page.setDefaultTimeout(4000)
await page.route('**/*', async (route) => {
  const u = new URL(route.request().url())
  const name = u.pathname.slice(1) || 'index.html'
  if (
    u.origin !== host ||
    !/^(?:[-a-z]+\.(?:html|css|js|json)|art\/[-a-z]+\.png|type\/cinzel\.ttf)$/.test(name)
  )
    return route.abort()
  return route.fulfill({ path: join(root, 'ui', name) })
})
const seen = []
const frames = JSON.parse(await readFile(join(root, 'ui', 'sample.json')))
let offline = false
await page.exposeFunction('hourMock', async (start) => {
  if (offline) throw Error('Market offline')
  if (!seen.length) seen.push(start)
  const i = (seen[0] - start) / 3600
  const f = frames[i]
  if (!f) throw Error('Unknown hour')
  if (i) seen.push(start)
  const leagues = {
    [f.league]: { pairs: f.pairs, omitted: f.omitted },
    'HC Test League': { pairs: f.pairs.slice(0, 10) },
  }
  return { start, leagues, version: 1 }
})
await page.addInitScript(() => {
  window.__TAURI__ = { core: { invoke: (cmd, { start }) => window.hourMock(start) } }
})
const loc = (selector) => page.locator(selector)
const click = async (s) => loc(s).first().click()
const value = async (s) => loc(s).first().innerText()
const wait = async (s) => loc(s).first().waitFor({ state: 'visible' })
const section = async (name, selector) => {
  await loc(selector).screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
}
const assertView = async (name, w, h, partial = false) => {
  await page.setViewportSize({ width: w, height: h })
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(155)
  const stat = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    cut: [
      ...document.querySelectorAll(
        'button, .card, .fields, .filter-line, .amount-cell, .chart, .start-form, .order-head, #detail, .ledger, .routes, .chain, .intro, table',
      ),
    ]
      .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 3)
      .map((x) => [x.id, x.className, x.textContent.slice(0, 25), x.scrollWidth - x.clientWidth])
      .slice(0, 6),
  }))
  await page.screenshot({ path: join(out, name + '.png'), fullPage: !partial })
  console.log('layout', name, w, stat)
  assert.equal(stat.overflow, 0)
  assert.equal(stat.cut.length, 0)
}
try {
  await page.goto(host)
  await wait('#go')
  assert.equal(seen.length, 0)
  await assertView('start', 1280, 790, true)
  await assertView('wide', 1640, 760, true)
  await assertView('laptop', 1366, 720, true)
  assert(
    await page.evaluate(
      () => document.fonts.check('600 24px Cinzel') && document.querySelector('.mark').naturalWidth > 0,
    ),
  )
  await assertView('start-small', 780, 580)
  await click('#go')
  await wait('#start-error')
  assert.equal(seen.length, 0)
  await loc('#stake').fill('20')
  await click('#go')
  await wait('.route')
  await page.waitForFunction(() => document.querySelector('#progress-note').textContent.includes('24 hours'))
  assert.equal(seen.length, 24)
  await assertView('results', 1380, 900)
  assert((await value('.lifespan')).includes('Size uncertain'))
  assert((await value('.profit-line')).includes('Chaos') || (await value('.profit-line')).includes('c'))
  await click('#copy')
  assert((await page.evaluate(() => navigator.clipboard.readText())).includes('Give'))
  await click('#check')
  await wait('#quote-result')
  assert((await value('#quote-result')).includes('Meets target'))
  const roi = await value('.return')
  assert((await value('#quote-result')).includes(roi))
  await loc('input[data-step="1"][data-side="give"]').fill('5000000')
  assert((await value('#quote-result')).includes('needs'))
  await click('#restore')
  await click('#save-quote')
  await wait('#saved')
  await click('#show-check')
  await loc('#toast').waitFor({ state: 'hidden', timeout: 5500 })
  await assertView('manual', 1170, 830)
  await click('#check')
  await click('#trial')
  assert((await value('.head')).includes('SMALLEST'))
  await assertView('trial', 980, 720)
  await click('#check')
  await click('#save-quote')
  await click('#show-check')
  assert((await value('.head')).includes('SMALLEST'))
  await click('#check')
  await click('#trial')
  await click('#pair')
  await wait('#pair-currency')
  await loc('#pair-currency').selectOption('chaos')
  await loc('#pair-0').fill('20')
  assert((await value('#pair-result')).includes('22 div'))
  await loc('#pair-1').fill('440')
  assert.equal(await loc('#pair-2').inputValue(), '440')
  await loc('#pair-3').fill('19')
  assert((await value('#pair-result')).includes('shortfall'))
  await loc('#pair-2').fill('441')
  assert((await value('#pair-result')).includes('needs'))
  await loc('#pair-2').fill('440')
  await loc('#pair-3').fill('22')
  assert((await value('#pair-result')).includes('Meets target'))
  await click('#pair-keep')
  assert((await value('#saved')).includes('2 div equivalent'))
  await click('#copy-check')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  assert(copied.includes('Manually checked') && copied.includes('Want 22 Divine Orb'))
  await click('#show-check')
  assert.equal(await loc('#pair-3').inputValue(), '22')
  await assertView('pair', 1060, 790, true)
  await click('#close-help')
  await click('#toggle')
  await loc('#gold').fill('75000')
  await page.waitForFunction(
    () =>
      document.querySelector('#count').textContent !== '0' && !document.querySelector('#saved')?.offsetWidth,
  )
  await assertView('narrow', 780, 600)
  await loc('#gold').fill('1')
  await wait('#empty-button')
  await loc('#gold').fill('')
  await wait('.route')
  await loc('#search').fill('annulment')
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('.route-name')).every((el) => el.textContent.includes('Annul')),
  )
  await loc('#sort').selectOption('roi')
  await loc('#size').selectOption('3')
  await page.waitForTimeout(350)
  assert.equal(await loc('.execution tbody:first-of-type tr').first().count(), 1)
  await assertView('search', 1040, 720)
  await loc('#search').fill('not-a-currency')
  await wait('#empty-button')
  await click('#empty-button')
  await wait('.route')
  await click('#help')
  await wait('#manual[open]')
  await assertView('help', 1040, 720, true)
  await click('#close-help')
  offline = true
  await click('#rescan')
  await wait('#offline')
  assert((await value('#offline')).includes('Market offline'))
  await click('#edit')
  await loc('#stake').fill('100')
  await loc('#base').selectOption('chaos')
  assert.equal(await loc('#base-icon').getAttribute('data-orb'), 'chaos')
  await click('#go')
  await wait('#start-error')
  await click('#sample')
  await wait('#offline')
  assert((await value('#offline')).includes('example'))
  await loc('#scope').selectOption('all')
  await page.waitForTimeout(510)
  await assertView('chaos', 1366, 768)
  await click('#edit')
  await loc('#stake').fill('20')
  await loc('#base').selectOption('divine')
  await click('#sample')
  await wait('.route')
  await assertView('example', 1380, 900)
  assert.equal(await loc('#toast').isVisible(), false)
  assert.equal(await loc('#advanced').isVisible(), false)
  assert.equal(await loc('.chain [data-orb]').count(), 5)
  assert((await value('.profit-line')).includes('Chaos'))
  await assertView('overview', 1380, 1010, true)
  await section('route', '.proposal')
  await section('outlook', '.forecast')
  await section('orders', '.execution')
  await click('#trial')
  await section('test-lot', '.proposal')
  await click('#trial')
  await click('#check')
  await section('quote-entry', '.execution')
  await assertView('quotes', 1300, 920)
  await click('#check')
  await click('#pair')
  await loc('#pair-0').fill('20')
  await loc('#pair-1').fill('440')
  await loc('#pair-3').fill('22')
  await wait('#pair-result')
  await section('spread', '#manual')
  await click('#close-help')
  await click('#edit')
  await loc('#stake').fill('')
  await loc('#stake').focus()
  await assertView('opening', 1440, 860, true)
  const images = await page.evaluate(async () =>
    Promise.all(
      ['armillary', 'the-broker', 'iron-frame', 'currencies', 'treasury'].map(async (name) => {
        const image = new Image()
        image.src = './art/' + name + '.png'
        await image.decode()
        return image.naturalWidth
      }),
    ),
  )
  assert(images.every((x) => x >= 1024))
  assert.deepEqual(errors, [])
  console.log('PASS budget, scan, quotes, trial, filters, copy, responsive layout, offline and recovery')
} finally {
  await browser.close()
}
