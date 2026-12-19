// Offline fixture server. Never asks GGG to supply data for a regression test.
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { mkdir, readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
const root = fileURLToPath(new URL('../release/web/', import.meta.url))
const folder = fileURLToPath(new URL('../.local/web-test/', import.meta.url))
await mkdir(folder, { recursive: true })
const file = (name) => readFile(join(root, name))
const frames = JSON.parse(await file('sample.json'))
const catalog = JSON.parse(await file('catalog.json'))
const types = {
  '.webmanifest': 'application/manifest+json',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
}
const mime = (type) => ({
  'Content-Type': type,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
})
const csp = (await file('_headers')).toString().match(/Content-Security-Policy: (.*)/)[1]
const data = new Map()
const recent = []
let mode = 'normal'
let latest
const server = createServer(async (req, res) => {
  try {
    const url = req.url
    const match = /^\/api\/hour\/(\d+)$/.exec(url)
    if (match) {
      recent.push(url)
      assert.equal(req.method, 'GET')
      const start = Number(match[1])
      latest ??= start
      if (mode === 'unavailable') {
        res.writeHead(503, mime('application/json'))
        res.end('{}')
        return
      }
      if (mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 650))
      const frame = frames[(latest - start) / 3600]
      assert(frame)
      if (!data.has(start)) {
        const markets = frame.pairs.map(([a, b, x, y, s, t]) => {
          const A = catalog[a].metadata,
            B = catalog[b].metadata
          return {
            league: frame.league,
            market_pair: [A, B],
            volume_traded: { [A]: x, [B]: y },
            highest_stock: { [A]: s, [B]: t },
          }
        })
        data.set(start, gzipSync(JSON.stringify({ next_change_id: start + 3600, markets })))
      }
      res.writeHead(200, { ...mime('application/json'), 'Content-Encoding': 'gzip' })
      res.end(data.get(start))
      return
    }
    const path = url === '/' ? 'index.html' : url.slice(1)
    if (!/^(?:(?:art|type)\/)?[\w-]+\.[a-z]+$/.test(path) || !types[extname(path)]) {
      res.writeHead(404)
      res.end()
      return
    }
    const body = await file(path)
    res.writeHead(200, { ...mime(types[extname(path)]), 'Content-Security-Policy': csp })
    res.end(body)
  } catch (e) {
    console.error(e.message)
    res.writeHead(500)
    res.end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const site = 'http://127.0.0.1:' + server.address().port + '/'
const engine = process.argv.includes('--webkit') ? 'webkit' : 'edge'
let browser
try {
  browser =
    engine === 'webkit'
      ? await webkit.launch({ headless: true })
      : await chromium.launch({ channel: 'msedge', headless: true })
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  })
  const page = await ctx.newPage()
  const errors = [],
    foreign = []
  page.setDefaultTimeout(9500)
  page.on('pageerror', (e) => errors.push(e.message))
  ctx.on('request', (r) => {
    if (!r.url().startsWith(site)) foreign.push(r.url())
  })
  const node = (selector) => page.locator(selector).first()
  const tap = (selector) => node(selector).tap()
  const fill = (selector, value) => node(selector).fill(value)
  const visible = (selector) => node(selector).waitFor({ state: 'visible' })
  const contains = async (selector, part) =>
    assert((await node(selector).innerText()).includes(part), selector + ' missing ' + part)
  const pane = (name) => tap('#mobile-nav [data-pane="' + name + '"]')
  const screen = async (name, fullPage = false) =>
    page.screenshot({ path: join(folder, engine + '-' + name + '.png'), fullPage, animations: 'disabled' })
  const size = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
  }
  async function fits(name) {
    const results = await page.evaluate(() => ({
      viewport: innerWidth,
      page: document.documentElement.scrollWidth,
      broken: [
        ...document.querySelectorAll(
          'button, .card, .ledger, .catalog, #filters, .market-row, .filter-line, .execution > table, .amount-cell, .start-form, dialog, .chain, .chart',
        ),
      ]
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 4)
        .map((el) => [el.id || el.className, el.clientWidth, el.scrollWidth]),
    }))
    assert.equal(results.page, results.viewport, name + ' page width at ' + results.viewport)
    assert.deepEqual(
      results.broken,
      [],
      name + ' cut at ' + results.viewport + ': ' + JSON.stringify(results.broken),
    )
  }

  await page.goto(site)
  await visible('#go')
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller)
  await page.evaluate(() => document.fonts.ready)
  assert(await page.evaluate(() => document.querySelector('.mark').naturalWidth === 192))
  await tap('#go')
  await visible('#start-error')
  await fill('#stake', '20')
  assert.equal(recent.length, 0)
  const dimensions = [
    [320, 660],
    [360, 760],
    [390, 844],
    [430, 932],
    [600, 900],
    [768, 1024],
    [845, 390],
    [881, 780],
    [1024, 768],
    [1366, 768],
  ]
  for (const [w, h] of dimensions) {
    await size(w, h)
    await fits('open')
    if ([320, 390, 768, 1366].includes(w)) await screen('budget-' + w)
  }
  await size(390, 844)
  await tap('#sample')
  await visible('.proposal')
  await contains('#source', 'Recorded example')
  await contains('.profit-line', '32')
  await contains('.ledger', '435,280')
  await contains('#progress-note', '24 hours')
  assert.equal(recent.length, 0)
  for (const [w, h] of dimensions) {
    await size(w, h)
    await fits('result')
    if ([320, 390, 768, 1366].includes(w)) await screen('orders-' + w, true)
  }
  await size(390, 844)
  await tap('#check')
  await visible('#quote-result')
  await contains('#quote-result', 'Meets target')
  await fill('input[data-step="1"][data-side="give"]', '5000000')
  await contains('#quote-result', 'needs')
  await tap('#restore')
  await tap('#save-quote')
  await visible('#saved')
  await pane('rotations')
  await visible('#search')
  await screen('list')
  assert(
    await node('#sort').evaluate(
      (el) => el.getBoundingClientRect().top > 0 && el.getBoundingClientRect().bottom < innerHeight,
    ),
  )
  await tap('.route[data-index="6"]')
  await visible('.proposal')
  await page.waitForFunction(() => document.querySelector('.proposal').getBoundingClientRect().top >= 0)
  await contains('.eyebrow', '7')
  await pane('filters')
  await tap('#toggle')
  for (const [w, h] of dimensions.slice(0, 6)) {
    await size(w, h)
    await fits('filters')
  }
  await size(390, 844)
  await fill('#gold', '1')
  await tap('#apply')
  await visible('#empty-button')
  await tap('#empty-button')
  await visible('#gold')
  await fill('#gold', '')
  await tap('#apply')
  await visible('.proposal')
  await pane('rotations')
  await fill('#search', 'zzzz_no_currency')
  await contains('.none', 'No matches')
  await fill('#search', '')
  await tap('.route')
  await visible('.proposal')
  await tap('#pair')
  await fill('#pair-0', '20')
  await fill('#pair-1', '440')
  await fill('#pair-3', '22')
  await contains('#pair-result', 'Meets target')
  await contains('#pair-result', '2 div')
  await fits('pair')
  await screen('pair')
  await tap('#pair-keep')
  await visible('#saved')
  assert(await node('#manual').isHidden())
  await tap('#home')
  await tap('#install')
  await visible('#manual[open]')
  await tap('#close-help')
  await tap('#help')
  await contains('#manual-body', 'Cloudflare')
  await tap('#close-help')
  console.log(engine, 'budget, ranking, filters, manual quotes, pair check, installation and help passed.')
  assert.equal(recent.length, 0)

  mode = 'slow'
  await tap('#go')
  await visible('#stop')
  await tap('#stop')
  await visible('#go')
  await page.waitForTimeout(750)
  assert(await node('#intro').isVisible())
  recent.length = 0
  mode = 'normal'
  await tap('#go')
  await visible('#main')
  await page.waitForFunction(
    () =>
      !document.querySelector('#main').hidden &&
      document.querySelector('#progress-note').textContent === '24 hours loaded',
  )
  assert.equal(recent.length, 24)
  assert.equal(new Set(recent).size, 24)
  await contains('.profit-line', '32')
  await contains('#source', 'Hourly market')
  await contains('#league-name', frames[0].league)
  mode = 'unavailable'
  await tap('#rescan')
  await visible('#main')
  await visible('#offline')
  await contains('#offline', 'unavailable')
  await contains('#source', 'Hourly market')
  await tap('#home')
  await tap('#go')
  await visible('#start-error')
  await contains('#start-error', 'unavailable')
  assert(await node('#main').isHidden())
  const calls = recent.length
  assert.deepEqual(foreign, [])
  console.log(
    engine,
    'cancellation, 24 closed hourly reports, failed refresh, privacy and first-load errors passed.',
  )
  await ctx.setOffline(true)
  await page.reload()
  await visible('#go')
  await tap('#sample')
  await visible('.proposal')
  await contains('#source', 'Recorded example')
  await contains('.profit-line', '32')
  assert.equal(recent.length, calls)
  assert.deepEqual(errors, [])
  await ctx.setOffline(false)
  console.log(engine, 'reopened offline and loaded recorded example, no page errors.')
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
