import test from 'node:test'
import assert from 'node:assert/strict'
import { trend, sizeWindow, HOUR } from '../ui/market.js'
import { outlook, windowLabel } from '../ui/charts.js'
import { chooseLeague, readMarket } from '../ui/load.js'
const history = (values) =>
  values.map((value, i) => ({ value, sized: value, start: (i + 1) * HOUR, published: true }))
function forecast(s, t = 8) {
  const f = trend(s, t)
  f.window = sizeWindow(s, t, f)
  return f
}
test('a 2 point hourly decline reaches the target in one hour and accounts for data age', () => {
  const f = forecast(history([24, 22, 20, 18, 16, 14, 12, 10]))
  assert.equal(f.status, 'closing')
  assert.equal(f.slope, -2)
  assert.equal(f.expires, 1)
  assert.equal(f.projected[0].value, 8)
  assert.equal(f.earliest, 1)
  assert.equal(f.latestCross, 1)
  assert.equal(f.window.driver, 'price')
  assert.equal(f.window.expires, 1)
  assert.match(windowLabel(f, 0.5)[0], /30 min/)
  assert.equal(windowLabel(f, 1.2)[0], 'Refresh needed')
  assert.equal(outlook(f, 1.1)[0], 'Recheck now')
})
test('trend is bounded and withholds a time when recent prices are unstable or missing', () => {
  const rising = forecast(history([10, 11, 12, 13, 14, 15, 16, 17]))
  assert.equal(rising.status, 'open')
  assert.equal(rising.projected.length, 6)
  assert.equal(rising.window.status, 'open')
  assert.equal(rising.window.expires, null)
  assert.equal(rising.window.trials, 7)
  const close = forecast(history([17, 16, 15, 14, 13, 12, 11, 8]))
  assert.equal(close.expires, 0)
  assert.equal(close.window.expires, 0)
  assert.equal(forecast(history([8, 7])).status, 'below')
  assert.equal(forecast(history([8, 10, 9, null, 20, 11, 9, 12])).status, 'short')
  assert.equal(forecast(history([9, 22, 9, 24, 9, 23, 9, 10])).window.status, 'volatile')
  const gap = history([10, 11, 12, 13, 14, 15, 16, 17])
  gap[6].start += 1
  assert.equal(forecast(gap).observations, 1)
  const flat = forecast(history([12, 12, 12, 12, 55, 12, 12, 12]))
  assert.equal(flat.slope, 0)
})
test('size-constrained continuation is independent of price noise and censors missing digests', () => {
  const t = history(Array(12).fill(12))
  for (const i of [2, 6, 9]) t[i].sized = null
  t[2].published = false
  let f = forecast(t)
  assert.equal(f.status, 'open')
  assert.equal(f.window.status, 'closing')
  assert.equal(f.window.driver, 'persistence')
  assert.equal(f.window.trials, 7)
  assert.equal(f.window.held, 5)
  assert.equal(f.window.streak, 2)
  const weights = [1, 4, 5, 6, 8, 9, 11].map((i) => 2 ** ((i - 11) / 8))
  const p = 1 - (weights[3] + weights[5]) / weights.reduce((x, y) => x + y)
  assert.ok(Math.abs(f.window.keep - p) < 1e-9)
  assert.ok(Math.abs(p ** f.window.expires - 0.5) < 1e-9)
  t.slice(0, 8).forEach((s) => (s.sized = null))
  f = forecast(t)
  assert.equal(f.window.status, 'limited')
  assert.equal(f.window.keep, null)
  assert.match(windowLabel(f)[0], /uncertain/)
})
test('public seasonal leagues resolve unambiguously and exclude private markets', () => {
  const names = [
    'Winter',
    'HC Winter',
    'Standard',
    'Hardcore',
    'Winter (PL5432)',
    'Early Access',
    'HC Early Access',
  ]
  assert.equal(chooseLeague(names, '@sc'), 'Winter')
  assert.equal(chooseLeague(names, '@hc'), 'HC Winter')
  assert.equal(chooseLeague(names, 'Standard'), 'Standard')
  assert.equal(chooseLeague([...names, 'Autumn'], '@sc'), null)
  assert.equal(chooseLeague(names, 'Summer'), null)
})
const raw = (start, name = 'Winter') => ({
  version: 1,
  start,
  leagues: { [name]: { pairs: [['divine', 'chaos', 10, 230, 0, 0]] } },
})
test('hour loader tolerates publication lag, isolates missing leagues, and never requests a partial hour', async () => {
  const events = [],
    starts = []
  const get = async (start) => {
    starts.push(start)
    if (start === 99 * HOUR) throw Error('Not published yet')
    if (start === 97 * HOUR) return raw(start, 'Other league')
    return raw(start)
  }
  await readMarket({
    now: 100 * HOUR + 250,
    signal: new AbortController().signal,
    choice: '@sc',
    limit: 3,
    notify: (x) => events.push(x),
    get,
  })
  assert.deepEqual(
    starts,
    [99, 98, 97, 96].map((t) => t * HOUR),
  )
  assert.equal(events.at(-1).missing, 1)
  assert.equal(events.at(-1).frames[1].pairs.length, 0)
  assert.equal(events.at(-1).frames[1].league, 'Winter')
  assert.equal(events.at(-1).done, true)
  assert.match(events.at(-1).note, /not been published/)
})
test('loader rejects an incorrect hour, reports a partial archive, and respects cancellation', async () => {
  const controller = new AbortController(),
    events = []
  const opts = {
    now: 100 * HOUR + 50,
    choice: '@sc',
    signal: controller.signal,
    notify: (x) => events.push(x),
  }
  await assert.rejects(readMarket({ ...opts, get: async (start) => raw(start + 60) }), /wrong hour/)
  await assert.rejects(
    readMarket({
      ...opts,
      get: async () => {
        throw Error('offline')
      },
    }),
    /offline/,
  )
  assert.equal(events.length, 0)
  await readMarket({
    ...opts,
    get: async (start) => {
      if (start < 97 * HOUR) throw Error('Too many requests')
      return raw(start)
    },
  })
  assert.equal(events.at(-1).frames.length, 3)
  assert.match(events.at(-1).note, /incomplete/)
  controller.abort()
  await readMarket({ ...opts, get: () => assert.fail('called after cancel') })
})
